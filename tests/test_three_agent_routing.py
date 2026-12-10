"""Tests for 3-Agent Consultant Pipeline, Multi-Model Routing, and Unconstrained Budget/Fastest Preference."""
from orbit.agent.usage_band import UsageBandManager, UsageBand
from orbit.agent.provider import LLMProviderManager
from orbit.agent.consult_agents import ContextIntentAgent
from orbit.agent.consultant import ArchitectureConsultant
from orbit.agent.architecture_agent import ArchitectureAgent
from orbit.core.config import LLMConfig


def test_usage_band_sliding_window_and_per_model_cooldown():
    ub = UsageBandManager(band=UsageBand.FREE_GUARD)
    assert ub.has_capacity("gemini:gemini-4-hydrogen", rpm_soft_cap=4, tpm_soft_cap=200_000, est_tokens=500)

    # Cooldown on one Gemini model must NOT block other Gemini models
    ub.trip_cooldown("gemini:gemini-4-hydrogen", "429 rate limit exceeded")
    assert ub.is_in_cooldown("gemini:gemini-4-hydrogen") is True
    assert ub.is_in_cooldown("gemini:gemini-3.1-flash-lite") is False

    # Sliding-window TPM pacer blocks Groq before blowing 12k TPM
    ub.record_model_usage("groq:llama-3.3-70b-versatile", 8200)
    assert ub.has_capacity("groq:llama-3.3-70b-versatile", rpm_soft_cap=24, tpm_soft_cap=9000, est_tokens=1200) is False
    assert ub.has_capacity("groq:llama-3.3-70b-versatile", rpm_soft_cap=24, tpm_soft_cap=9000, est_tokens=500) is True


def test_provider_role_chains_and_truncation_detection(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaFakeTestKey1234567890")
    monkeypatch.setenv("GROQ_API_KEY", "gsk_FakeTestKey1234567890")
    mgr = LLMProviderManager(config=LLMConfig(force_fallback=False))

    ctx_chain = [k for k, _, _ in mgr.get_model_chain(role="context")]
    resp_chain = [k for k, _, _ in mgr.get_model_chain(role="responder")]
    assert ctx_chain[0] == "gemini:gemini-3.5-flash-lite"
    assert resp_chain[0] == "gemini:gemini-3-flash-preview"

    # Cooldown on gemini-3-flash-preview seamlessly rotates responder to gemini-4-hydrogen
    mgr.report_provider_error("gemini:gemini-3-flash-preview", "429 quota exceeded")
    resp_chain_after = [k for k, _, _ in mgr.get_model_chain(role="responder")]
    assert resp_chain_after[0] == "gemini:gemini-4-hydrogen"

    assert LLMProviderManager._looks_truncated("This is cut off mid sentence because", "length") is True
    assert LLMProviderManager._looks_truncated("Complete answer with punctuation.", "stop") is False


def test_three_agent_pipeline_deterministic_and_switch_intent():
    mgr = LLMProviderManager(config=LLMConfig(force_fallback=True))
    consultant = ArchitectureConsultant(provider_mgr=mgr)
    decision_ctx = {
        "winning_name": "Architecture B — Cached Reads",
        "topology": "Sync API -> Redis Cache -> PostgreSQL",
        "workload": {"qps": 500, "read_ratio": 0.9, "p95_sla_ms": 100, "budget_usd": 5000},
        "metrics": {"p95_latency_ms": 7.25, "cost_usd_month": 176},
        "candidates": [
            {"id": "arch_a_simple", "name": "Architecture A", "topology": "Sync API -> PostgreSQL", "metrics": {"p95_latency_ms": 48.0, "cost_usd_month": 90}},
            {"id": "arch_b_cached", "name": "Architecture B", "topology": "Sync API -> Redis -> PostgreSQL", "metrics": {"p95_latency_ms": 7.25, "cost_usd_month": 176}},
            {"id": "arch_c_async", "name": "Architecture C", "topology": "API -> Redis + Kafka + Worker -> PostgreSQL", "metrics": {"p95_latency_ms": 3.3, "cost_usd_month": 320}},
        ],
    }

    # 1. Fastest preference switches to arch_c_async
    res_fast = consultant.answer_doubt("I want the fastest among them", [], decision_ctx)
    assert res_fast["recommended_architecture_id"] == "arch_c_async"
    assert res_fast["execution_determinism"] == "STATIC_DECISION_CONTEXT"

    # 2. Stress test triggers SimPy Determinism
    res_stress = consultant.answer_doubt("Simulate a 3x traffic spike", [], decision_ctx)
    assert len(res_stress["tool_traces"]) == 1
    assert res_stress["tool_traces"][0]["tool"] == "run_stress_simulation"
    assert res_stress["execution_determinism"] == "DETERMINISTIC_VIRTUAL_TIME"
    assert res_stress["updated_simulation"] is not None


def test_unconstrained_budget_and_fastest_extraction():
    mgr = LLMProviderManager(config=LLMConfig(force_fallback=True))
    agent = ArchitectureAgent(provider_mgr=mgr)
    res = agent.fallback_parse("500 RPS, p95 under 100ms, budget isn't a problem, give me the fastest option")
    assert res.max_monthly_budget_usd == 5000.0
    assert res.soft_preferences["latency"] == 0.85
    assert res.soft_preferences["cost"] == 0.05


def test_compact_candidates_normalizes_frontend_keys():
    frontend_cands = [
        {"name": "Architecture A — Simple", "p95": 22.2, "cost": 133},
        {"name": "Architecture B — Cached Reads", "p95": 7.6, "cost": 176},
        {"name": "Architecture C — Async Processing", "p95": 3.31, "cost": 216},
    ]
    compacted = ContextIntentAgent._compact_candidates(frontend_cands)
    assert compacted[1]["id"] == "arch_b_cached"
    assert compacted[1]["p95_ms"] == 7.6
    assert compacted[1]["cost_usd"] == 176
    assert compacted[2]["id"] == "arch_c_async"
    assert compacted[2]["p95_ms"] == 3.31
