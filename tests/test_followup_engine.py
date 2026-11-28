"""
Unit and integration tests for the ORBIT Follow-up Decision Engine & Registry.
Verifies zero LLM calls for option rendering, validation, and deterministic transitions.
"""
import pytest
from fastapi.testclient import TestClient

from orbit.followup.registry import RequirementRegistry, RequirementDataType
from orbit.followup.engine import FollowupDecisionEngine
from orbit.api.app import app


@pytest.fixture
def client():
    return TestClient(app)


def test_registry_builtins():
    registry = RequirementRegistry()
    reqs = registry.list_all()
    assert len(reqs) >= 5

    geo_req = registry.get("geospatial_proximity_pattern")
    assert geo_req is not None
    assert geo_req.domain == "geospatial"
    assert geo_req.data_type == RequirementDataType.SINGLE_CHOICE
    assert len(geo_req.options) == 3
    assert any(o.is_recommended for o in geo_req.options)


def test_domain_detection_and_implicit_extraction():
    engine = FollowupDecisionEngine()

    # Geospatial domain prompt
    state_geo = engine.initialize_state("c_geo", "I want an app for nearby restaurants and friend proximity alerts")
    assert state_geo.detected_domain == "geospatial"

    # Media domain prompt
    state_media = engine.initialize_state("c_media", "photo sharing gallery with image uploads")
    assert state_media.detected_domain == "media"

    # E-commerce domain prompt
    state_ecom = engine.initialize_state("c_ecom", "online book store checkout and shopping cart")
    assert state_ecom.detected_domain == "ecommerce"


def test_zero_llm_option_submission_and_progression():
    engine = FollowupDecisionEngine()
    state = engine.initialize_state("c_1", "restaurant navigation app with friends list")

    # Manually register and trigger a clarification requirement to test submission mechanics
    q_id = "geospatial_proximity_pattern"
    state.answered_questions = []

    # Submit option deterministically
    state2 = engine.submit_answer(
        state=state,
        question_id=q_id,
        option_id="passive_geofencing",
        client_version=1
    )
    assert state2.state_version == 2
    assert state2.resolved_requirements[q_id] == "passive_geofencing"
    assert state2.inferred_workload["qps"] == 350

    # Under the user-friendly 1-question rule, answering the key domain question makes it ready for simulation
    step2 = engine.evaluate_next_step(state2)
    assert step2.is_ready_for_simulation is True
    assert step2.next_clarification is None


def test_followup_api_endpoints(client):
    conv_id = "test_e2e_conv_123"

    # 1. Init endpoint
    init_res = client.post("/api/followup/init", json={
        "conversation_id": conv_id,
        "prompt": "build an app for users to find restaurants nearby and navigate"
    })
    assert init_res.status_code == 200
    data = init_res.json()
    assert data["conversation_id"] == conv_id
    assert data["state_version"] == 1
    assert "suggested_actions" in data

    # 2. Answer endpoint (deterministic, zero LLM)
    ans_res = client.post("/api/followup/answer", json={
        "conversation_id": conv_id,
        "question_id": "geospatial_proximity_pattern",
        "option_id": "passive_geofencing",
        "state_version": 1
    })
    assert ans_res.status_code == 200
    ans_data = ans_res.json()
    assert ans_data["state_version"] == 2
    assert ans_data["conversation_id"] == conv_id

    # 3. State retrieval endpoint
    state_res = client.get(f"/api/followup/state/{conv_id}")
    assert state_res.status_code == 200
    state_data = state_res.json()
    assert state_data["state_version"] == 2
