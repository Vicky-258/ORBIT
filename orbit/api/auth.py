"""
Lightweight Email/Password Authentication & Per-User Rate Limiting for ORBIT POC Deployment.
"""
import os
import time
from collections import defaultdict
from threading import Lock
from typing import Dict, List, Optional
from fastapi import HTTPException, Request


def is_auth_required() -> bool:
    return os.getenv("ORBIT_REQUIRE_AUTH", "false").strip().lower() in ("true", "1", "yes")


def is_demo_mode() -> bool:
    return os.getenv("ORBIT_DEMO_MODE", "false").strip().lower() in ("true", "1", "yes")


def extract_bearer_token(request: Request) -> Optional[str]:
    auth_header = request.headers.get("authorization") or request.headers.get("Authorization") or ""
    if auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip()
    return None


def get_optional_user(request: Request, store: object) -> Optional[Dict[str, str]]:
    token = extract_bearer_token(request)
    if not token or not hasattr(store, "get_user_by_token"):
        return None
    return store.get_user_by_token(token)


def require_user_if_enabled(request: Request, store: object) -> Optional[Dict[str, str]]:
    user = get_optional_user(request, store)
    if is_auth_required() and user is None:
        raise HTTPException(status_code=401, detail="Authentication required. Please sign in.")
    return user


class UserRateLimiter:
    """Thread-safe 60-second sliding-window per-user rate limiter."""

    def __init__(self, default_rpm: int = 15):
        self.default_rpm = default_rpm
        self._hits: Dict[str, List[float]] = defaultdict(list)
        self._lock = Lock()

    def check(self, key: str, max_rpm: Optional[int] = None) -> None:
        limit = max_rpm if max_rpm is not None else int(os.getenv("ORBIT_USER_RPM", str(self.default_rpm)))
        if limit <= 0:
            return
        now = time.time()
        cutoff = now - 60.0
        with self._lock:
            recent = [t for t in self._hits[key] if t >= cutoff]
            if len(recent) >= limit:
                self._hits[key] = recent
                raise HTTPException(
                    status_code=429,
                    detail=f"Rate limit exceeded ({limit} requests/min per user). Please wait a few seconds.",
                )
            recent.append(now)
            self._hits[key] = recent
