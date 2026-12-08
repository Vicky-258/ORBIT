"""Tests for email/password authentication, user-scoped sessions, and per-user rate limiting."""
import pytest
from fastapi.testclient import TestClient

from orbit.api.app import app
from orbit.api.auth import UserRateLimiter
from orbit.api import routes
from orbit.storage.blueprint_store import BlueprintStore


def test_auth_and_user_session_isolation(tmp_path, monkeypatch):
    temp_store = BlueprintStore(db_path=tmp_path / "test_auth.db")
    monkeypatch.setattr(routes, "blueprint_store", temp_store)
    monkeypatch.setenv("ORBIT_REQUIRE_AUTH", "true")

    client = TestClient(app)

    # Unauthenticated request blocked when ORBIT_REQUIRE_AUTH=true
    assert client.get("/api/sessions").status_code == 401

    # Register User A and User B
    reg_a = client.post("/api/auth/register", json={"email": "alice@example.com", "password": "password123"})
    assert reg_a.status_code == 200
    token_a = reg_a.json()["token"]

    reg_b = client.post("/api/auth/register", json={"email": "bob@example.com", "password": "password456"})
    assert reg_b.status_code == 200
    token_b = reg_b.json()["token"]

    # Duplicate email rejected
    dup = client.post("/api/auth/register", json={"email": "alice@example.com", "password": "password123"})
    assert dup.status_code == 400

    # Login works and /auth/me returns user
    login_a = client.post("/api/auth/login", json={"email": "alice@example.com", "password": "password123"})
    assert login_a.status_code == 200
    me_a = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token_a}"})
    assert me_a.status_code == 200
    assert me_a.json()["user"]["email"] == "alice@example.com"

    # Alice saves a session; Bob must NOT see or delete it
    client.put(
        "/api/sessions/conv_alice_1",
        json={"title": "Alice Design", "payload": {"id": "conv_alice_1", "messages": []}},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    alice_list = client.get("/api/sessions", headers={"Authorization": f"Bearer {token_a}"}).json()["sessions"]
    bob_list = client.get("/api/sessions", headers={"Authorization": f"Bearer {token_b}"}).json()["sessions"]
    assert len(alice_list) == 1
    assert len(bob_list) == 0

    del_bob = client.delete("/api/sessions/conv_alice_1", headers={"Authorization": f"Bearer {token_b}"})
    assert del_bob.json()["deleted"] is False

    # Logout revokes token
    client.post("/api/auth/logout", headers={"Authorization": f"Bearer {token_a}"})
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token_a}"}).status_code == 401


def test_per_user_rate_limiter():
    limiter = UserRateLimiter(default_rpm=2)
    limiter.check("user:u1")
    limiter.check("user:u1")
    with pytest.raises(Exception) as exc:
        limiter.check("user:u1")
    assert getattr(exc.value, "status_code", None) == 429
    # Independent user u2 is unaffected
    limiter.check("user:u2")
