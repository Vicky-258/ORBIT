"""Tests for SQLite blueprint sharing and persistent session endpoints."""
from fastapi.testclient import TestClient

from orbit.api import routes
from orbit.api.app import app
from orbit.storage.blueprint_store import BlueprintStore


def test_blueprint_store_roundtrip(tmp_path):
    db_file = tmp_path / "test_orbit.db"
    store = BlueprintStore(db_path=db_file)

    saved = store.save_blueprint(
        title="Architecture B — Cached Reads",
        prompt="500 RPS e-commerce catalog",
        workload={"qps": 500, "p95_sla_ms": 100},
        response={"recommendation": {"winner_id": "arch_b_cached"}},
    )
    assert saved["id"].startswith("bp_")

    loaded = store.get_blueprint(saved["id"])
    assert loaded is not None
    assert loaded["title"] == "Architecture B — Cached Reads"
    assert loaded["workload"]["qps"] == 500
    assert loaded["response"]["recommendation"]["winner_id"] == "arch_b_cached"

    listed = store.list_blueprints()
    assert len(listed) == 1
    assert listed[0]["id"] == saved["id"]

    assert store.get_blueprint("bp_nonexistent") is None


def test_session_store_roundtrip(tmp_path):
    db_file = tmp_path / "test_sessions.db"
    store = BlueprintStore(db_path=db_file)

    store.upsert_session(
        conversation_id="conv_123",
        title="E-commerce API",
        payload={"id": "conv_123", "title": "E-commerce API", "messages": [{"id": "m1", "content": "hi"}]},
    )

    sessions = store.list_sessions()
    assert len(sessions) == 1
    assert sessions[0]["id"] == "conv_123"
    assert sessions[0]["messages"][0]["content"] == "hi"

    assert store.delete_session("conv_123") is True
    assert store.delete_session("conv_123") is False
    assert store.list_sessions() == []


def test_api_blueprints_and_sessions_endpoints(tmp_path, monkeypatch):
    temp_store = BlueprintStore(db_path=tmp_path / "api_test.db")
    monkeypatch.setattr(routes, "blueprint_store", temp_store)

    client = TestClient(app)

    # 1. Create & retrieve shared blueprint
    create_res = client.post(
        "/api/blueprints",
        json={
            "title": "Shared Cached Stack",
            "prompt": "500 RPS feed",
            "workload": {"qps": 500},
            "response": {"candidates": [{"id": "arch_b"}]},
        },
    )
    assert create_res.status_code == 200
    created = create_res.json()
    bp_id = created["id"]
    assert f"blueprint={bp_id}" in created["share_path"]

    get_res = client.get(f"/api/blueprints/{bp_id}")
    assert get_res.status_code == 200
    assert get_res.json()["title"] == "Shared Cached Stack"

    missing_res = client.get("/api/blueprints/bp_missing")
    assert missing_res.status_code == 404

    # 2. Upsert, list, and delete chat session
    put_res = client.put(
        "/api/sessions/conv_api_1",
        json={
            "title": "API Session",
            "payload": {"id": "conv_api_1", "messages": []},
        },
    )
    assert put_res.status_code == 200

    list_res = client.get("/api/sessions")
    assert list_res.status_code == 200
    assert len(list_res.json()["sessions"]) == 1

    del_res = client.delete("/api/sessions/conv_api_1")
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True
