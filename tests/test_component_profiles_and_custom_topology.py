"""
Tests for Phase 2: Declarative ComponentProfile catalog, refactored callers,
and live custom topology simulation wired into SimulationEvidenceAgent.
"""
from fastapi.testclient import TestClient

from orbit.agent.consult_agents import ContextIntentAgent, SimulationEvidenceAgent
from orbit.agent.consultant_tools import ConsultantToolSuite
from orbit.agent.tools import ALLOWED_BENCHMARK_COMPONENTS
from orbit.api.app import app
from orbit.benchmark.synthetic_runner import SyntheticBenchmarkRunner
from orbit.catalog.component_profiles import (
    COMPONENT_PROFILE_CATALOG,
    ModelProvenance,
    estimate_component_monthly_cost,
    resolve_component_profile,
)
from orbit.core.schemas import WorkloadSpec
from orbit.registry.component_registry import ComponentRegistry
from orbit.sdk.governance import SimulationGovernanceEngine
from orbit.sdk.models import ComponentCategory, ComponentNode, ConnectionEdge, TopologyGraph


def test_component_profile_resolution_and_provenance():
    pg = resolve_component_profile("postgresql")
    assert pg is not None and pg.profile_id == "postgres_db"
    assert pg.provenance == ModelProvenance.SYNTHETIC_FIXTURE

    cdn = resolve_component_profile("cloudfront")
    assert cdn is not None and cdn.profile_id == "cdn_edge"
    assert cdn.provenance == ModelProvenance.ANALYTICAL_ESTIMATE

    assert "mongodb_cluster" in ALLOWED_BENCHMARK_COMPONENTS
    assert "kafka_broker" in ALLOWED_BENCHMARK_COMPONENTS
    assert "elasticsearch_cluster" in ALLOWED_BENCHMARK_COMPONENTS
    assert "s3_storage" in ALLOWED_BENCHMARK_COMPONENTS
    assert "api_service" not in ALLOWED_BENCHMARK_COMPONENTS


def test_synthetic_runner_and_cost_model_use_catalog():
    runner = SyntheticBenchmarkRunner(seed=42)
    exps = runner.run_benchmark_matrix("elasticsearch_cluster", "opensearch:2.13", concurrency_levels=[4], replications=1)
    assert exps[0].env_fingerprint == COMPONENT_PROFILE_CATALOG["elasticsearch_cluster"].env_fingerprint
    assert exps[0].is_synthetic_fixture is True

    cdn_cost_low = estimate_component_monthly_cost("cdn_edge", cpu_cores=1.0, memory_mb=512, offered_rps=10.0)
    cdn_cost_high = estimate_component_monthly_cost("cdn_edge", cpu_cores=1.0, memory_mb=512, offered_rps=500.0)
    assert cdn_cost_high > cdn_cost_low, "Per-request CDN cost should scale with offered RPS"


def test_governance_resolves_aliases_from_catalog(tmp_path):
    reg = ComponentRegistry(db_path=tmp_path / "reg.db")
    reg.seed_baseline_data()
    gov = SimulationGovernanceEngine(registry=reg)
    topo = TopologyGraph(
        topology_id="alias_topo",
        name="Alias Topology",
        components=[
            ComponentNode(id="api", category=ComponentCategory.INGRESS, model_name="fastapi", version="latest"),
            ComponentNode(id="kafka", category=ComponentCategory.QUEUE, model_name="kafka", version="latest"),
            ComponentNode(id="db", category=ComponentCategory.DATABASE, model_name="pg", version="latest"),
        ],
        connections=[
            ConnectionEdge(source_id="api", target_id="kafka"),
            ConnectionEdge(source_id="kafka", target_id="db"),
        ],
        ingress_node_id="api",
        read_path=["api", "db"],
        write_path=["api", "kafka", "db"],
    )
    verdict = gov.validate_topology(topo, workload=WorkloadSpec(request_rate_rps=200.0, read_ratio=0.8, write_ratio=0.2))
    assert verdict.allowed is True
    assert "api" in verdict.model_manifest
    assert "db" in verdict.model_manifest


def test_custom_topology_swap_runs_end_to_end_preserving_provenance(tmp_path):
    reg = ComponentRegistry(db_path=tmp_path / "reg.db")
    reg.seed_baseline_data()
    suite = ConsultantToolSuite(registry=reg)
    ctx = {
        "winning_name": "Architecture B — Cached Reads",
        "topology": "API → Redis → PostgreSQL",
        "workload": {"qps": 200, "read_ratio": 0.9, "p95_sla_ms": 100, "budget_usd": 300},
        "candidates": [],
    }

    plan = ContextIntentAgent.fallback_plan("What if we add a cdn in front of our API?", ctx)
    assert plan.intent == "custom_topology"
    assert plan.needs_simulation is True
    assert plan.component_name == "cdn_edge"

    evidence = SimulationEvidenceAgent().execute(plan, ctx, suite)
    assert evidence.execution_determinism == "DETERMINISTIC_VIRTUAL_TIME"
    assert len(evidence.tool_traces) == 1
    trace = evidence.tool_traces[0]
    assert trace["tool"] == "simulate_custom_topology"
    assert trace["provenance"] == ModelProvenance.ANALYTICAL_ESTIMATE.value
    assert trace["result"]["p95_latency_ms"] > 0.0
    assert evidence.updated_simulation is not None


def test_catalog_components_api_endpoint():
    client = TestClient(app)
    resp = client.get("/api/catalog/components")
    assert resp.status_code == 200
    body = resp.json()
    assert body["count"] == len(COMPONENT_PROFILE_CATALOG)
    ids = {c["profile_id"] for c in body["components"]}
    assert {"postgres_db", "redis_cache", "mongodb_cluster", "kafka_broker", "cdn_edge", "s3_storage"}.issubset(ids)
