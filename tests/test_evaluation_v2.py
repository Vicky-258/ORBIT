"""
Comprehensive Verification Suite for ORBIT Evaluation Engine V2.
Covers all 12 validation requirements in Section 11 of the Evaluation Engine V2 proposal.
"""
import pytest

from orbit.core.schemas import (
    WorkloadSpec,
    SimulationResult,
    FeasibilityStatus,
    ArchitectureGraph,
    ComponentConfig,
    ComponentType,
)
from orbit.evaluation.architecture_ranker import ArchitectureRanker
from orbit.evaluation.complexity_analyzer import ComplexityAnalyzer
from orbit.evaluation.latency_analyzer import LatencyAnalyzer
from orbit.evaluation.recommender import ArchitectureRecommender
from orbit.generator.candidate_generator import ArchitectureGenerator
from orbit.registry.component_registry import ComponentRegistry
from orbit.simulation.simpy_engine import SimPyEngine


def _make_sim(
    arch_id: str,
    name: str,
    p95: float,
    cost: float,
    rps: float = 500.0,
    utils: dict | None = None,
    ack_p95: float | None = None,
    comp_p95: float | None = None,
) -> SimulationResult:
    return SimulationResult(
        architecture_id=arch_id,
        architecture_name=name,
        throughput_achieved_rps=rps,
        p50_latency_ms=p95 * 0.6,
        p90_latency_ms=p95 * 0.9,
        p95_latency_ms=p95,
        p99_latency_ms=p95 * 1.2,
        max_latency_ms=p95 * 1.5,
        error_rate_pct=0.0,
        total_requests=1000,
        completed_requests=1000,
        error_count=0,
        avg_queue_length=0.5,
        max_queue_length=3,
        component_utilizations=utils or {"api": 20.0, "db": 35.0},
        bottleneck_component="db",
        estimated_monthly_cost_usd=cost,
        simulation_duration_seconds=2.0,
        random_seed=42,
        latency_uncertainty_p95_ms=(p95 * 0.9, p95 * 1.05),
        ack_p95_latency_ms=ack_p95,
        completion_p95_latency_ms=comp_p95,
    )


def test_1_high_budget_does_not_stretch_cost_differences():
    wl_high = WorkloadSpec(request_rate_rps=500, p95_latency_target_ms=100, min_throughput_rps=450, max_monthly_budget_usd=2000)
    sims = [
        _make_sim("arch_a_simple", "Arch A", p95=22.0, cost=133.0),
        _make_sim("arch_b_cached", "Arch B", p95=7.5, cost=216.0),
    ]
    evals = {e.architecture_id: e for e in ArchitectureRanker.rank(wl_high, sims)}
    # Under $2000 budget, $133 and $216 are both > 0.88 cost utility (diff < 0.05)
    assert evals["arch_a_simple"].cost_score > 0.90
    assert evals["arch_b_cached"].cost_score > 0.88
    assert abs(evals["arch_a_simple"].cost_score - evals["arch_b_cached"].cost_score) < 0.06


def test_2_diminishing_returns_below_latency_sla():
    wl = WorkloadSpec(request_rate_rps=500, p95_latency_target_ms=100, min_throughput_rps=450, max_monthly_budget_usd=500)
    sims = [
        _make_sim("opt_1", "Option 1", p95=3.1, cost=200.0),
        _make_sim("opt_2", "Option 2", p95=7.5, cost=200.0),
    ]
    evals = {e.architecture_id: e for e in ArchitectureRanker.rank(wl, sims)}
    # Both comfortably satisfy 100ms SLA; difference in latency_score is modest (< 0.08)
    assert abs(evals["opt_1"].latency_score - evals["opt_2"].latency_score) < 0.08


def test_3_infeasible_candidate_never_beats_feasible():
    wl = WorkloadSpec(request_rate_rps=500, p95_latency_target_ms=100, min_throughput_rps=450, max_monthly_budget_usd=200)
    sims = [
        _make_sim("cheap_slow", "Cheap Slow", p95=120.0, cost=50.0, utils={"db": 10.0}),
        _make_sim("valid_ok", "Valid OK", p95=40.0, cost=175.0, utils={"db": 45.0}),
    ]
    rec = ArchitectureRecommender.evaluate_and_recommend(wl, sims)
    assert rec.selected_architecture_id == "valid_ok"
    eval_map = {e.architecture_id: e for e in rec.evaluations}
    assert eval_map["cheap_slow"].feasibility_status == FeasibilityStatus.INFEASIBLE
    assert eval_map["valid_ok"].overall_score > eval_map["cheap_slow"].overall_score


def test_4_high_utilization_penalized_before_saturation():
    wl = WorkloadSpec(request_rate_rps=500, p95_latency_target_ms=100, min_throughput_rps=450, max_monthly_budget_usd=500)
    sims = [
        _make_sim("hot_db", "Hot DB", p95=20.0, cost=150.0, utils={"db": 84.0}),
        _make_sim("cool_db", "Cool DB", p95=20.0, cost=150.0, utils={"db": 32.0}),
    ]
    evals = {e.architecture_id: e for e in ArchitectureRanker.rank(wl, sims)}
    assert evals["cool_db"].headroom_score > evals["hot_db"].headroom_score
    assert evals["cool_db"].overall_score > evals["hot_db"].overall_score


def test_5_throughput_influences_evaluation():
    wl = WorkloadSpec(request_rate_rps=500, p95_latency_target_ms=100, min_throughput_rps=450, max_monthly_budget_usd=500)
    sims = [
        _make_sim("tp_low", "Low TP", p95=20.0, cost=150.0, rps=455.0),
        _make_sim("tp_high", "High TP", p95=20.0, cost=150.0, rps=520.0),
    ]
    evals = {e.architecture_id: e for e in ArchitectureRanker.rank(wl, sims)}
    assert evals["tp_high"].throughput_score > evals["tp_low"].throughput_score
    assert evals["tp_high"].overall_score > evals["tp_low"].overall_score


def test_6_custom_topology_complexity_without_name_matching():
    custom_simple = ArchitectureGraph(
        id="custom_xyz_1",
        name="Custom Minimal",
        description="Minimal API to DB",
        topology_summary="API -> DB",
        components={
            "api": ComponentConfig(name="api", component_type=ComponentType.API, version="1", monthly_cost_usd=30),
            "db": ComponentConfig(name="db", component_type=ComponentType.DATABASE, version="16", monthly_cost_usd=60),
        },
        connections=[("api", "db")],
        read_path=["api", "db"],
        write_path=["api", "db"],
        required_models=["db"],
        total_monthly_cost_usd=90.0,
    )
    custom_complex = ArchitectureGraph(
        id="custom_xyz_2",
        name="Custom Distributed",
        description="Distributed API with cache, queue, and worker",
        topology_summary="API -> Cache -> Queue -> Worker -> DB",
        queue_present=True,
        components={
            "api": ComponentConfig(name="api", component_type=ComponentType.API, version="1", monthly_cost_usd=30),
            "cache": ComponentConfig(name="cache", component_type=ComponentType.CACHE, version="7", monthly_cost_usd=40),
            "queue": ComponentConfig(name="queue", component_type=ComponentType.QUEUE, version="1", monthly_cost_usd=25),
            "worker": ComponentConfig(name="worker", component_type=ComponentType.WORKER, version="1", monthly_cost_usd=35),
            "db": ComponentConfig(name="db", component_type=ComponentType.DATABASE, version="16", monthly_cost_usd=60),
        },
        connections=[("api", "cache"), ("api", "queue"), ("queue", "worker"), ("worker", "db")],
        read_path=["api", "cache", "db"],
        write_path=["api", "queue", "worker", "db"],
        required_models=["cache", "db"],
        total_monthly_cost_usd=190.0,
    )
    c_simple = ComplexityAnalyzer.analyze(custom_simple)
    c_complex = ComplexityAnalyzer.analyze(custom_complex)
    assert c_simple.available and c_complex.available
    assert c_simple.overall_simplicity > c_complex.overall_simplicity


def test_7_async_ack_vs_completion_latency_semantics():
    wl = WorkloadSpec(
        request_rate_rps=300,
        read_ratio=0.5,
        write_ratio=0.5,
        p95_latency_target_ms=100,
        async_completion_sla_ms=100,
        min_throughput_rps=280,
        max_monthly_budget_usd=400,
    )
    async_sim = _make_sim("custom_async", "Async", p95=3.1, cost=216.0, ack_p95=3.1, comp_p95=45.0, utils={"api": 10.0, "worker": 30.0, "db": 35.0})
    lat = LatencyAnalyzer.analyze(async_sim, wl)
    assert lat.is_asynchronous is True
    assert lat.async_ack_p95_ms == 3.1
    assert lat.async_completion_p95_ms == 45.0
    assert lat.effective_comparison_p95_ms > lat.async_ack_p95_ms


def test_8_missing_measurements_excluded_and_renormalized():
    wl = WorkloadSpec(request_rate_rps=500, p95_latency_target_ms=100, min_throughput_rps=450, max_monthly_budget_usd=500)
    sims = [_make_sim("no_graph", "No Graph", p95=20.0, cost=150.0)]
    evals = ArchitectureRanker.rank(wl, sims, architectures=None)
    e = evals[0]
    assert "simplicity" in e.excluded_dimensions
    assert "reliability" in e.excluded_dimensions
    assert abs(sum(e.active_weights.values()) - 1.0) < 1e-2


def test_9_optimization_profiles_change_ranking_not_feasibility():
    sims = [
        _make_sim("cheap", "Cheap", p95=35.0, cost=100.0, utils={"db": 45.0}),
        _make_sim("fast", "Fast", p95=4.0, cost=230.0, utils={"db": 25.0}),
    ]
    wl_cost = WorkloadSpec(request_rate_rps=500, p95_latency_target_ms=100, min_throughput_rps=450, max_monthly_budget_usd=300, optimization_profile="COST_OPTIMIZED")
    wl_perf = WorkloadSpec(request_rate_rps=500, p95_latency_target_ms=100, min_throughput_rps=450, max_monthly_budget_usd=300, optimization_profile="PERFORMANCE_OPTIMIZED")

    r_cost = ArchitectureRecommender.evaluate_and_recommend(wl_cost, sims)
    r_perf = ArchitectureRecommender.evaluate_and_recommend(wl_perf, sims)
    assert r_cost.selected_architecture_id == "cheap"
    assert r_perf.selected_architecture_id == "fast"
    assert all(e.feasibility_status == FeasibilityStatus.FEASIBLE for e in r_cost.evaluations)
    assert all(e.feasibility_status == FeasibilityStatus.FEASIBLE for e in r_perf.evaluations)


def test_10_11_12_determinism_raw_integrity_and_pareto():
    gen = ArchitectureGenerator()
    cands = gen.generate_candidates(include_async=True)
    wl = WorkloadSpec(request_rate_rps=400, p95_latency_target_ms=100, min_throughput_rps=360, max_monthly_budget_usd=300)
    reg = ComponentRegistry()
    reg.seed_baseline_data()
    sim_engine = SimPyEngine(registry=reg)
    sims = [sim_engine.simulate_architecture(c, wl, duration_seconds=2.0, random_seed=42) for c in cands]

    raw_snapshot = [(s.architecture_id, s.p95_latency_ms, s.estimated_monthly_cost_usd) for s in sims]
    r1 = ArchitectureRecommender.evaluate_and_recommend(wl, sims, architectures=cands)
    r2 = ArchitectureRecommender.evaluate_and_recommend(wl, sims, architectures=cands)

    assert [(s.architecture_id, s.p95_latency_ms, s.estimated_monthly_cost_usd) for s in sims] == raw_snapshot
    assert r1.selected_architecture_id == r2.selected_architecture_id
    assert [e.overall_score for e in r1.evaluations] == [e.overall_score for e in r2.evaluations]
    # Pareto frontier contains at least 1 non-dominated feasible option
    assert any(not e.is_pareto_dominated for e in r1.evaluations)
    # Async SimPy run populated ack & completion p95
    async_sim = next(s for s in sims if s.architecture_id == "arch_c_async")
    assert async_sim.ack_p95_latency_ms is not None
    assert async_sim.completion_p95_latency_ms is not None
