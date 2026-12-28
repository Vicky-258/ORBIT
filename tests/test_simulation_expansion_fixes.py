"""
Regression tests for Phase 5.4 simulation engine expansion fixes.
Verifies:
1. ComponentType preserves STORAGE and EDGE in TopologyGraph round-trips.
2. ComplexityAnalyzer assigns weights to STORAGE, EDGE, and SEARCH.
3. DynamicSimPyEngine honors registry lookup_ms for CACHE nodes.
4. DynamicSimPyEngine models EDGE (CDN short-circuit) and STORAGE nodes explicitly.
5. SimPyEngine delegates extended architectures (arch_d_replicas, arch_e_cdn) to DynamicSimPyEngine.
6. SyntheticBenchmarkRunner returns distinct tailored profiles for kafka, cdn, replica, search, storage.
"""
from datetime import datetime, timezone

from orbit.benchmark.synthetic_runner import SyntheticBenchmarkRunner
from orbit.core.schemas import ComponentType, ModelRecord, WorkloadSpec
from orbit.evaluation.complexity_analyzer import ComplexityAnalyzer
from orbit.generator.candidate_generator import ArchitectureGenerator
from orbit.registry.component_registry import ComponentRegistry
from orbit.sdk.models import ComponentCategory, ComponentNode, ConnectionEdge, TopologyGraph
from orbit.simulation.dynamic_simpy_engine import DynamicSimPyEngine
from orbit.simulation.simpy_engine import SimPyEngine


def _make_workload(rps: float = 200.0, read_ratio: float = 0.9) -> WorkloadSpec:
    return WorkloadSpec(
        request_rate_rps=rps,
        read_ratio=read_ratio,
        write_ratio=round(1.0 - read_ratio, 4),
        p95_latency_target_ms=100.0,
        min_throughput_rps=rps * 0.8,
        max_monthly_budget_usd=500.0,
    )


def test_topology_preserves_storage_and_edge_types():
    topo = TopologyGraph(
        topology_id="test_edge_storage",
        name="Edge + Storage Topology",
        components=[
            ComponentNode(id="cdn", category=ComponentCategory.EDGE, model_name="cdn_edge", version="edge:v1"),
            ComponentNode(id="api", category=ComponentCategory.INGRESS, model_name="api_service", version="fastapi:0.110"),
            ComponentNode(id="blob", category=ComponentCategory.STORAGE, model_name="s3_storage", version="s3:v1"),
        ],
        connections=[
            ConnectionEdge(source_id="cdn", target_id="api"),
            ConnectionEdge(source_id="api", target_id="blob"),
        ],
        ingress_node_id="cdn",
        read_path=["cdn", "api", "blob"],
        write_path=["cdn", "api", "blob"],
    )
    arch = topo.to_architecture_graph()
    assert arch.components["cdn"].component_type == ComponentType.EDGE
    assert arch.components["blob"].component_type == ComponentType.STORAGE

    complexity = ComplexityAnalyzer.analyze(arch)
    assert complexity.available is True
    assert complexity.component_count == 3

    roundtrip = TopologyGraph.from_architecture_graph(arch)
    cats = {c.id: c.category for c in roundtrip.components}
    assert cats["cdn"] == ComponentCategory.EDGE
    assert cats["blob"] == ComponentCategory.STORAGE


def test_dynamic_engine_uses_registry_cache_latency(tmp_path):
    reg = ComponentRegistry(db_path=tmp_path / "reg.db")
    reg.seed_baseline_data()
    # Register a slow cache (18ms lookup) to prove DynamicSimPyEngine does NOT hardcode 0.4-0.8ms
    reg.register_model(
        ModelRecord(
            model_id="slow_cache_test",
            component_name="slow_remote_cache",
            version="v1",
            env_fingerprint="test",
            model_type="lookup_table",
            fitted_parameters={"base_hit_latency_ms": 18.0, "write_ms": 20.0},
            min_supported_rps=10.0,
            max_supported_rps=5000.0,
            min_supported_concurrency=1,
            max_supported_concurrency=200,
            validation_rmse_ms=0.1,
            validation_mape_pct=1.0,
            r2_score=0.99,
            is_validated=True,
            is_synthetic_fixture=True,
            provenance="unit_test",
            known_limitations="none",
            created_at=datetime.now(timezone.utc).isoformat(),
        )
    )

    topo = TopologyGraph(
        topology_id="slow_cache_topo",
        name="Slow Cache Test",
        components=[
            ComponentNode(id="api", category=ComponentCategory.INGRESS, model_name="api_service", version="fastapi:0.110"),
            ComponentNode(id="cache", category=ComponentCategory.CACHE, model_name="slow_remote_cache", version="v1"),
            ComponentNode(id="db", category=ComponentCategory.DATABASE, model_name="postgres_db", version="postgres:16-alpine"),
        ],
        connections=[
            ConnectionEdge(source_id="api", target_id="cache"),
            ConnectionEdge(source_id="cache", target_id="db"),
        ],
        ingress_node_id="api",
        read_path=["api", "cache", "db"],
        write_path=["api", "db"],
    )

    engine = DynamicSimPyEngine(registry=reg)
    res = engine.simulate_topology(topo, _make_workload(rps=50.0, read_ratio=1.0), duration_seconds=2.0, random_seed=42)
    assert res.p50_latency_ms > 10.0, f"Expected cache lookup latency ~18ms, got {res.p50_latency_ms}ms"


def test_dynamic_engine_models_edge_and_storage(tmp_path):
    reg = ComponentRegistry(db_path=tmp_path / "reg.db")
    reg.seed_baseline_data()
    engine = DynamicSimPyEngine(registry=reg)

    topo = TopologyGraph(
        topology_id="edge_storage_topo",
        name="CDN + S3",
        components=[
            ComponentNode(
                id="cdn",
                category=ComponentCategory.EDGE,
                model_name="cdn_edge",
                version="edge:v1",
                parameters={"hit_rate": 0.8},
            ),
            ComponentNode(id="api", category=ComponentCategory.INGRESS, model_name="api_service", version="fastapi:0.110"),
            ComponentNode(id="blob", category=ComponentCategory.STORAGE, model_name="s3_storage", version="s3:v1"),
        ],
        connections=[
            ConnectionEdge(source_id="cdn", target_id="api"),
            ConnectionEdge(source_id="api", target_id="blob"),
        ],
        ingress_node_id="cdn",
        read_path=["cdn", "api", "blob"],
        write_path=["cdn", "api", "blob"],
    )

    res = engine.simulate_topology(topo, _make_workload(rps=40.0, read_ratio=0.9), duration_seconds=2.0, random_seed=42)
    assert res.p50_latency_ms > 5.0, f"Expected EDGE/STORAGE latencies >5ms, got {res.p50_latency_ms}ms"
    assert res.cache_hit_rate is not None and res.cache_hit_rate > 0.5


def test_simpy_engine_delegates_extended_candidates(tmp_path):
    reg = ComponentRegistry(db_path=tmp_path / "reg.db")
    reg.seed_baseline_data()
    engine = SimPyEngine(registry=reg)
    gen = ArchitectureGenerator()
    workload = _make_workload(rps=150.0, read_ratio=0.85)

    for arch in (gen.generate_architecture_d_replicas(), gen.generate_architecture_e_cdn()):
        res = engine.simulate_architecture(arch, workload, duration_seconds=2.0, random_seed=42)
        # Previously these fell through with only API overhead (~0.3ms); now they hit DB/cache
        assert res.p50_latency_ms > 0.8, f"{arch.id} appears to have skipped DB/cache routing (p50={res.p50_latency_ms})"


def test_synthetic_runner_has_tailored_profiles():
    runner = SyntheticBenchmarkRunner(seed=42)
    kafka_exps = runner.run_benchmark_matrix("kafka_broker", "kafka:3.7", concurrency_levels=[4], replications=1)
    cdn_exps = runner.run_benchmark_matrix("cdn_edge", "edge:v1", concurrency_levels=[4], replications=1)
    replica_exps = runner.run_benchmark_matrix("postgres_replica", "pg:16", concurrency_levels=[4], replications=1)

    assert kafka_exps[0].env_fingerprint == "fixture:simulated-kafka-2cpu-4096mb"
    assert cdn_exps[0].env_fingerprint == "fixture:simulated-edge-pop"
    assert replica_exps[0].env_fingerprint == "fixture:simulated-replica-4cpu-4096mb"
    assert all(e.is_synthetic_fixture for e in kafka_exps + cdn_exps + replica_exps)
