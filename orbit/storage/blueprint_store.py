"""
SQLite-backed persistence for ORBIT shared blueprints and conversation sessions.
Zero-setup local persistence using Python's built-in sqlite3 module.
"""
import json
import os
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional


DEFAULT_DB_PATH = Path(os.environ.get("ORBIT_DB_PATH", "data/orbit_state.db"))


class BlueprintStore:
    """Thread-safe SQLite store for shared architecture blueprints and chat sessions."""

    def __init__(self, db_path: Optional[Path | str] = None):
        self.db_path = Path(db_path) if db_path is not None else DEFAULT_DB_PATH
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS shared_blueprints (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    prompt TEXT NOT NULL DEFAULT '',
                    workload_json TEXT NOT NULL,
                    response_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS chat_sessions (
                    conversation_id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS learned_models (
                    model_key TEXT PRIMARY KEY,
                    model_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS llm_cache (
                    cache_key TEXT PRIMARY KEY,
                    response_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    scope_key TEXT NOT NULL DEFAULT '',
                    norm_tokens TEXT NOT NULL DEFAULT ''
                );
                """
            )
            # Safe migration for existing DBs created before scope_key/norm_tokens existed
            cols = {r["name"] for r in conn.execute("PRAGMA table_info(llm_cache)").fetchall()}
            if "scope_key" not in cols:
                conn.execute("ALTER TABLE llm_cache ADD COLUMN scope_key TEXT NOT NULL DEFAULT ''")
            if "norm_tokens" not in cols:
                conn.execute("ALTER TABLE llm_cache ADD COLUMN norm_tokens TEXT NOT NULL DEFAULT ''")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS provider_state (
                    state_key TEXT PRIMARY KEY,
                    state_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )
            conn.commit()

    # ------------------------------------------------------------------
    # Shared Blueprints
    # ------------------------------------------------------------------
    def save_blueprint(
        self,
        title: str,
        prompt: str,
        workload: Dict[str, Any],
        response: Dict[str, Any],
        blueprint_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Persist a snapshot of a simulated architecture blueprint for sharing."""
        bp_id = blueprint_id or f"bp_{uuid.uuid4().hex[:10]}"
        created_at = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO shared_blueprints
                    (id, title, prompt, workload_json, response_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    bp_id,
                    title or "Shared Architecture Blueprint",
                    prompt or "",
                    json.dumps(workload or {}),
                    json.dumps(response or {}),
                    created_at,
                ),
            )
            conn.commit()
        return {
            "id": bp_id,
            "title": title or "Shared Architecture Blueprint",
            "created_at": created_at,
        }

    def get_blueprint(self, blueprint_id: str) -> Optional[Dict[str, Any]]:
        """Retrieve a shared blueprint snapshot by ID."""
        with self._connect() as conn:
            row = conn.execute(
                "SELECT id, title, prompt, workload_json, response_json, created_at FROM shared_blueprints WHERE id = ?",
                (blueprint_id,),
            ).fetchone()
        if row is None:
            return None
        return {
            "id": row["id"],
            "title": row["title"],
            "prompt": row["prompt"],
            "workload": json.loads(row["workload_json"]),
            "response": json.loads(row["response_json"]),
            "created_at": row["created_at"],
        }

    def list_blueprints(self, limit: int = 30) -> List[Dict[str, Any]]:
        """List recent shared blueprint summaries."""
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT id, title, prompt, created_at FROM shared_blueprints ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [
            {
                "id": r["id"],
                "title": r["title"],
                "prompt": r["prompt"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]

    # ------------------------------------------------------------------
    # Conversation Sessions
    # ------------------------------------------------------------------
    def upsert_session(self, conversation_id: str, title: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Insert or update a conversation session."""
        updated_at = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO chat_sessions
                    (conversation_id, title, payload_json, updated_at)
                VALUES (?, ?, ?, ?)
                """,
                (
                    conversation_id,
                    title or "Architecture Session",
                    json.dumps(payload or {}),
                    updated_at,
                ),
            )
            conn.commit()
        return {
            "conversation_id": conversation_id,
            "title": title or "Architecture Session",
            "updated_at": updated_at,
        }

    def list_sessions(self, limit: int = 50) -> List[Dict[str, Any]]:
        """List saved conversation sessions ordered by most recently updated."""
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT conversation_id, title, payload_json, updated_at FROM chat_sessions ORDER BY updated_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        results: List[Dict[str, Any]] = []
        for r in rows:
            payload = json.loads(r["payload_json"])
            payload.setdefault("id", r["conversation_id"])
            payload.setdefault("title", r["title"])
            payload["updated_at"] = r["updated_at"]
            results.append(payload)
        return results

    def delete_session(self, conversation_id: str) -> bool:
        """Delete a conversation session by ID."""
        with self._connect() as conn:
            cur = conn.execute(
                "DELETE FROM chat_sessions WHERE conversation_id = ?",
                (conversation_id,),
            )
            conn.commit()
            return cur.rowcount > 0

    # ------------------------------------------------------------------
    # Learned Component Performance Models
    # ------------------------------------------------------------------
    def save_model(self, model_key: str, model_data: Dict[str, Any]) -> None:
        """Persist a benchmark-trained component ModelRecord."""
        created_at = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO learned_models (model_key, model_json, created_at)
                VALUES (?, ?, ?)
                """,
                (model_key, json.dumps(model_data), created_at),
            )
            conn.commit()

    def load_models(self) -> List[Dict[str, Any]]:
        """Load all persisted component ModelRecord payloads."""
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT model_json FROM learned_models ORDER BY created_at ASC"
            ).fetchall()
        return [json.loads(r["model_json"]) for r in rows]

    # ------------------------------------------------------------------
    # LLM Usage Band Response Cache
    # ------------------------------------------------------------------
    def get_cached_llm_response(
        self, cache_key: str, max_age_seconds: int = 86400
    ) -> Optional[Dict[str, Any]]:
        """Return cached LLM response if present and within TTL."""
        with self._connect() as conn:
            row = conn.execute(
                "SELECT response_json, created_at FROM llm_cache WHERE cache_key = ?",
                (cache_key,),
            ).fetchone()
        if row is None:
            return None
        try:
            created = datetime.fromisoformat(row["created_at"])
            age = (datetime.now(timezone.utc) - created).total_seconds()
            if max_age_seconds > 0 and age > max_age_seconds:
                return None
        except Exception:
            return None
        return json.loads(row["response_json"])

    def save_cached_llm_response(
        self,
        cache_key: str,
        response_data: Dict[str, Any],
        scope_key: str = "",
        norm_tokens: str = "",
        max_entries: int = 500,
    ) -> None:
        """Persist an LLM response into the usage-band cache and prune old rows."""
        created_at = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO llm_cache (cache_key, response_json, created_at, scope_key, norm_tokens)
                VALUES (?, ?, ?, ?, ?)
                """,
                (cache_key, json.dumps(response_data), created_at, scope_key, norm_tokens),
            )
            # Keep cache bounded to max_entries most recent rows
            conn.execute(
                """
                DELETE FROM llm_cache
                WHERE cache_key NOT IN (
                    SELECT cache_key FROM llm_cache ORDER BY created_at DESC LIMIT ?
                )
                """,
                (max_entries,),
            )
            conn.commit()

    def find_fuzzy_cached_llm_response(
        self,
        scope_key: str,
        query_tokens: List[str],
        threshold: float = 0.85,
        max_age_seconds: int = 86400,
    ) -> Optional[Dict[str, Any]]:
        """Find a semantically similar cached response within the same architecture scope using Jaccard similarity."""
        if not scope_key or not query_tokens:
            return None
        q_set = set(query_tokens)
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT response_json, created_at, norm_tokens
                FROM llm_cache
                WHERE scope_key = ? AND norm_tokens != ''
                ORDER BY created_at DESC
                LIMIT 40
                """,
                (scope_key,),
            ).fetchall()

        now = datetime.now(timezone.utc)
        best_score = 0.0
        best_payload: Optional[Dict[str, Any]] = None
        for r in rows:
            try:
                created = datetime.fromisoformat(r["created_at"])
                if max_age_seconds > 0 and (now - created).total_seconds() > max_age_seconds:
                    continue
            except Exception:
                continue
            cand_set = set(r["norm_tokens"].split())
            if not cand_set:
                continue
            union = q_set | cand_set
            score = len(q_set & cand_set) / len(union) if union else 0.0
            if score >= threshold and score > best_score:
                best_score = score
                best_payload = json.loads(r["response_json"])
        return best_payload

    # ------------------------------------------------------------------
    # Shared Provider Cooldowns & Daily Usage Counters (Multi-Worker Safe)
    # ------------------------------------------------------------------
    def get_provider_state(self, state_key: str) -> Optional[Dict[str, Any]]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT state_json FROM provider_state WHERE state_key = ?",
                (state_key,),
            ).fetchone()
        return json.loads(row["state_json"]) if row else None

    def set_provider_state(self, state_key: str, data: Dict[str, Any]) -> None:
        updated_at = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO provider_state (state_key, state_json, updated_at)
                VALUES (?, ?, ?)
                """,
                (state_key, json.dumps(data), updated_at),
            )
            conn.commit()

    def increment_daily_usage(self, day_key: str, amount: int = 1) -> int:
        state_key = f"daily_calls:{day_key}"
        with self._connect() as conn:
            row = conn.execute(
                "SELECT state_json FROM provider_state WHERE state_key = ?",
                (state_key,),
            ).fetchone()
            cur = json.loads(row["state_json"]).get("count", 0) if row else 0
            nxt = cur + amount
            updated_at = datetime.now(timezone.utc).isoformat()
            conn.execute(
                """
                INSERT OR REPLACE INTO provider_state (state_key, state_json, updated_at)
                VALUES (?, ?, ?)
                """,
                (state_key, json.dumps({"count": nxt}), updated_at),
            )
            conn.commit()
            return nxt

    def get_daily_usage(self, day_key: str) -> int:
        data = self.get_provider_state(f"daily_calls:{day_key}")
        return int(data.get("count", 0)) if data else 0
