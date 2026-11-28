"""Tests for configurable LLM Usage Band layer (cooldowns, caching, explicit-parse gating, and API)."""
from unittest.mock import MagicMock
from fastapi.testclient import TestClient

from orbit.agent.architecture_agent import ArchitectureAgent
from orbit.agent.consultant import ArchitectureConsultant
from orbit.agent.provider import ExecutionMode, LLMProviderManager
from orbit.agent.usage_band import UsageBand, UsageBandManager
from orbit.api import routes
from orbit.api.app import app
from orbit.registry.component_registry import ComponentRegistry
from orbit.storage.blueprint_store import BlueprintStore


def test_usage_band_cooldown_circuit_breaker(tmp_path):
    store = BlueprintStore(db_path=tmp_path / "band.db")
    band = UsageBandManager(band=UsageBand.FREE_GUARD, blueprint_store=store)

    prov = LLMProviderManager(usage_band=band)
    mock_primary = MagicMock()
    mock_cycle = MagicMock()
    prov._cached_model = mock_primary
    prov._cf_model = mock_cycle
    prov._mode = ExecutionMode.LLM

    assert prov.get_chat_model() is mock_primary
    # Trip 429 cooldown on primary
    prov.report_provider_error("primary", RuntimeError("429 Too Many Requests: TPM limit reached"))
    assert prov.get_chat_model() is None
    assert prov.get_cycle_model() is mock_cycle
    assert band.get_status()["stats"]["cooldown_skips"] >= 1


def test_usage_band_skips_llm_on_explicit_prompt(tmp_path):
    store = BlueprintStore(db_path=tmp_path / "parse.db")
    band = UsageBandManager(band=UsageBand.FREE_GUARD, blueprint_store=store)

    prov = LLMProviderManager(usage_band=band)
    mock_primary = MagicMock()
    prov._cached_model = mock_primary
    prov._light_model = mock_primary
    prov._mode = ExecutionMode.LLM

    agent = ArchitectureAgent(provider_mgr=prov)
    spec, _, _, mode, _ = agent.parse_request(
        "Design an API handling 500 RPS with 90% reads, p95 under 100ms, budget $250/mo"
    )
    assert spec is not None
    assert spec.request_rate_rps == 500.0
    assert mode == ExecutionMode.FALLBACK
    assert mock_primary.with_structured_output.call_count == 0
    assert band.get_status()["stats"]["explicit_parse_skips"] == 1


def test_usage_band_consultant_sqlite_response_cache(tmp_path):
    reg = ComponentRegistry(db_path=tmp_path / "reg.db")
    reg.seed_baseline_data()
    store = BlueprintStore(db_path=tmp_path / "cache.db")
    band = UsageBandManager(band=UsageBand.FREE_GUARD, blueprint_store=store)
    assert band.config.enable_response_cache is False
    band._config = band.config.model_copy(update={"enable_response_cache": True, "cache_ttl_seconds": 3600})

    prov = LLMProviderManager(usage_band=band)
    mock_chat = MagicMock()
    mock_bound = MagicMock()
    mock_chat.bind.return_value = mock_chat
    mock_chat.bind_tools.return_value = mock_bound

    resp = MagicMock()
    resp.tool_calls = []
    resp.content = "Redis shields PostgreSQL by serving 85% of reads from RAM."
    mock_bound.invoke.return_value = resp

    prov._cached_model = mock_chat
    prov._light_model = mock_chat
    prov._mode = ExecutionMode.LLM

    consultant = ArchitectureConsultant(provider_mgr=prov, registry=reg, blueprint_store=store)
    ctx = {"winning_name": "Architecture B — Cached Reads", "workload": {"qps": 500, "read_ratio": 0.9}}

    # First call invokes LLM and caches in SQLite
    res1 = consultant.answer_doubt("How does Redis help here?", [], ctx)
    assert res1["source"] == "LLM"
    assert mock_bound.invoke.call_count == 1

    # Second identical call hits SQLite cache (0 LLM calls)
    res2 = consultant.answer_doubt("How does Redis help here?", [], ctx)
    assert res2["reply"] == res1["reply"]
    assert mock_bound.invoke.call_count == 1
    assert band.get_status()["stats"]["cache_hits"] == 1


def test_usage_band_api_endpoints(tmp_path, monkeypatch):
    temp_store = BlueprintStore(db_path=tmp_path / "api_band.db")
    temp_band = UsageBandManager(band=UsageBand.FREE_GUARD, blueprint_store=temp_store)
    monkeypatch.setattr(routes, "usage_band_mgr", temp_band)

    client = TestClient(app)
    res_get = client.get("/api/llm/usage-band")
    assert res_get.status_code == 200
    assert res_get.json()["band"] == "free_guard"

    res_put = client.put("/api/llm/usage-band", json={"band": "unlimited"})
    assert res_put.status_code == 200
    assert res_put.json()["band"] == "unlimited"
    assert res_put.json()["config"]["enable_response_cache"] is False


def test_nuance_gate_escalates_to_llm(tmp_path):
    store = BlueprintStore(db_path=tmp_path / "nuance.db")
    band = UsageBandManager(band=UsageBand.FREE_GUARD, blueprint_store=store)

    prov = LLMProviderManager(usage_band=band)
    mock_primary = MagicMock()
    mock_structured = MagicMock()
    mock_primary.with_structured_output.return_value = mock_structured
    mock_structured.invoke.return_value = MagicMock(
        app_type="healthcare",
        request_rate_rps=500.0,
        peak_load_factor=2.0,
        read_ratio=0.8,
        write_ratio=0.2,
        p95_latency_target_ms=100.0,
        min_throughput_rps=450.0,
        cache_assumed_hit_rate=0.85,
        dataset_records=1_000_000,
        soft_preferences={"cost": 0.35, "latency": 0.45, "simplicity": 0.20},
        max_monthly_budget_usd=300.0,
        clarification_call=None,
        clarification_questions=[],
        agent_assumptions=["HIPAA audit logging required"],
        user_facts_items=[],
        user_facts={"request_rate_rps": 500.0, "p95_latency_target_ms": 100.0},
    )
    prov._cached_model = mock_primary
    prov._light_model = mock_primary
    prov._mode = ExecutionMode.LLM

    agent = ArchitectureAgent(provider_mgr=prov)
    _, _, _, mode, _ = agent.parse_request(
        "Design an API handling 500 RPS, p95 under 100ms, with strict HIPAA compliance"
    )
    assert mode == ExecutionMode.LLM
    assert mock_primary.with_structured_output.call_count == 1
    assert band.get_status()["stats"]["nuance_escalations"] == 1


def test_elastic_burst_and_soft_quota_deescalation(tmp_path):
    store = BlueprintStore(db_path=tmp_path / "elastic.db")
    band = UsageBandManager(band=UsageBand.FREE_GUARD, blueprint_store=store)

    # Under 70% daily budget: complex question bursts to 2048 tokens
    b1 = band.resolve_dynamic_budget(question="Compare Redis vs PostgreSQL trade-offs", has_pin=True)
    assert b1["tier_mode"] == "burst"
    assert b1["max_tokens"] == 2048
    assert b1["max_tool_rounds"] >= 4

    # Simulate 75% daily usage -> conservative reserve
    band.record_llm_call(300)
    b2 = band.resolve_dynamic_budget(question="Compare Redis vs PostgreSQL trade-offs", has_pin=True)
    assert b2["tier_mode"] == "conservative_reserve"
    assert b2["max_tokens"] == 900

    # Simulate 95% daily usage -> survival reserve (light-only)
    band.record_llm_call(85)
    b3 = band.resolve_dynamic_budget(question="Why Redis?")
    assert b3["tier_mode"] == "survival_reserve"
    assert b3["use_light_only"] is True


def test_fuzzy_cache_and_shared_sqlite_cooldowns(tmp_path):
    store = BlueprintStore(db_path=tmp_path / "shared.db")
    band1 = UsageBandManager(band=UsageBand.FREE_GUARD, blueprint_store=store)
    band1._config = band1.config.model_copy(update={"enable_response_cache": True, "cache_ttl_seconds": 3600})
    band2 = UsageBandManager(band=UsageBand.FREE_GUARD, blueprint_store=store)

    # Cooldown tripped on worker 1 is visible on worker 2 via SQLite
    band1.trip_cooldown("primary", "429 Too Many Requests")
    assert band2.is_in_cooldown("primary") is True

    # Fuzzy cache hit on paraphrased question
    reg = ComponentRegistry(db_path=tmp_path / "freg.db")
    reg.seed_baseline_data()
    prov = LLMProviderManager(usage_band=band1)
    band1.clear_cooldowns()

    mock_chat = MagicMock()
    mock_bound = MagicMock()
    mock_chat.bind.return_value = mock_chat
    mock_chat.bind_tools.return_value = mock_bound
    resp = MagicMock()
    resp.tool_calls = []
    resp.content = "Redis serves hot reads in under 1ms."
    mock_bound.invoke.return_value = resp

    prov._cached_model = mock_chat
    prov._light_model = mock_chat
    prov._mode = ExecutionMode.LLM

    consultant = ArchitectureConsultant(provider_mgr=prov, registry=reg, blueprint_store=store)
    ctx = {"winning_name": "Architecture B — Cached Reads", "workload": {"qps": 500, "read_ratio": 0.9}}

    r1 = consultant.answer_doubt("How does Redis keep latency fast?", [], ctx)
    assert mock_bound.invoke.call_count == 1

    r2 = consultant.answer_doubt("Please explain how Redis keeps latency fast", [], ctx)
    assert r2["reply"] == r1["reply"]
    assert mock_bound.invoke.call_count == 1
    assert band1.get_status()["stats"]["fuzzy_cache_hits"] == 1
