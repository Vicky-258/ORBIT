"""
Evaluation Engine V2: Architecture Ranker & Pareto Frontier Analyzer.
Combines optimization profiles, active-dimension weight renormalization,
feasibility gating, and Pareto-dominance identification.
"""
from typing import Dict, List, Optional, Tuple

from orbit.core.schemas import (
    ArchitectureGraph,
    CandidateEvaluation,
    FeasibilityCheck,
    FeasibilityStatus,
    SimulationResult,
    WorkloadSpec,
)
from orbit.evaluation.capacity_analyzer import CapacityAnalysis, CapacityAnalyzer
from orbit.evaluation.complexity_analyzer import ComplexityAnalysis, ComplexityAnalyzer
from orbit.evaluation.constraint_evaluator import ConstraintEvaluator, ConstraintResult
from orbit.evaluation.decision_explainer import DecisionExplainer
from orbit.evaluation.latency_analyzer import LatencyAnalysis, LatencyAnalyzer
from orbit.evaluation.utility_calculator import UtilityCalculator, UtilityScores


OPTIMIZATION_PROFILE_WEIGHTS: Dict[str, Dict[str, float]] = {
    "BALANCED": {
        "cost": 0.25,
        "latency": 0.30,
        "throughput": 0.10,
        "headroom": 0.20,
        "simplicity": 0.15,
        "reliability": 0.0,
    },
    "COST_OPTIMIZED": {
        "cost": 0.45,
        "latency": 0.20,
        "throughput": 0.05,
        "headroom": 0.15,
        "simplicity": 0.15,
        "reliability": 0.0,
    },
    "PERFORMANCE_OPTIMIZED": {
        "cost": 0.08,
        "latency": 0.50,
        "throughput": 0.17,
        "headroom": 0.18,
        "simplicity": 0.07,
        "reliability": 0.0,
    },
    "RELIABILITY_OPTIMIZED": {
        "cost": 0.10,
        "latency": 0.20,
        "throughput": 0.15,
        "headroom": 0.30,
        "simplicity": 0.10,
        "reliability": 0.15,
    },
}


class ArchitectureRanker:
    """Multi-objective V2 ranker with active-weight renormalization and Pareto analysis."""

    @staticmethod
    def resolve_base_weights(workload: WorkloadSpec) -> Dict[str, float]:
        profile = (workload.optimization_profile or "BALANCED").upper()
        sp = workload.soft_preferences or {}

        # If user supplied explicit custom weights or non-default soft_preferences, honor them
        is_default_sp = (
            abs(sp.get("cost", 0.35) - 0.35) < 1e-4
            and abs(sp.get("latency", 0.45) - 0.45) < 1e-4
            and abs(sp.get("simplicity", 0.20) - 0.20) < 1e-4
            and "headroom" not in sp
            and "throughput" not in sp
        )

        if profile in OPTIMIZATION_PROFILE_WEIGHTS and (is_default_sp and profile != "CUSTOM"):
            return dict(OPTIMIZATION_PROFILE_WEIGHTS[profile])

        if profile == "CUSTOM" or not is_default_sp:
            base = {
                "cost": max(0.0, float(sp.get("cost", 0.25))),
                "latency": max(0.0, float(sp.get("latency", 0.35))),
                "throughput": max(0.0, float(sp.get("throughput", 0.10))),
                "headroom": max(0.0, float(sp.get("headroom", 0.18))),
                "simplicity": max(0.0, float(sp.get("simplicity", 0.12))),
                "reliability": max(0.0, float(sp.get("reliability", 0.0))),
            }
            if sum(base.values()) > 0:
                return base

        return dict(OPTIMIZATION_PROFILE_WEIGHTS["BALANCED"])

    @staticmethod
    def _renormalize_active_weights(
        base_weights: Dict[str, float],
        utilities: UtilityScores,
    ) -> Dict[str, float]:
        available_map = {
            "cost": utilities.cost_utility,
            "latency": utilities.latency_utility,
            "throughput": utilities.throughput_utility,
            "headroom": utilities.headroom_utility,
            "simplicity": utilities.simplicity_utility,
            "reliability": utilities.reliability_utility,
        }
        active = {k: w for k, w in base_weights.items() if available_map.get(k) is not None and w > 0.0}
        total = sum(active.values())
        if total <= 0.0:
            active = {k: 1.0 for k, val in available_map.items() if val is not None}
            total = float(len(active) or 1)
        return {k: round(w / total, 4) for k, w in active.items()}

    @classmethod
    def rank(
        cls,
        workload: WorkloadSpec,
        sim_results: List[SimulationResult],
        architectures: Optional[Dict[str, ArchitectureGraph]] = None,
        feasibility_overrides: Optional[Dict[str, Tuple[FeasibilityStatus, List[FeasibilityCheck]]]] = None,
    ) -> List[CandidateEvaluation]:
        if not sim_results:
            return []

        base_weights = cls.resolve_base_weights(workload)
        arch_map = architectures or {}
        evaluations: List[CandidateEvaluation] = []
        raw_utilities_by_id: Dict[str, Dict[str, float]] = {}

        for res in sim_results:
            arch = arch_map.get(res.architecture_id)
            lat_an = LatencyAnalyzer.analyze(res, workload, arch)
            cap_an = CapacityAnalyzer.analyze(res, workload)
            comp_an = ComplexityAnalyzer.analyze(arch, res)

            if feasibility_overrides and res.architecture_id in feasibility_overrides:
                f_status, checks = feasibility_overrides[res.architecture_id]
                detailed: List[ConstraintResult] = []
            else:
                f_status, checks, detailed = ConstraintEvaluator.evaluate(
                    workload=workload,
                    sim_result=res,
                    latency_analysis=lat_an,
                    capacity_analysis=cap_an,
                )

            utilities = UtilityCalculator.compute(
                sim_result=res,
                workload=workload,
                latency_analysis=lat_an,
                capacity_analysis=cap_an,
                complexity_analysis=comp_an,
            )
            active_w = cls._renormalize_active_weights(base_weights, utilities)

            dim_values: Dict[str, Optional[float]] = {
                "cost": utilities.cost_utility,
                "latency": utilities.latency_utility,
                "throughput": utilities.throughput_utility,
                "headroom": utilities.headroom_utility,
                "simplicity": utilities.simplicity_utility,
                "reliability": utilities.reliability_utility,
            }

            overall = sum(
                active_w[k] * float(dim_values[k])
                for k in active_w
                if dim_values.get(k) is not None
            )

            # Feasibility precedes ranking: infeasible options cannot outrank feasible ones
            if f_status == FeasibilityStatus.INFEASIBLE:
                overall *= 0.10
            elif f_status == FeasibilityStatus.UNCERTAIN:
                overall *= 0.85

            v2_exp = DecisionExplainer.build_candidate_explanation(
                sim_result=res,
                feasibility_status=f_status,
                constraint_results=detailed,
                latency_analysis=lat_an,
                capacity_analysis=cap_an,
                complexity_analysis=comp_an,
                utilities=utilities,
                active_weights=active_w,
            )

            raw_utilities_by_id[res.architecture_id] = {
                k: float(v) for k, v in dim_values.items() if v is not None
            }

            evaluations.append(
                CandidateEvaluation(
                    architecture_id=res.architecture_id,
                    architecture_name=res.architecture_name,
                    feasibility_status=f_status,
                    checks=checks,
                    cost_score=round(utilities.cost_utility, 3),
                    latency_score=round(utilities.latency_utility, 3),
                    throughput_score=round(utilities.throughput_utility, 3),
                    complexity_score=round(utilities.simplicity_utility if utilities.simplicity_utility is not None else 0.0, 3),
                    overall_score=round(overall, 3),
                    is_pareto_dominated=False,
                    headroom_score=round(utilities.headroom_utility, 3),
                    reliability_score=round(utilities.reliability_utility, 3) if utilities.reliability_utility is not None else None,
                    structural_complexity_score=comp_an.structural_complexity,
                    operational_complexity_score=comp_an.operational_complexity,
                    failure_complexity_score=comp_an.failure_complexity,
                    dimension_utilities=dim_values,
                    excluded_dimensions=utilities.excluded_dimensions,
                    active_weights=active_w,
                    max_component_utilization_pct=cap_an.max_component_utilization_pct,
                    bottleneck_component=cap_an.bottleneck_component,
                    latency_semantics=lat_an.model_dump(),
                    v2_explanation=v2_exp,
                )
            )

        # Pareto-front analysis across all available dimensions (cost, latency, headroom, simplicity)
        pareto_dims = ("cost", "latency", "headroom", "simplicity")
        for i, a in enumerate(evaluations):
            a_dims = raw_utilities_by_id[a.architecture_id]
            for j, b in enumerate(evaluations):
                if i == j or b.feasibility_status == FeasibilityStatus.INFEASIBLE:
                    continue
                b_dims = raw_utilities_by_id[b.architecture_id]
                shared = [d for d in pareto_dims if d in a_dims and d in b_dims]
                if not shared:
                    continue
                if all(b_dims[d] >= a_dims[d] for d in shared) and any(b_dims[d] > a_dims[d] for d in shared):
                    a.is_pareto_dominated = True
                    a.dominated_by = b.architecture_name
                    a.v2_explanation["pareto_optimal"] = False
                    a.v2_explanation["dominated_by"] = b.architecture_name
                    break

        # Sort: Feasible first, then Uncertain, then Infeasible; within Infeasible prefer fewer hard violations
        tier_rank = {
            FeasibilityStatus.FEASIBLE: 2,
            FeasibilityStatus.UNCERTAIN: 1,
            FeasibilityStatus.INFEASIBLE: 0,
        }
        def _hard_fail_count(ev: CandidateEvaluation) -> int:
            return sum(1 for c in ev.checks if c.status == FeasibilityStatus.INFEASIBLE)

        evaluations.sort(
            key=lambda e: (tier_rank.get(e.feasibility_status, 0), -_hard_fail_count(e), e.overall_score),
            reverse=True,
        )
        return evaluations
