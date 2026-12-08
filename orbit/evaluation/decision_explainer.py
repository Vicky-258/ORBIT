"""
Evaluation Engine V2: Structured Decision Explainer.
Produces grounded, human-interpretable trade-off evidence for every candidate
without fabricating numbers or concealing heuristic assumptions.
"""
from typing import Any, Dict, List

from orbit.core.schemas import FeasibilityStatus, SimulationResult
from orbit.evaluation.capacity_analyzer import CapacityAnalysis
from orbit.evaluation.complexity_analyzer import ComplexityAnalysis
from orbit.evaluation.constraint_evaluator import ConstraintResult
from orbit.evaluation.latency_analyzer import LatencyAnalysis
from orbit.evaluation.utility_calculator import UtilityScores


class DecisionExplainer:
    """Builds structured trade-off evidence for UI and AI interpretation."""

    @staticmethod
    def build_candidate_explanation(
        sim_result: SimulationResult,
        feasibility_status: FeasibilityStatus,
        constraint_results: List[ConstraintResult],
        latency_analysis: LatencyAnalysis,
        capacity_analysis: CapacityAnalysis,
        complexity_analysis: ComplexityAnalysis,
        utilities: UtilityScores,
        active_weights: Dict[str, float],
    ) -> Dict[str, Any]:
        violations = [
            {
                "criterion": c.criterion,
                "severity": c.severity.value,
                "target": c.target_value,
                "actual": c.predicted_value,
                "violation_magnitude": c.violation_magnitude,
                "explanation": c.explanation,
            }
            for c in constraint_results
            if c.status != FeasibilityStatus.FEASIBLE
        ]

        advantages: List[str] = []
        risks: List[str] = []

        if utilities.cost_utility >= 0.70:
            advantages.append(f"Strong budget headroom (${sim_result.estimated_monthly_cost_usd:.0f}/mo).")
        elif utilities.cost_utility < 0.25:
            risks.append(f"Tight monthly budget margin (${sim_result.estimated_monthly_cost_usd:.0f}/mo).")

        if utilities.latency_utility >= 0.75:
            advantages.append(
                f"Substantial SLA latency margin ({latency_analysis.effective_comparison_p95_ms:.2f}ms effective p95)."
            )

        if capacity_analysis.near_saturation:
            risks.append(
                f"{capacity_analysis.bottleneck_component} is near saturation at "
                f"{capacity_analysis.max_component_utilization_pct:.1f}% utilization."
            )
        else:
            advantages.append(
                f"Healthy operational headroom (peak component {capacity_analysis.bottleneck_component} at "
                f"{capacity_analysis.max_component_utilization_pct:.1f}%)."
            )

        if latency_analysis.is_asynchronous:
            risks.append(
                "Asynchronous queue introduces eventual consistency; ack latency differs from completion latency."
            )

        if complexity_analysis.available and complexity_analysis.has_cache:
            risks.append("Requires cache invalidation strategy and Redis memory management.")

        return {
            "feasibility_status": feasibility_status.value,
            "pareto_optimal": True,
            "dominated_by": None,
            "violations": violations,
            "bottleneck": {
                "component": capacity_analysis.bottleneck_component,
                "utilization_pct": capacity_analysis.max_component_utilization_pct,
                "projected_max_rps": capacity_analysis.projected_max_sustainable_rps,
                "near_saturation": capacity_analysis.near_saturation,
            },
            "latency_semantics": latency_analysis.model_dump(),
            "complexity": complexity_analysis.model_dump(),
            "dimension_utilities": utilities.model_dump(),
            "active_weights": active_weights,
            "advantages": advantages,
            "risks": risks,
        }
