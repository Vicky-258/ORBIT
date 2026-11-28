"""Tests for agentic ArchitectureConsultant tool-calling, capability discovery, and universal registry gating."""
from unittest.mock import MagicMock

from orbit.agent.consultant import ArchitectureConsultant
from orbit.agent.consultant_tools import ConsultantToolSuite
from orbit.core.schemas import WorkloadSpec
from orbit.registry.component_registry import ComponentRegistry
from orbit.sdk.models import ComponentCategory, ComponentNode, ConnectionEdge, TopologyGraph
from orbit.simulation.dynamic_simpy_engine import DynamicSimPyEngine
from orbit.storage.blueprint_store import BlueprintStore


def test_tool_suite_benchmark_and_unavailable_degradation(tmp_path):
    reg = ComponentRegistry(db_path=tmp_path / "reg.db")
    reg.seed_baseline_data()
    store = BlueprintStore(db_path=tmp_path / "store.db")
    suite = ConsultantToolSuite(registry=reg, blueprint_store=store)

    # 1. Whitelisted unregistered component -> benchmarks, fits, and persists
    res_mongo = suite.check_and_benchmark_component(
        component_name="mongodb_cluster",
        version="mongodb:7.0-cluster",
        qps=300.0,
        read_ratio=0.8,
        p95_sla_ms=100.0,
    )
    assert res_mongo["status"] in ("executed", "fallback_synthetic")
    assert res_mongo["action"] == "benchmarked_and_registered"
    assert len(store.load_models()) == 1

    # 2. Unsupported technology -> graceful unavailable response with alternatives
    res_dynamo = suite.check_and_benchmark_component(
        component_name="dynamodb",
        version="aws:managed",
        qps=500.0,
    )
    assert res_dynamo["status"] == "unavailable"
    assert "dynamodb" in res_dynamo["reason"].lower()
    assert "postgres_db" in res_dynamo["available_alternatives"]


def test_dynamic_simpy_universal_registry_gate(tmp_path):
    reg = ComponentRegistry(db_path=tmp_path / "empty_reg.db")
    # Deliberately do NOT seed baseline models so CACHE and QUEUE are MISSING
    engine = DynamicSimPyEngine(reg)

    nodes = [
        ComponentNode(id="api", category=ComponentCategory.INGRESS, model_name="custom_gw", version="1.0", concurrency_limit=32),
        ComponentNode(id="cache", category=ComponentCategory.CACHE, model_name="unregistered_cache", version="1.0", concurrency_limit=64),
        ComponentNode(id="db", category=ComponentCategory.DATABASE, model_name="postgres_db", version="postgres:16-alpine", concurrency_limit=25),
    ]
    topo = TopologyGraph(
        topology_id="test_uncalibrated",
        name="Uncalibrated Test",
        components=nodes,
        connections=[
            ConnectionEdge(source_id="api", target_id="cache"),
            ConnectionEdge(source_id="cache", target_id="db"),
        ],
        ingress_node_id="api",
        read_path=["api", "cache", "db"],
        write_path=["api", "db"],
    )
    workload = WorkloadSpec(request_rate_rps=200.0, read_ratio=0.85, write_ratio=0.15, p95_latency_target_ms=100.0, max_monthly_budget_usd=250.0)
    sim = engine.simulate_topology(topo, workload, duration_seconds=1.5, random_seed=42)

    assert any("Uncalibrated CACHE" in w for w in sim.warnings)
    assert any("Uncalibrated ingress" in w for w in sim.warnings)


def test_consultant_fallback_runs_stress_and_unavailable_tools(tmp_path):
    reg = ComponentRegistry(db_path=tmp_path / "cons_reg.db")
    reg.seed_baseline_data()
    store = BlueprintStore(db_path=tmp_path / "cons_store.db")

    prov = MagicMock()
    prov.get_chat_model.return_value = None
    prov.get_cycle_model.return_value = None

    consultant = ArchitectureConsultant(provider_mgr=prov, registry=reg, blueprint_store=store)

    # 1. Stress simulation in fallback mode
    res_stress = consultant.answer_doubt(
        question="What happens if traffic spikes 3x?",
        conversation_history=[],
        decision_context={
            "winning_name": "Architecture B — Cached Reads",
            "topology": "API → Redis → PostgreSQL",
            "workload": {"qps": 400, "p95_sla_ms": 100, "read_ratio": 0.9},
            "metrics": {"p95_latency_ms": 7.5, "cost_usd_month": 176},
        },
    )
    assert res_stress["source"] == "DETERMINISTIC_EXPERT"
    assert len(res_stress["tool_traces"]) == 1
    assert res_stress["tool_traces"][0]["tool"] == "run_stress_simulation"
    assert res_stress["updated_simulation"] is not None
    assert "1200" in res_stress["reply"]

    # 2. Unsupported tech inquiry in fallback mode
    res_unavail = consultant.answer_doubt(
        question="Can we test switching to DynamoDB?",
        conversation_history=[],
        decision_context={
            "winning_name": "Architecture B — Cached Reads",
            "workload": {"qps": 400, "p95_sla_ms": 100, "read_ratio": 0.9},
        },
    )
    assert len(res_unavail["tool_traces"]) == 1
    assert res_unavail["tool_traces"][0]["status"] == "unavailable"
    assert "Environment Limitation" in res_unavail["reply"]


def test_consultant_llm_bind_tools_unknown_tool_graceful(tmp_path):
    reg = ComponentRegistry(db_path=tmp_path / "llm_reg.db")
    reg.seed_baseline_data()
    store = BlueprintStore(db_path=tmp_path / "llm_store.db")

    mock_chat = MagicMock()
    mock_bound = MagicMock()
    mock_chat.bind_tools.return_value = mock_bound

    # Round 1: LLM attempts an unknown tool; Round 2: LLM returns final text
    tool_resp = MagicMock()
    tool_resp.tool_calls = [{"id": "call_1", "name": "nonexistent_terraform_tool", "args": {}}]
    tool_resp.content = ""

    final_resp = MagicMock()
    final_resp.tool_calls = []
    final_resp.content = "Terraform is not available in this environment, so I cannot provision live infra."

    mock_bound.invoke.side_effect = [tool_resp, final_resp]

    prov = MagicMock()
    prov.get_chat_model.return_value = mock_chat

    consultant = ArchitectureConsultant(provider_mgr=prov, registry=reg, blueprint_store=store)
    res = consultant.answer_doubt(
        question="Run terraform apply for this stack",
        conversation_history=[],
        decision_context={"winning_name": "Architecture B"},
    )
    assert res["source"] == "LLM"
    assert len(res["tool_traces"]) == 1
    assert res["tool_traces"][0]["status"] == "unavailable"
    assert "Terraform is not available" in res["reply"]
