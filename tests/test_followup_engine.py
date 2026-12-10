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

    # Since no infra budget was mentioned in the prompt, ORBIT asks budget_tier next
    step2 = engine.evaluate_next_step(state2)
    assert step2.is_ready_for_simulation is False
    assert step2.next_clarification is not None
    assert step2.next_clarification.requirement_id == "budget_tier"

    # Answering budget_tier makes the state ready for simulation
    state3 = engine.submit_answer(
        state=state2,
        question_id="budget_tier",
        option_id="budget_balanced",
        client_version=2,
    )
    step3 = engine.evaluate_next_step(state3)
    assert step3.is_ready_for_simulation is True
    assert step3.next_clarification is None
    assert state3.inferred_workload["budget_usd"] == 300
    assert state3.inferred_workload["budget_is_hard"] is True
    assert state3.inferred_workload["optimization_profile"] == "BALANCED"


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


def test_context_scoped_budget_ignores_domain_prices():
    engine = FollowupDecisionEngine()

    # Domain prices ("cheaper restaurant", "within 100$") must NOT be mistaken for cloud infra budget
    for prompt in [
        "i want a app that suggest cheaper restaraunt to users like within 100$",
        "book cheap flights under $200 and hotels",
        "marketplace for used laptops under $300",
    ]:
        assert engine.extract_budget_preference(prompt, require_infra_context=True) is None
        implicit = engine.extract_implicit_values(prompt)
        assert "budget_usd" not in implicit
        assert "budget_resolved" not in implicit

        state = engine.initialize_state("c_domain_price", prompt)
        step = engine.evaluate_next_step(state)
        assert step.is_ready_for_simulation is False
        assert step.next_clarification is not None
        assert step.next_clarification.requirement_id == "budget_tier"


def test_context_scoped_budget_extracts_explicit_infra_budgets():
    engine = FollowupDecisionEngine()

    # Explicit infra dollar amounts
    pref1 = engine.extract_budget_preference("restaurant app with monthly infra budget of $120", require_infra_context=True)
    assert pref1 is not None and pref1["budget_usd"] == 120 and pref1["budget_is_hard"] is True

    pref2 = engine.extract_budget_preference("review app with hosting under $80/mo", require_infra_context=True)
    assert pref2 is not None and pref2["budget_usd"] == 80 and pref2["budget_is_hard"] is True

    # Explicit "no budget / doesn't matter"
    pref3 = engine.extract_budget_preference("restaurant app, no budget limit for servers", require_infra_context=True)
    assert pref3 is not None and pref3["budget_is_hard"] is False and pref3["optimization_profile"] == "PERFORMANCE_OPTIMIZED"

    # Explicit cheap hosting
    pref4 = engine.extract_budget_preference("simple blog with cheap cloud hosting", require_infra_context=True)
    assert pref4 is not None and pref4["budget_usd"] == 150 and pref4["optimization_profile"] == "COST_OPTIMIZED"

    # When budget IS explicitly given, budget_tier question is skipped
    state = engine.initialize_state("c_explicit", "restaurant app with hosting under $80/mo")
    assert state.resolved_requirements.get("budget_resolved") is True
    assert state.inferred_workload["budget_usd"] == 80
    step = engine.evaluate_next_step(state)
    assert step.is_ready_for_simulation is True
    assert step.next_clarification is None


def test_budget_tier_free_text_answer_parsing():
    engine = FollowupDecisionEngine()
    state = engine.initialize_state("c_ft", "i want a app that suggest cheaper restaraunt to users like within 100$")
    step1 = engine.evaluate_next_step(state)
    assert step1.next_clarification.requirement_id == "budget_tier"

    # Direct free-text "$100" / "100$"
    s_100 = engine.submit_answer(state.model_copy(deep=True), "budget_tier", free_text="100$")
    assert s_100.inferred_workload["budget_usd"] == 100
    assert s_100.inferred_workload["budget_is_hard"] is True
    assert engine.evaluate_next_step(s_100).is_ready_for_simulation is True

    # Direct free-text "cheap"
    s_cheap = engine.submit_answer(state.model_copy(deep=True), "budget_tier", free_text="keep it cheap")
    assert s_cheap.inferred_workload["budget_usd"] == 150
    assert s_cheap.inferred_workload["optimization_profile"] == "COST_OPTIMIZED"

    # Direct free-text "no budget"
    s_nobudget = engine.submit_answer(state.model_copy(deep=True), "budget_tier", free_text="no budget, doesn't matter")
    assert s_nobudget.inferred_workload["budget_is_hard"] is False
    assert s_nobudget.inferred_workload["optimization_profile"] == "PERFORMANCE_OPTIMIZED"


def test_orchestrator_applies_budget_soft_override(monkeypatch):
    monkeypatch.setenv("ORBIT_FORCE_FALLBACK", "true")
    from orbit.agent.orchestrator import ORBITOrchestrator

    orchestrator = ORBITOrchestrator()
    state = orchestrator.run(
        request_text="restaurant discovery app with friend reviews",
        force_synthetic=True,
        simulation_duration_seconds=1.0,
        clarification_turn=1,
        budget_usd=5000.0,
        budget_is_hard=False,
        optimization_profile="PERFORMANCE_OPTIMIZED",
    )
    wl = state.get("workload_spec")
    assert wl is not None
    assert wl.max_monthly_budget_usd == 5000.0
    assert "max_budget" not in (wl.hard_constraints or [])
    assert wl.optimization_profile == "PERFORMANCE_OPTIMIZED"
    assert state.get("recommendation") is not None
