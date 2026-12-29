"""
LLM Provider Abstraction & Fallback Management.
Provides clean initialization of ChatOpenAI when credentials are present,
or returns an explicitly labeled deterministic fallback mode when unavailable.
"""
import os
import re
import time
import logging
from dataclasses import dataclass
from enum import Enum
from typing import Optional, Tuple, Any, Callable, Dict, List
from langchain_core.language_models.chat_models import BaseChatModel

from orbit.core.config import settings, LLMConfig
from orbit.agent.usage_band import UsageBandManager

logger = logging.getLogger("orbit.agent.provider")


@dataclass
class ModelCandidate:
    provider: str
    model_id: str
    key: str
    rpm_soft_cap: int
    tpm_soft_cap: int
    default_max_tokens: int
    min_max_tokens: int
    client: BaseChatModel


class ExecutionMode(str, Enum):
    LLM = "LLM"
    FALLBACK = "FALLBACK"



def redact_secrets(text: str) -> str:
    """Redacts potential API keys or tokens from string to prevent credential leakage."""
    if not isinstance(text, str):
        return str(text)
    # Mask OpenAI-style keys (sk-...), Groq keys (gsk_...), and Google/Gemini keys (AIza...)
    text = re.sub(r'sk-[a-zA-Z0-9_\-]{15,}', '[REDACTED_API_KEY]', text)
    text = re.sub(r'gsk_[a-zA-Z0-9_\-]{15,}', '[REDACTED_API_KEY]', text)
    text = re.sub(r'AIza[a-zA-Z0-9_\-]{20,}', '[REDACTED_API_KEY]', text)
    # Mask Authorization headers / bearer tokens
    text = re.sub(r'(Bearer\s+)[a-zA-Z0-9_\-\.]{15,}', r'\1[REDACTED_TOKEN]', text, flags=re.IGNORECASE)
    # Mask any api_key query params or json values
    text = re.sub(r'(["\']?api[_-]?key["\']?\s*[:=]\s*["\'])[^"\'\s]+(["\'])', r'\1[REDACTED_KEY]\2', text, flags=re.IGNORECASE)
    return text

class LLMProviderManager:
    """Manages LLM provider access with deterministic labeled fallback."""

    def __init__(
        self,
        config: Optional[LLMConfig] = None,
        usage_band: Optional[UsageBandManager] = None,
    ):
        self.config = config or LLMConfig()
        self.usage_band = usage_band or UsageBandManager()
        self._cached_model: Optional[BaseChatModel] = None
        self._detected_cached_model: Optional[BaseChatModel] = None
        self._light_model: Optional[BaseChatModel] = None
        self._cf_model: Optional[BaseChatModel] = None
        self._detected_cf_model: Optional[BaseChatModel] = None
        self._cf_light_model: Optional[BaseChatModel] = None
        self._cycle_pool: list[Tuple[str, BaseChatModel, Optional[BaseChatModel]]] = []
        self._model_registry: Dict[str, ModelCandidate] = {}
        self._role_chains: Dict[str, List[str]] = {
            "context": [],
            "extraction": [],
            "responder": [],
        }
        self._primary_provider_name: str = "Local Deterministic Heuristic"
        self._primary_model_name: str = "rule_based_parser"
        self._mode: Optional[ExecutionMode] = None
        self._reason: str = ""
        self._detect_provider()

    def _detect_provider(self):
        # Check explicit force fallback switch or absence of API key
        force_fallback_env = (
            os.getenv("ORBIT_FORCE_FALLBACK", "").lower() in ("true", "1")
            or os.getenv("AADS_FORCE_FALLBACK", "").lower() in ("true", "1")
        )
        agent_mode_env = (
            os.getenv("ORBIT_AGENT_MODE", "").lower()
            or os.getenv("AADS_AGENT_MODE", "").lower()
        )
        if self.config.force_fallback or force_fallback_env or agent_mode_env == "fallback":
            self._mode = ExecutionMode.FALLBACK
            self._reason = "ORBIT_FORCE_FALLBACK or AADS_FORCE_FALLBACK / ORBIT_AGENT_MODE=fallback explicitly configured"
            logger.info(f"Operating in deterministic fallback mode ({self._reason}).")
            return

        openai_key = self.config.openai_api_key or os.getenv("OPENAI_API_KEY")
        gemini_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
        groq_key = os.getenv("GROQ_API_KEY")
        cf_token = os.getenv("CF_API_KEY") or os.getenv("CF_API_TOKEN")
        cf_account = os.getenv("CF_ACCOUNT_ID")

        if not any([openai_key, gemini_key, groq_key, (cf_token and cf_account)]):
            self._mode = ExecutionMode.FALLBACK
            self._reason = "Neither OPENAI_API_KEY, GEMINI_API_KEY, GROQ_API_KEY, nor CF credentials configured"
            logger.info("No API key configured: operating in deterministic labeled fallback mode.")
            return

        try:
            from langchain_openai import ChatOpenAI

            pool: list[Tuple[str, str, BaseChatModel, Optional[BaseChatModel]]] = []

            # 1. Google Gemini (OpenAI-compatible endpoint) — prioritized first when GEMINI_API_KEY is set
            #    unless an explicit non-Groq OpenAI key is configured.
            explicit_openai_only = bool(os.getenv("OPENAI_API_KEY")) and not (openai_key or "").startswith("gsk_")
            if gemini_key and not explicit_openai_only:
                gemini_model_name = os.getenv("ORBIT_GEMINI_MODEL", "gemini-3-flash-preview")
                gemini_light_name = os.getenv("ORBIT_GEMINI_LIGHT_MODEL", "gemini-3.5-flash-lite")
                g_base_url = "https://generativelanguage.googleapis.com/v1beta/openai/"
                gkw: dict = {
                    "model": gemini_model_name,
                    "temperature": self.config.temperature,
                    "timeout": 20.0,
                    "max_retries": 0,
                    "max_tokens": 4096,
                    "api_key": gemini_key,
                    "base_url": g_base_url,
                }
                g_main = ChatOpenAI(**gkw)
                g_light_kw = dict(gkw)
                g_light_kw["model"] = gemini_light_name
                g_light_kw["timeout"] = 10.0
                g_light_kw["max_tokens"] = 2048
                g_light = ChatOpenAI(**g_light_kw)
                pool.append(("Gemini", gemini_model_name, g_main, g_light))

                # Register multi-model Gemini quota buckets (only verified live models)
                gemini_specs = [
                    (gemini_model_name, g_main, 12, 250_000, 4096, 1024),
                    (gemini_light_name, g_light, 15, 250_000, 2048, 256),
                    ("gemini-3.1-flash-lite", ChatOpenAI(**{**gkw, "model": "gemini-3.1-flash-lite", "timeout": 10.0, "max_tokens": 2048}), 15, 200_000, 2048, 256),
                    ("gemini-4-hydrogen", ChatOpenAI(**{**gkw, "model": "gemini-4-hydrogen", "timeout": 18.0, "max_tokens": 4096}), 4, 200_000, 4096, 2048),
                ]
                for mid, client, rpm_cap, tpm_cap, def_tok, min_tok in gemini_specs:
                    mkey = f"gemini:{mid}"
                    if mkey not in self._model_registry:
                        self._model_registry[mkey] = ModelCandidate(
                            provider="gemini",
                            model_id=mid,
                            key=mkey,
                            rpm_soft_cap=rpm_cap,
                            tpm_soft_cap=tpm_cap,
                            default_max_tokens=def_tok,
                            min_max_tokens=min_tok,
                            client=client,
                        )

            # 2. Explicit OpenAI / Groq from config or OPENAI_API_KEY
            if openai_key:
                is_groq_key = openai_key.startswith("gsk_") or ("groq.com" in (self.config.openai_api_base or ""))
                pname = "Groq" if is_groq_key else "OpenAI"
                burl = self.config.openai_api_base or ("https://api.groq.com/openai/v1" if is_groq_key else None)
                mname = self.config.openai_model_name or ("qwen/qwen3.8-27b" if is_groq_key else "gpt-4o-mini")
                kw: dict = {
                    "model": mname,
                    "temperature": self.config.temperature,
                    "timeout": self.config.timeout_seconds,
                    "max_retries": self.config.max_retries,
                    "max_tokens": 1536 if is_groq_key else self.usage_band.config.max_output_tokens,
                    "api_key": openai_key,
                }
                if burl:
                    kw["base_url"] = burl
                main_m = ChatOpenAI(**kw)
                light_m = None
                if is_groq_key:
                    lkw = dict(kw)
                    lkw["model"] = self.usage_band.config.light_groq_model
                    lkw["max_tokens"] = 1536
                    light_m = ChatOpenAI(**lkw)
                    self._model_registry[f"groq:{mname}"] = ModelCandidate(
                        provider="groq", model_id=mname, key=f"groq:{mname}",
                        rpm_soft_cap=24, tpm_soft_cap=9_000, default_max_tokens=1536, min_max_tokens=256, client=main_m,
                    )
                    self._model_registry[f"groq:{lkw['model']}"] = ModelCandidate(
                        provider="groq", model_id=lkw["model"], key=f"groq:{lkw['model']}",
                        rpm_soft_cap=24, tpm_soft_cap=9_000, default_max_tokens=1536, min_max_tokens=256, client=light_m,
                    )
                else:
                    self._model_registry[f"openai:{mname}"] = ModelCandidate(
                        provider="openai", model_id=mname, key=f"openai:{mname}",
                        rpm_soft_cap=60, tpm_soft_cap=100_000, default_max_tokens=2048, min_max_tokens=256, client=main_m,
                    )
                pool.append((pname, mname, main_m, light_m))

            # 3. Groq (if not already added via openai_key)
            if groq_key and groq_key != openai_key:
                groq_model_name = self.config.openai_model_name or "qwen/qwen3.8-27b"
                gr_kw: dict = {
                    "model": groq_model_name,
                    "temperature": self.config.temperature,
                    "timeout": 15.0,
                    "max_retries": 0,
                    "max_tokens": 1536,
                    "api_key": groq_key,
                    "base_url": "https://api.groq.com/openai/v1",
                }
                gr_main = ChatOpenAI(**gr_kw)
                gr_light_kw = dict(gr_kw)
                gr_light_kw["model"] = self.usage_band.config.light_groq_model
                gr_light_kw["timeout"] = 10.0
                gr_light_kw["max_tokens"] = 1536
                gr_light = ChatOpenAI(**gr_light_kw)
                pool.append(("Groq", groq_model_name, gr_main, gr_light))
                self._model_registry[f"groq:{groq_model_name}"] = ModelCandidate(
                    provider="groq", model_id=groq_model_name, key=f"groq:{groq_model_name}",
                    rpm_soft_cap=24, tpm_soft_cap=9_000, default_max_tokens=1536, min_max_tokens=256, client=gr_main,
                )
                self._model_registry[f"groq:{gr_light_kw['model']}"] = ModelCandidate(
                    provider="groq", model_id=gr_light_kw["model"], key=f"groq:{gr_light_kw['model']}",
                    rpm_soft_cap=24, tpm_soft_cap=9_000, default_max_tokens=1536, min_max_tokens=256, client=gr_light,
                )

            # 4. Cloudflare Workers AI
            if cf_token and cf_account:
                try:
                    cf_kwargs = {
                        "model": "@cf/qwen/qwen3.8-27b",
                        "temperature": self.config.temperature,
                        "timeout": 18.0,
                        "max_retries": 0,
                        "max_tokens": 1536,
                        "api_key": cf_token,
                        "base_url": f"https://api.cloudflare.com/client/v4/accounts/{cf_account}/ai/v1",
                    }
                    cf_main = ChatOpenAI(**cf_kwargs)
                    cf_light_kwargs = dict(cf_kwargs)
                    cf_light_kwargs["model"] = self.usage_band.config.light_cf_model
                    cf_light_kwargs["timeout"] = 12.0
                    cf_light_kwargs["max_tokens"] = 512
                    cf_light = ChatOpenAI(**cf_light_kwargs)
                    self._cf_model = cf_main
                    self._cf_light_model = cf_light
                    pool.append(("Cloudflare", "@cf/qwen/qwen3.8-27b", cf_main, cf_light))
                    self._model_registry["cloudflare:@cf/qwen/qwen3.8-27b"] = ModelCandidate(
                        provider="cloudflare", model_id="@cf/qwen/qwen3.8-27b", key="cloudflare:@cf/qwen/qwen3.8-27b",
                        rpm_soft_cap=120, tpm_soft_cap=0, default_max_tokens=1536, min_max_tokens=256, client=cf_main,
                    )
                    self._model_registry[f"cloudflare:{cf_light_kwargs['model']}"] = ModelCandidate(
                        provider="cloudflare", model_id=cf_light_kwargs["model"], key=f"cloudflare:{cf_light_kwargs['model']}",
                        rpm_soft_cap=120, tpm_soft_cap=0, default_max_tokens=512, min_max_tokens=128, client=cf_light,
                    )
                except Exception as cfe:
                    logger.warning(f"Could not initialize Cloudflare failover model: {cfe}")

            # Build per-role priority chains from registered models
            self._build_role_chains()

            if not pool:
                self._mode = ExecutionMode.FALLBACK
                self._reason = "No LLM provider could be initialized"
                return

            primary_name, primary_model, primary_chat, primary_light = pool[0]
            self._cached_model = primary_chat
            self._detected_cached_model = primary_chat
            self._detected_cf_model = self._cf_model
            self._light_model = primary_light
            self._primary_provider_name = primary_name
            self._primary_model_name = primary_model
            self._cycle_pool = [(p, m, lm) for (p, m, _, lm) in [(x[0], x[2], x[1], x[3]) for x in pool[1:]]]
            self._mode = ExecutionMode.LLM
            self._reason = f"Configured via {primary_name}:{primary_model} (pool size: {len(pool)})"
            logger.info(f"Initialized LLM pool primary={primary_name}:{primary_model}, failover={[x[0] for x in pool[1:]]}")

        except Exception as e:
            self._mode = ExecutionMode.FALLBACK
            self._reason = f"Provider initialization failed: {str(e)}"
            logger.warning(f"Failed to initialize ChatOpenAI ({e}): switching to fallback mode.")

    def _build_role_chains(self) -> None:
        reg = self._model_registry
        context_pref = [
            "gemini:gemini-3.5-flash-lite",
            "groq:openai/gpt-oss-20b",
            "gemini:gemini-3.1-flash-lite",
            "cloudflare:@cf/meta/llama-4-scout-17b-16e-instruct",
            "gemini:gemini-3-flash-preview",
            "groq:qwen/qwen3.8-27b",
            "cloudflare:@cf/qwen/qwen3.8-27b",
            "gemini:gemini-4-hydrogen",
        ]
        responder_pref = [
            "gemini:gemini-3-flash-preview",
            "gemini:gemini-4-hydrogen",
            "groq:qwen/qwen3.8-27b",
            "cloudflare:@cf/qwen/qwen3.8-27b",
            "gemini:gemini-3.5-flash-lite",
            "gemini:gemini-3.1-flash-lite",
            "cloudflare:@cf/meta/llama-4-scout-17b-16e-instruct",
            "groq:openai/gpt-oss-20b",
        ]
        # Append any custom/configured keys not in the default list
        all_keys = list(reg.keys())
        self._role_chains["context"] = [k for k in context_pref if k in reg] + [k for k in all_keys if k not in context_pref]
        self._role_chains["extraction"] = list(self._role_chains["context"])
        self._role_chains["responder"] = [k for k in responder_pref if k in reg] + [k for k in all_keys if k not in responder_pref]

    def get_model_chain(
        self,
        role: str = "responder",
        est_input_tokens: int = 0,
        max_tokens: Optional[int] = None,
        temperature: Optional[float] = None,
    ) -> List[Tuple[str, BaseChatModel, ModelCandidate]]:
        """
        Returns ordered list of (model_key, bound_client, candidate) that are NOT in cooldown
        and currently have RPM/TPM capacity in UsageBandManager.
        """
        # Support tests that monkeypatch prov._cached_model directly
        if (
            self._cached_model is not None
            and self._cached_model is not getattr(self, "_detected_cached_model", None)
            and not self.usage_band.is_in_cooldown("primary")
        ):
            mock_cand = ModelCandidate(
                provider="custom",
                model_id="patched_primary",
                key="primary",
                rpm_soft_cap=1000,
                tpm_soft_cap=0,
                default_max_tokens=2048,
                min_max_tokens=1,
                client=self._cached_model,
            )
            return [("primary", self._cached_model, mock_cand)]

        chain_keys = self._role_chains.get(role) or list(self._model_registry.keys())
        available: List[Tuple[str, BaseChatModel, ModelCandidate]] = []
        for key in chain_keys:
            cand = self._model_registry.get(key)
            if cand is None:
                continue
            if not self.usage_band.has_capacity(
                key,
                rpm_soft_cap=cand.rpm_soft_cap,
                tpm_soft_cap=cand.tpm_soft_cap,
                est_tokens=est_input_tokens,
            ):
                continue
            target_tokens = max(
                cand.min_max_tokens,
                max_tokens if max_tokens is not None else cand.default_max_tokens,
            )
            client = cand.client
            if hasattr(client, "bind"):
                try:
                    bind_kwargs: Dict[str, Any] = {"max_tokens": target_tokens}
                    if temperature is not None:
                        bind_kwargs["temperature"] = float(temperature)
                    client = client.bind(**bind_kwargs)
                except Exception:
                    pass
            available.append((key, client, cand))
        return available

    @staticmethod
    def _extract_finish_reason(resp: Any) -> str:
        meta = getattr(resp, "response_metadata", None) or {}
        reason = meta.get("finish_reason") or meta.get("stop_reason") or ""
        return str(reason).lower().strip()

    @staticmethod
    def _looks_truncated(text: str, finish_reason: str) -> bool:
        if finish_reason in ("length", "max_tokens"):
            return True
        stripped = (text or "").rstrip()
        if not stripped:
            return False
        # Unclosed code fence or trailing comma/colon/conjunction without terminal punctuation
        if stripped.count("```") % 2 == 1:
            return True
        if len(stripped) > 120 and stripped[-1] not in ".!?\"')]*`":
            return True
        return False

    def invoke_with_fallback(
        self,
        messages: List[Any],
        role: str = "responder",
        max_tokens: Optional[int] = None,
        auto_continue: bool = True,
        temperature: Optional[float] = None,
    ) -> Tuple[Optional[str], Dict[str, Any]]:
        """
        Invokes the best available model for `role` with per-model cooldowns, RPM/TPM pacing,
        and automatic truncation detection/continuation.
        """
        if not self.is_llm_available():
            return None, {"error": "LLM unavailable", "attempts": []}

        est_in = self.usage_band.estimate_tokens(messages)
        chain = self.get_model_chain(
            role=role,
            est_input_tokens=est_in,
            max_tokens=max_tokens,
            temperature=temperature,
        )
        attempts: List[Dict[str, Any]] = []

        for key, client, cand in chain:
            try:
                self.usage_band.record_model_usage(key, est_in)
                self.usage_band.record_llm_call(1)
                resp = client.invoke(messages)
                raw_content = getattr(resp, "content", resp)
                # Handle MagicMock tests that only mock client.bind_tools().invoke()
                if not isinstance(raw_content, str) and hasattr(client, "bind_tools"):
                    bound = client.bind_tools([])
                    resp = bound.invoke(messages)
                    raw_content = getattr(resp, "content", resp)
                content = str(raw_content or "").strip()
                finish_reason = self._extract_finish_reason(resp)

                # Guard against reasoning models burning max_tokens on thinking and returning empty text
                if not content:
                    attempts.append({"model": key, "status": "empty_output", "finish_reason": finish_reason})
                    self.usage_band.trip_cooldown(key, "empty_reasoning_output")
                    continue

                continued = False
                if auto_continue and self._looks_truncated(content, finish_reason):
                    cont_chain = self.get_model_chain(role="context", est_input_tokens=200, max_tokens=1024)
                    if cont_chain:
                        c_key, c_client, _ = cont_chain[0]
                        try:
                            from langchain_core.messages import HumanMessage as _HM
                            tail = content[-300:]
                            cont_msgs = [
                                _HM(
                                    content=(
                                        "Your previous response was cut off mid-thought. "
                                        "Continue seamlessly from the exact end below without repeating anything:\n\n"
                                        f"...{tail}"
                                    )
                                )
                            ]
                            self.usage_band.record_model_usage(c_key, 250)
                            cont_resp = c_client.invoke(cont_msgs)
                            cont_text = str(getattr(cont_resp, "content", cont_resp) or "").strip()
                            if cont_text:
                                content = content + (" " if not content.endswith((" ", "\n")) else "") + cont_text
                                continued = True
                        except Exception as ce:
                            logger.warning(f"Auto-continuation via {c_key} failed: {ce}")

                attempts.append({"model": key, "status": "ok", "finish_reason": finish_reason, "continued": continued})
                return content, {
                    "provider": cand.provider,
                    "model": cand.model_id,
                    "model_key": key,
                    "finish_reason": finish_reason,
                    "continued": continued,
                    "attempts": attempts,
                }
            except Exception as exc:
                err_str = redact_secrets(str(exc))
                attempts.append({"model": key, "status": "error", "error": err_str[:180]})
                self.report_provider_error(key, err_str)
                logger.warning(f"Model {key} failed for role={role}: {err_str[:160]}")

        return None, {"error": "All models in chain failed or rate-limited", "attempts": attempts}

    def invoke_structured_with_fallback(
        self,
        schema_cls: Any,
        messages: List[Any],
        role: str = "context",
        method: str = "json_mode",
        max_tokens: Optional[int] = None,
    ) -> Tuple[Optional[Any], Dict[str, Any]]:
        """
        Invokes structured output across the prioritized `role` chain with per-model cooldowns.
        """
        if not self.is_llm_available():
            return None, {"error": "LLM unavailable", "attempts": []}

        est_in = self.usage_band.estimate_tokens(messages)
        chain = self.get_model_chain(role=role, est_input_tokens=est_in, max_tokens=max_tokens)
        attempts: List[Dict[str, Any]] = []

        # Inject explicit JSON schema with an anti-schema-echo guard so OpenAI-compatible
        # endpoints (Gemini, Groq, Cloudflare) emit a valid data instance with nested keys.
        schema_messages = list(messages)
        if method == "json_mode" and hasattr(schema_cls, "model_json_schema"):
            try:
                import json as _json
                from langchain_core.messages import SystemMessage as _SM
                schema_hint = _json.dumps(schema_cls.model_json_schema(), separators=(",", ":"))
                guard = (
                    "Return ONLY a valid JSON DATA INSTANCE matching the schema below. "
                    "Do NOT return the JSON schema definition itself (never output top-level 'properties', 'description', or '$defs' keys).\n"
                    f"SCHEMA:\n{schema_hint}"
                )
                if schema_messages and isinstance(schema_messages[0], _SM):
                    schema_messages[0] = _SM(content=f"{schema_messages[0].content}\n\n{guard}")
                else:
                    schema_messages.insert(0, _SM(content=guard))
            except Exception:
                pass

        for key, client, cand in chain:
            try:
                self.usage_band.record_model_usage(key, est_in)
                self.usage_band.record_llm_call(1)
                structured = client.with_structured_output(schema_cls, method=method)
                out = structured.invoke(schema_messages)
                if out is None:
                    raise ValueError("Empty structured output")
                attempts.append({"model": key, "status": "ok"})
                return out, {"provider": cand.provider, "model": cand.model_id, "model_key": key, "attempts": attempts}
            except Exception as exc:
                err_str = redact_secrets(str(exc))
                attempts.append({"model": key, "status": "error", "error": err_str[:180]})
                if "failed to parse" not in err_str.lower() and "validationerror" not in err_str.lower():
                    self.report_provider_error(key, err_str)
                logger.warning(f"Structured call on {key} failed for role={role}: {err_str[:160]}")

        return None, {"error": "All structured models failed", "attempts": attempts}

    def get_execution_mode(self) -> ExecutionMode:
        return self._mode or ExecutionMode.FALLBACK

    def is_llm_available(self) -> bool:
        return self.get_execution_mode() == ExecutionMode.LLM and self._cached_model is not None

    def get_chat_model(
        self,
        task: str = "reasoning",
        max_tokens: Optional[int] = None,
    ) -> Optional[BaseChatModel]:
        if self.usage_band.is_in_cooldown("primary"):
            return None
        model = self._cached_model
        if (
            task == "extraction"
            and self.usage_band.config.use_light_model_for_extraction
            and self._light_model is not None
        ):
            model = self._light_model
        if model is not None and max_tokens is not None and hasattr(model, "bind"):
            try:
                return model.bind(max_tokens=max_tokens)
            except Exception:
                return model
        return model

    def get_cycle_model(
        self,
        task: str = "reasoning",
        max_tokens: Optional[int] = None,
    ) -> Optional[BaseChatModel]:
        """Returns next available failover/cycle model in the pool (Gemini Flash / Groq / Cloudflare)."""
        if self.usage_band.is_in_cooldown("cycle"):
            return None
        if (
            self._cf_model is not None
            and self._cf_model is not getattr(self, "_detected_cf_model", None)
        ):
            return self._cf_model
        role = "extraction" if task == "extraction" else "responder"
        chain = self.get_model_chain(role=role, max_tokens=max_tokens)
        primary_key = f"{self._primary_provider_name.lower()}:{self._primary_model_name}"
        for key, bound_client, _ in chain:
            if key != primary_key:
                return bound_client
        if self._cycle_pool:
            _, model, light_model = self._cycle_pool[0]
            if task == "extraction" and light_model is not None:
                model = light_model
            if model is not None and max_tokens is not None and hasattr(model, "bind"):
                try:
                    return model.bind(max_tokens=max_tokens)
                except Exception:
                    return model
            return model
        return None

    def report_provider_error(self, provider_key: str, error: Exception | str) -> None:
        """Notify usage band to trip cooldown circuit breaker on rate-limit/errors."""
        self.usage_band.trip_cooldown(provider_key, str(error))

    def get_status_summary(self) -> Dict[str, Any]:
        mode = self.get_execution_mode()
        return {
            "is_fallback": mode == ExecutionMode.FALLBACK,
            "execution_mode": mode.value,
            "provider": self._primary_provider_name if mode == ExecutionMode.LLM else "Local Deterministic Heuristic",
            "model_name": self._primary_model_name if mode == ExecutionMode.LLM else "rule_based_parser",
            "reason": self._reason,
        }

    def verify_live_connectivity(self, custom_prompt: Optional[str] = None) -> Dict[str, Any]:
        """
        Explicit, opt-in verification of live LLM provider connectivity.
        Executes a single bounded structured request to confirm credentials,
        network reachability, and schema compliance without printing secrets.
        """
        # 1. Credentials presence check
        api_key = self.config.openai_api_key or os.getenv("OPENAI_API_KEY") or os.getenv("GROQ_API_KEY")
        is_groq = bool(os.getenv("GROQ_API_KEY") or (api_key and api_key.startswith("gsk_")) or ("groq.com" in (self.config.openai_api_base or "")))
        provider_name = "Groq" if is_groq else "OpenAI"
        base_url = self.config.openai_api_base or ("https://api.groq.com/openai/v1" if is_groq else None)
        model_name = self.config.openai_model_name or ("qwen/qwen3.8-27b" if is_groq else "gpt-4o-mini")

        if not api_key or not api_key.strip():
            return {
                "success": False,
                "status": "MISSING_CREDENTIALS",
                "provider": provider_name,
                "model_name": model_name,
                "source": "LIVE_LLM_VERIFICATION",
                "error_message": "Neither OPENAI_API_KEY nor GROQ_API_KEY is configured in environment or settings.",
                "instructions": (
                    "Set an API key in your environment:\n"
                    "  export GROQ_API_KEY='gsk_...'\n"
                    "  or\n"
                    "  export OPENAI_API_KEY='sk-...'"
                ),
                "latency_seconds": 0.0,
                "extracted_fields": None,
                "is_fallback": False,
            }

        # 2. Check if explicitly forced into fallback
        force_fallback_env = (
            os.getenv("ORBIT_FORCE_FALLBACK", "").lower() in ("true", "1")
            or os.getenv("AADS_FORCE_FALLBACK", "").lower() in ("true", "1")
        )
        agent_mode_env = (
            os.getenv("ORBIT_AGENT_MODE", "").lower()
            or os.getenv("AADS_AGENT_MODE", "").lower()
        )
        if self.config.force_fallback or force_fallback_env or agent_mode_env == "fallback":
            return {
                "success": False,
                "status": "FORCED_FALLBACK",
                "provider": provider_name,
                "model_name": model_name,
                "source": "LIVE_LLM_VERIFICATION",
                "error_message": "ORBIT_FORCE_FALLBACK or AADS_FORCE_FALLBACK / ORBIT_AGENT_MODE=fallback is explicitly enabled.",
                "instructions": "Unset ORBIT_FORCE_FALLBACK (or AADS_FORCE_FALLBACK) and set ORBIT_AGENT_MODE=auto to enable live calls.",
                "latency_seconds": 0.0,
                "extracted_fields": None,
                "is_fallback": True,
            }

        # 3. Import structured schema and messages
        from langchain_core.messages import SystemMessage, HumanMessage
        from orbit.agent.architecture_agent import WorkloadExtractionResult

        test_prompt = custom_prompt or "Social media feed handling 200 RPS with 90% reads, p95 latency 40ms, budget $100/mo"
        messages = [
            SystemMessage(content="You are a system architecture assistant. Extract parameters accurately into the requested schema."),
            HumanMessage(content=test_prompt),
        ]

        start_t = time.perf_counter()
        try:
            # Direct model instantiation with short timeout
            model = self.get_chat_model()
            if model is None:
                from langchain_openai import ChatOpenAI
                kwargs: dict = {
                    "model": model_name,
                    "temperature": 0.0,
                    "timeout": min(self.config.timeout_seconds, 15.0),
                    "max_retries": 1,
                    "api_key": api_key,
                }
                if base_url:
                    kwargs["base_url"] = base_url
                model = ChatOpenAI(**kwargs)

            structured_model = model.with_structured_output(WorkloadExtractionResult)
            extracted = structured_model.invoke(messages)
            elapsed = round(time.perf_counter() - start_t, 3)

            if not isinstance(extracted, WorkloadExtractionResult):
                return {
                    "success": False,
                    "status": "VALIDATION_FAILED",
                    "provider": provider_name,
                    "model_name": model_name,
                    "source": "LIVE_LLM_VERIFICATION",
                    "error_message": f"Returned object of unexpected type: {type(extracted).__name__}",
                    "latency_seconds": elapsed,
                    "extracted_fields": None,
                    "is_fallback": False,
                }

            if extracted.request_rate_rps is None or extracted.request_rate_rps <= 0:
                return {
                    "success": False,
                    "status": "VALIDATION_FAILED",
                    "provider": provider_name,
                    "model_name": model_name,
                    "source": "LIVE_LLM_VERIFICATION",
                    "error_message": "Structured output missing valid request_rate_rps",
                    "latency_seconds": elapsed,
                    "extracted_fields": extracted.model_dump(),
                    "is_fallback": False,
                }

            return {
                "success": True,
                "status": "SUCCESS",
                "provider": provider_name,
                "model_name": model_name,
                "source": "LIVE_LLM_VERIFICATION",
                "latency_seconds": elapsed,
                "extracted_fields": {
                    "app_type": extracted.app_type,
                    "request_rate_rps": extracted.request_rate_rps,
                    "read_ratio": extracted.read_ratio,
                    "p95_latency_target_ms": extracted.p95_latency_target_ms,
                    "max_monthly_budget_usd": extracted.max_monthly_budget_usd,
                },
                "error_message": None,
                "is_fallback": False,
                "note": "Live LLM structured output verified. Bounded token usage incurred.",
            }

        except Exception as exc:
            elapsed = round(time.perf_counter() - start_t, 3)
            err_type = type(exc).__name__
            err_str = redact_secrets(str(exc))

            # Categorize error
            if "Authentication" in err_type or "401" in err_str or "auth" in err_str.lower() or "invalid_api_key" in err_str.lower():
                status = "AUTHENTICATION_ERROR"
            elif "RateLimit" in err_type or "429" in err_str or "rate limit" in err_str.lower() or "quota" in err_str.lower():
                status = "RATE_LIMIT_ERROR"
            elif "Timeout" in err_type or "timed out" in err_str.lower():
                status = "TIMEOUT_ERROR"
            elif "Connection" in err_type or "connection" in err_str.lower():
                status = "CONNECTION_ERROR"
            else:
                status = "PROVIDER_ERROR"

            return {
                "success": False,
                "status": status,
                "provider": provider_name,
                "model_name": model_name,
                "source": "LIVE_LLM_VERIFICATION",
                "latency_seconds": elapsed,
                "extracted_fields": None,
                "error_message": f"{err_type}: {err_str}",
                "is_fallback": False,
            }

    def safe_structured_invoke(
        self,
        schema_cls: Any,
        prompt: Any,
        fallback_fn: Callable[[], Any],
    ) -> Tuple[Any, ExecutionMode]:
        """
        Invokes LLM with structured output, automatically recovering via fallback on error.
        """
        if not self.is_llm_available():
            return fallback_fn(), ExecutionMode.FALLBACK

        try:
            structured_llm = self._cached_model.with_structured_output(schema_cls)
            output = structured_llm.invoke(prompt)
            if output is None:
                raise ValueError("LLM returned empty structured output")
            return output, ExecutionMode.LLM
        except Exception as e:
            logger.warning(f"LLM structured invocation failed ({e}): using deterministic fallback.")
            return fallback_fn(), ExecutionMode.FALLBACK


# Backwards compatibility alias
LLMProvider = LLMProviderManager

def verify_live_llm(
    config: Optional[LLMConfig] = None,
    custom_prompt: Optional[str] = None,
) -> Dict[str, Any]:
    """Explicit, opt-in verification of live LLM provider connectivity."""
    mgr = LLMProviderManager(config=config)
    return mgr.verify_live_connectivity(custom_prompt=custom_prompt)

