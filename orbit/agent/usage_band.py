"""
Configurable LLM Usage Band Layer for ORBIT.
Centralizes rate-limit protection, task-based model tiering, fuzzy response caching,
qualitative-nuance escalation, and elastic token budgets across FREE_GUARD, STANDARD, and UNLIMITED tiers.
"""
import hashlib
import json
import os
import re
import time
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel


class UsageBand(str, Enum):
    FREE_GUARD = "free_guard"
    STANDARD = "standard"
    UNLIMITED = "unlimited"


class UsageBandConfig(BaseModel):
    band: UsageBand
    label: str
    enable_response_cache: bool = True
    cache_ttl_seconds: int = 86400
    skip_llm_on_explicit_parse: bool = True
    use_light_model_for_extraction: bool = True
    cooldown_seconds_on_429: int = 60
    max_tool_rounds_per_turn: int = 2
    max_history_turns: int = 4
    max_output_tokens: int = 900
    burst_output_tokens: int = 2048
    daily_llm_budget: int = 400
    light_groq_model: str = "openai/gpt-oss-20b"
    light_cf_model: str = "@cf/meta/llama-4-scout-17b-16e-instruct"


USAGE_BAND_PRESETS: Dict[UsageBand, UsageBandConfig] = {
    UsageBand.FREE_GUARD: UsageBandConfig(
        band=UsageBand.FREE_GUARD,
        label="Free Guard (Elastic Quota Saver)",
        enable_response_cache=False,
        cache_ttl_seconds=0,
        skip_llm_on_explicit_parse=True,
        use_light_model_for_extraction=True,
        cooldown_seconds_on_429=60,
        max_tool_rounds_per_turn=2,
        max_history_turns=4,
        max_output_tokens=1400,
        burst_output_tokens=2048,
        daily_llm_budget=int(os.getenv("ORBIT_DAILY_LLM_BUDGET", "400")),
    ),
    UsageBand.STANDARD: UsageBandConfig(
        band=UsageBand.STANDARD,
        label="Standard Tier (Balanced Reasoning & Cost)",
        enable_response_cache=False,
        cache_ttl_seconds=0,
        skip_llm_on_explicit_parse=False,
        use_light_model_for_extraction=True,
        cooldown_seconds_on_429=30,
        max_tool_rounds_per_turn=3,
        max_history_turns=6,
        max_output_tokens=2048,
        burst_output_tokens=4096,
        daily_llm_budget=2000,
    ),
    UsageBand.UNLIMITED: UsageBandConfig(
        band=UsageBand.UNLIMITED,
        label="Unlimited Tier (Full Reasoning & Max Depth)",
        enable_response_cache=False,
        cache_ttl_seconds=0,
        skip_llm_on_explicit_parse=False,
        use_light_model_for_extraction=False,
        cooldown_seconds_on_429=10,
        max_tool_rounds_per_turn=5,
        max_history_turns=10,
        max_output_tokens=4096,
        burst_output_tokens=4096,
        daily_llm_budget=100000,
    ),
}

NUANCE_KEYWORDS = (
    "hipaa",
    "gdpr",
    "compliance",
    "pci",
    "multi-region",
    "active-active",
    "zero-downtime",
    "zero data loss",
    "websocket",
    "streaming",
    "kafka",
    "sharding",
    "consistency",
    "acid",
    "rag",
    "llm",
    "real-time",
    "trade-off",
    "tradeoff",
    "unlimited budget",
    "budget doesn't matter",
    "budget isn't a problem",
    "no budget",
    "fastest",
    "lowest latency",
    "cheapest",
    "speed",
)

FILLER_WORDS = {
    "please",
    "can",
    "could",
    "would",
    "you",
    "tell",
    "me",
    "explain",
    "describe",
    "the",
    "a",
    "an",
    "is",
    "are",
    "what",
    "here",
    "this",
    "for",
    "our",
    "my",
    "about",
    "do",
    "does",
    "did",
    "to",
    "with",
    "in",
    "on",
}


def resolve_initial_band() -> UsageBand:
    raw = os.getenv("ORBIT_USAGE_BAND", "free_guard").strip().lower()
    for b in UsageBand:
        if b.value == raw:
            return b
    return UsageBand.FREE_GUARD


class UsageBandManager:
    """Single configurable policy layer governing elastic LLM quota, fuzzy caching, and shared cooldowns."""

    def __init__(
        self,
        band: Optional[UsageBand] = None,
        blueprint_store: Optional[Any] = None,
    ):
        self._band: UsageBand = band or resolve_initial_band()
        self._config: UsageBandConfig = USAGE_BAND_PRESETS[self._band]
        self._store = blueprint_store
        self._cooldowns: Dict[str, float] = {}
        self._usage_windows: Dict[str, List[tuple[float, int]]] = {}
        self._stats: Dict[str, int] = {
            "cache_hits": 0,
            "fuzzy_cache_hits": 0,
            "explicit_parse_skips": 0,
            "nuance_escalations": 0,
            "burst_escalations": 0,
            "cooldown_skips": 0,
        }

    @property
    def config(self) -> UsageBandConfig:
        return self._config

    @property
    def band(self) -> UsageBand:
        return self._band

    def get_config_for(self, band_override: Optional[UsageBand | str] = None) -> UsageBandConfig:
        if band_override is None:
            return self._config
        target = band_override if isinstance(band_override, UsageBand) else UsageBand(str(band_override).strip().lower())
        return USAGE_BAND_PRESETS[target]

    def set_band(self, band: UsageBand | str) -> UsageBandConfig:
        target = band if isinstance(band, UsageBand) else UsageBand(str(band).strip().lower())
        self._band = target
        self._config = USAGE_BAND_PRESETS[target]
        return self._config

    def set_store(self, blueprint_store: Any) -> None:
        self._store = blueprint_store

    # ------------------------------------------------------------------
    # Shared Cooldown Circuit Breaker (SQLite-backed when store present)
    # ------------------------------------------------------------------
    def _get_cooldown_until(self, provider_key: str) -> float:
        now = time.time()
        mem_until = self._cooldowns.get(provider_key, 0.0)
        if mem_until > now:
            return mem_until
        if self._store is not None and hasattr(self._store, "get_provider_state"):
            row = self._store.get_provider_state(f"cooldown:{provider_key}")
            if row and float(row.get("until", 0.0)) > now:
                self._cooldowns[provider_key] = float(row["until"])
                return float(row["until"])
        return 0.0

    def is_in_cooldown(self, provider_key: str) -> bool:
        if self._get_cooldown_until(provider_key) > time.time():
            self._stats["cooldown_skips"] += 1
            return True
        return False

    def trip_cooldown(self, provider_key: str, error_msg: str = "") -> None:
        err_lower = (error_msg or "").lower()
        is_permanent = any(
            tok in err_lower
            for tok in ("404", "410", "deprecated", "does not exist", "no longer available")
        )
        is_rate_err = any(
            tok in err_lower
            for tok in ("429", "rate", "quota", "limit", "exhausted", "neurons", "tokens per minute")
        )
        if is_permanent:
            duration = 86400
        elif is_rate_err:
            duration = self._config.cooldown_seconds_on_429
        else:
            duration = min(15, self._config.cooldown_seconds_on_429)
        until = time.time() + duration
        self._cooldowns[provider_key] = until
        if self._store is not None and hasattr(self._store, "set_provider_state"):
            self._store.set_provider_state(f"cooldown:{provider_key}", {"until": until})

    def clear_cooldowns(self) -> None:
        tracked_keys = list(self._cooldowns.keys()) + ["primary", "cycle"]
        self._cooldowns.clear()
        self._usage_windows.clear()
        if self._store is not None and hasattr(self._store, "set_provider_state"):
            for key in set(tracked_keys):
                self._store.set_provider_state(f"cooldown:{key}", {"until": 0.0})

    # ------------------------------------------------------------------
    # Sliding-Window RPM & TPM Capacity Pacer
    # ------------------------------------------------------------------
    @staticmethod
    def estimate_tokens(payload: Any) -> int:
        if isinstance(payload, str):
            return max(16, len(payload) // 4 + 16)
        if isinstance(payload, list):
            total_chars = 0
            for item in payload:
                if isinstance(item, dict):
                    total_chars += len(str(item.get("content", "")))
                elif hasattr(item, "content"):
                    total_chars += len(str(getattr(item, "content", "")))
                else:
                    total_chars += len(str(item))
            return max(32, total_chars // 4 + 32)
        return max(32, len(str(payload)) // 4 + 16)

    def record_model_usage(self, model_key: str, est_tokens: int = 0) -> None:
        now = time.time()
        cutoff = now - 60.0
        entries = [e for e in self._usage_windows.get(model_key, []) if e[0] >= cutoff]
        entries.append((now, max(0, int(est_tokens))))
        self._usage_windows[model_key] = entries

    def get_window_stats(self, model_key: str, window_seconds: float = 60.0) -> tuple[int, int]:
        cutoff = time.time() - window_seconds
        entries = [e for e in self._usage_windows.get(model_key, []) if e[0] >= cutoff]
        self._usage_windows[model_key] = entries
        return len(entries), sum(tok for _, tok in entries)

    def has_capacity(
        self,
        model_key: str,
        rpm_soft_cap: int,
        tpm_soft_cap: int,
        est_tokens: int = 0,
    ) -> bool:
        if self.is_in_cooldown(model_key):
            return False
        rpm_used, tpm_used = self.get_window_stats(model_key)
        if rpm_soft_cap > 0 and rpm_used >= rpm_soft_cap:
            return False
        if tpm_soft_cap > 0 and (tpm_used + max(0, int(est_tokens))) > tpm_soft_cap:
            return False
        return True

    # ------------------------------------------------------------------
    # Daily Soft-Quota Token Reservoir
    # ------------------------------------------------------------------
    @staticmethod
    def _today_key() -> str:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")

    def record_llm_call(self, count: int = 1) -> int:
        if self._store is not None and hasattr(self._store, "increment_daily_usage"):
            return self._store.increment_daily_usage(self._today_key(), amount=count)
        return count

    def get_daily_calls(self) -> int:
        if self._store is not None and hasattr(self._store, "get_daily_usage"):
            return self._store.get_daily_usage(self._today_key())
        return 0

    def get_daily_usage_ratio(self, band_override: Optional[UsageBand | str] = None) -> float:
        cfg = self.get_config_for(band_override)
        if cfg.daily_llm_budget <= 0:
            return 0.0
        return round(self.get_daily_calls() / float(cfg.daily_llm_budget), 4)

    # ------------------------------------------------------------------
    # Qualitative Nuance Gate + Explicit-Parse Skip
    # ------------------------------------------------------------------
    @staticmethod
    def has_qualitative_nuance(prompt_text: str) -> bool:
        lower = (prompt_text or "").lower()
        return any(kw in lower for kw in NUANCE_KEYWORDS)

    def should_skip_llm_parse(
        self,
        prompt_text: str,
        user_facts: Dict[str, Any],
        band_override: Optional[UsageBand | str] = None,
    ) -> bool:
        """
        Skip LLM extraction only when the band permits it AND the prompt is purely
        quantitative (no qualitative architectural nuance keywords).
        """
        cfg = self.get_config_for(band_override)
        if not cfg.skip_llm_on_explicit_parse:
            return False
        if self.has_qualitative_nuance(prompt_text):
            self._stats["nuance_escalations"] += 1
            return False
        has_rps = "request_rate_rps" in user_facts
        has_sla = "p95_latency_target_ms" in user_facts
        if has_rps and has_sla and len(prompt_text.strip()) < 450:
            self._stats["explicit_parse_skips"] += 1
            return True
        return False

    # ------------------------------------------------------------------
    # Elastic Token & Tool-Round Budget Resolution
    # ------------------------------------------------------------------
    def resolve_dynamic_budget(
        self,
        question: str = "",
        has_tools: bool = False,
        has_pin: bool = False,
        band_override: Optional[UsageBand | str] = None,
    ) -> Dict[str, Any]:
        """
        Act unlimited on genuinely complex/tool-heavy turns while quota is healthy (<70%),
        then smoothly conserve quota as daily usage climbs (70%-90%, >90%).
        """
        cfg = self.get_config_for(band_override)
        ratio = self.get_daily_usage_ratio(band_override)
        q_lower = (question or "").lower()
        is_complex = (
            has_tools
            or has_pin
            or any(k in q_lower for k in ("compare", "trade-off", "tradeoff", "why", "design", "vs", "deep dive"))
        )

        if cfg.band == UsageBand.UNLIMITED or ratio < 0.70:
            max_tokens = cfg.burst_output_tokens if is_complex else cfg.max_output_tokens
            if is_complex and cfg.band != UsageBand.UNLIMITED:
                self._stats["burst_escalations"] += 1
            return {
                "tier_mode": "burst" if is_complex else "normal",
                "max_tokens": max_tokens,
                "max_tool_rounds": max(cfg.max_tool_rounds_per_turn, 4) if is_complex else cfg.max_tool_rounds_per_turn,
                "history_turns": cfg.max_history_turns,
                "use_light_only": False,
            }

        if ratio < 0.90:
            return {
                "tier_mode": "conservative_reserve",
                "max_tokens": min(900, cfg.max_output_tokens),
                "max_tool_rounds": min(2, cfg.max_tool_rounds_per_turn),
                "history_turns": min(3, cfg.max_history_turns),
                "use_light_only": False,
            }

        return {
            "tier_mode": "survival_reserve",
            "max_tokens": 700,
            "max_tool_rounds": 1,
            "history_turns": 2,
            "use_light_only": True,
        }

    # ------------------------------------------------------------------
    # History & Fuzzy Response Cache
    # ------------------------------------------------------------------
    def trim_history(
        self,
        history: List[Dict[str, Any]],
        max_turns: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        limit = max_turns if max_turns is not None else self._config.max_history_turns
        return history[-limit:] if limit > 0 else []

    @staticmethod
    def normalize_tokens(text: str) -> List[str]:
        cleaned = re.sub(r"[^a-z0-9\s]", " ", (text or "").lower())
        tokens: List[str] = []
        for tok in cleaned.split():
            if not tok or tok in FILLER_WORDS:
                continue
            if len(tok) > 4 and tok.endswith("s") and not tok.endswith("ss"):
                tok = tok[:-1]
            tokens.append(tok)
        return tokens

    @staticmethod
    def build_cache_key(namespace: str, payload: Dict[str, Any]) -> str:
        raw = json.dumps({"ns": namespace, "payload": payload}, sort_keys=True, default=str)
        return f"{namespace}:{hashlib.sha256(raw.encode('utf-8')).hexdigest()[:24]}"

    def get_cached_response(
        self,
        cache_key: str,
        scope_key: str = "",
        question_text: str = "",
        band_override: Optional[UsageBand | str] = None,
    ) -> Optional[Dict[str, Any]]:
        cfg = self.get_config_for(band_override)
        if not cfg.enable_response_cache or self._store is None:
            return None

        cached = self._store.get_cached_llm_response(
            cache_key, max_age_seconds=cfg.cache_ttl_seconds
        )
        if cached is not None:
            self._stats["cache_hits"] += 1
            return cached

        if scope_key and question_text and hasattr(self._store, "find_fuzzy_cached_llm_response"):
            tokens = self.normalize_tokens(question_text)
            if len(tokens) >= 3:
                fuzzy = self._store.find_fuzzy_cached_llm_response(
                    scope_key=scope_key,
                    query_tokens=tokens,
                    threshold=0.70,
                    max_age_seconds=cfg.cache_ttl_seconds,
                )
                if fuzzy is not None:
                    self._stats["fuzzy_cache_hits"] += 1
                    return fuzzy
        return None

    def save_cached_response(
        self,
        cache_key: str,
        response_data: Dict[str, Any],
        scope_key: str = "",
        question_text: str = "",
        band_override: Optional[UsageBand | str] = None,
    ) -> None:
        cfg = self.get_config_for(band_override)
        if not cfg.enable_response_cache or self._store is None:
            return
        norm_tokens = " ".join(self.normalize_tokens(question_text)) if question_text else ""
        self._store.save_cached_llm_response(
            cache_key=cache_key,
            response_data=response_data,
            scope_key=scope_key,
            norm_tokens=norm_tokens,
        )

    def get_status(self) -> Dict[str, Any]:
        now = time.time()
        active_cooldowns: Dict[str, float] = {}
        for key in ("primary", "cycle"):
            until = self._get_cooldown_until(key)
            if until > now:
                active_cooldowns[key] = round(until - now, 1)
        return {
            "band": self._band.value,
            "config": self._config.model_dump(),
            "active_cooldowns_seconds": active_cooldowns,
            "daily_calls": self.get_daily_calls(),
            "daily_usage_ratio": self.get_daily_usage_ratio(),
            "stats": dict(self._stats),
        }
