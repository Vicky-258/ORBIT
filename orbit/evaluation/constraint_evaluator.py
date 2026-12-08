"""
Evaluation Engine V2: Constraint Evaluator (Stage 1: Feasibility).
Classifies constraints as HARD, SOFT, or PREFERENCE, records violation
magnitudes, and preserves infeasible candidates with explicit explanations.
"""
from enum import Enum
from typing import List, Optional, Tuple
from pydantic import BaseModel

from orbit.core.schemas import (
    FeasibilityCheck,
    FeasibilityStatus,
    SimulationResult,
    WorkloadSpec,
)
from orbit.evaluation.capacity_analyzer import CapacityAnalysis
from orbit.evaluation.latency_analyzer import LatencyAnalysis


class ConstraintSeverity(str, Enum):
    HARD = "HARD"
    SOFT = "SOFT"
    PREFERENCE = "PREFERENCE"


class ConstraintResult(BaseModel):
    criterion: str
    severity: ConstraintSeverity
    status: FeasibilityStatus
    target_value: float
    predicted_value: float
    violation_magnitude: float = 0.0
    explanation: str


class ConstraintEvaluator:
    """Evaluates candidates against HARD and SOFT requirements."""

    @staticmethod
    def evaluate(
        workload: WorkloadSpec,
        sim_result: SimulationResult,
        latency_analysis: Optional[LatencyAnalysis] = None,
        capacity_analysis: Optional[CapacityAnalysis] = None,
    ) -> Tuple[FeasibilityStatus, List[FeasibilityCheck], List[ConstraintResult]]:
        checks: List[FeasibilityCheck] = []
        detailed: List[ConstraintResult] = []
        hard_set = set(workload.hard_constraints or ["p95_latency", "min_throughput", "max_budget"])

        # 1. Latency check (sync completion vs async ack + optional async completion SLA)
        target_p95 = float(workload.p95_latency_target_ms)
        pred_p95 = (
            latency_analysis.async_ack_p95_ms
            if (latency_analysis and latency_analysis.is_asynchronous and latency_analysis.async_ack_p95_ms is not None)
            else float(sim_result.p95_latency_ms)
        )
        lower_b, upper_b = sim_result.latency_uncertainty_p95_ms
        lat_sev = ConstraintSeverity.HARD if "p95_latency" in hard_set else ConstraintSeverity.SOFT

        if pred_p95 > target_p95:
            p95_status = FeasibilityStatus.INFEASIBLE
            mag = round(pred_p95 - target_p95, 2)
            exp = f"p95 latency ({pred_p95:.1f}ms) exceeds hard SLA limit ({target_p95:.1f}ms) by {mag:.1f}ms."
        elif upper_b > target_p95:
            p95_status = FeasibilityStatus.UNCERTAIN
            mag = round(upper_b - target_p95, 2)
            exp = f"Predicted p95 ({pred_p95:.1f}ms) is within SLA, but upper uncertainty bound ({upper_b:.1f}ms) crosses threshold ({target_p95:.1f}ms)."
        else:
            p95_status = FeasibilityStatus.FEASIBLE
            mag = 0.0
            exp = f"p95 latency ({pred_p95:.1f}ms) satisfies target SLA ({target_p95:.1f}ms)."

        checks.append(
            FeasibilityCheck(
                criterion="p95_latency",
                target_value=target_p95,
                predicted_value=pred_p95,
                uncertainty_range=(lower_b, upper_b),
                status=p95_status,
                explanation=exp,
            )
        )
        detailed.append(
            ConstraintResult(
                criterion="p95_latency",
                severity=lat_sev,
                status=p95_status,
                target_value=target_p95,
                predicted_value=pred_p95,
                violation_magnitude=mag,
                explanation=exp,
            )
        )

        # Optional separate Async Completion SLA check
        if (
            workload.async_completion_sla_ms is not None
            and latency_analysis is not None
            and latency_analysis.is_asynchronous
            and latency_analysis.async_completion_p95_ms is not None
        ):
            comp_target = float(workload.async_completion_sla_ms)
            comp_pred = float(latency_analysis.async_completion_p95_ms)
            if comp_pred > comp_target:
                comp_status = FeasibilityStatus.INFEASIBLE
                comp_mag = round(comp_pred - comp_target, 2)
                comp_exp = f"Async completion p95 ({comp_pred:.1f}ms) exceeds completion SLA ({comp_target:.1f}ms) by {comp_mag:.1f}ms."
            else:
                comp_status = FeasibilityStatus.FEASIBLE
                comp_mag = 0.0
                comp_exp = f"Async completion p95 ({comp_pred:.1f}ms) satisfies completion SLA ({comp_target:.1f}ms)."
            checks.append(
                FeasibilityCheck(
                    criterion="async_completion_latency",
                    target_value=comp_target,
                    predicted_value=comp_pred,
                    status=comp_status,
                    explanation=comp_exp,
                )
            )
            detailed.append(
                ConstraintResult(
                    criterion="async_completion_latency",
                    severity=ConstraintSeverity.HARD,
                    status=comp_status,
                    target_value=comp_target,
                    predicted_value=comp_pred,
                    violation_magnitude=comp_mag,
                    explanation=comp_exp,
                )
            )

        # 2. Minimum Throughput Constraint
        min_tp = float(workload.min_throughput_rps)
        pred_tp = float(sim_result.throughput_achieved_rps)
        tp_sev = ConstraintSeverity.HARD if "min_throughput" in hard_set else ConstraintSeverity.SOFT
        if pred_tp < min_tp * 0.95:
            tp_status = FeasibilityStatus.INFEASIBLE
            tp_mag = round(min_tp - pred_tp, 2)
            tp_exp = f"Throughput ({pred_tp:.1f} rps) is below minimum threshold ({min_tp:.1f} rps) by {tp_mag:.1f} rps."
        elif pred_tp < min_tp:
            tp_status = FeasibilityStatus.UNCERTAIN
            tp_mag = round(min_tp - pred_tp, 2)
            tp_exp = f"Throughput ({pred_tp:.1f} rps) borderline near threshold ({min_tp:.1f} rps)."
        else:
            tp_status = FeasibilityStatus.FEASIBLE
            tp_mag = 0.0
            tp_exp = f"Achieved throughput ({pred_tp:.1f} rps) satisfies requirement ({min_tp:.1f} rps)."

        checks.append(
            FeasibilityCheck(
                criterion="min_throughput",
                target_value=min_tp,
                predicted_value=pred_tp,
                status=tp_status,
                explanation=tp_exp,
            )
        )
        detailed.append(
            ConstraintResult(
                criterion="min_throughput",
                severity=tp_sev,
                status=tp_status,
                target_value=min_tp,
                predicted_value=pred_tp,
                violation_magnitude=tp_mag,
                explanation=tp_exp,
            )
        )

        # 3. Monthly Budget Constraint
        max_budget = float(workload.max_monthly_budget_usd)
        cost = float(sim_result.estimated_monthly_cost_usd)
        cost_sev = ConstraintSeverity.HARD if "max_budget" in hard_set else ConstraintSeverity.SOFT
        if cost > max_budget:
            cost_status = FeasibilityStatus.INFEASIBLE
            cost_mag = round(cost - max_budget, 2)
            cost_exp = f"Monthly infrastructure cost (${cost:.2f}) exceeds budget cap (${max_budget:.2f}) by ${cost_mag:.2f}."
        elif cost > max_budget * 0.92:
            cost_status = FeasibilityStatus.UNCERTAIN
            cost_mag = 0.0
            cost_exp = f"Cost (${cost:.2f}) is within 8% of budget cap (${max_budget:.2f}), leaving limited headroom."
        else:
            cost_status = FeasibilityStatus.FEASIBLE
            cost_mag = 0.0
            cost_exp = f"Cost (${cost:.2f}) is within budget cap (${max_budget:.2f})."

        checks.append(
            FeasibilityCheck(
                criterion="max_budget",
                target_value=max_budget,
                predicted_value=cost,
                status=cost_status,
                explanation=cost_exp,
            )
        )
        detailed.append(
            ConstraintResult(
                criterion="max_budget",
                severity=cost_sev,
                status=cost_status,
                target_value=max_budget,
                predicted_value=cost,
                violation_magnitude=cost_mag,
                explanation=cost_exp,
            )
        )

        # 4. Soft Component Utilization Headroom Warning
        if capacity_analysis is not None and capacity_analysis.near_saturation:
            detailed.append(
                ConstraintResult(
                    criterion="component_utilization",
                    severity=ConstraintSeverity.SOFT,
                    status=FeasibilityStatus.UNCERTAIN,
                    target_value=capacity_analysis.critical_utilization_pct,
                    predicted_value=capacity_analysis.max_component_utilization_pct,
                    violation_magnitude=round(
                        max(0.0, capacity_analysis.max_component_utilization_pct - capacity_analysis.critical_utilization_pct),
                        2,
                    ),
                    explanation=(
                        f"{capacity_analysis.bottleneck_component} utilization is at "
                        f"{capacity_analysis.max_component_utilization_pct:.1f}% (near {capacity_analysis.critical_utilization_pct:.0f}% critical threshold)."
                    ),
                )
            )

        # 5. Evidence Integrity Warnings
        insufficient_warns = [w for w in sim_result.warnings if "INSUFFICIENT_EVIDENCE" in w.upper()]
        out_of_range_warns = [w for w in sim_result.warnings if "OUT_OF_RANGE" in w.upper()]
        if insufficient_warns:
            checks.append(
                FeasibilityCheck(
                    criterion="evidence_integrity",
                    target_value=1.0,
                    predicted_value=0.0,
                    status=FeasibilityStatus.UNCERTAIN,
                    explanation=f"Insufficient empirical evidence detected: {'; '.join(insufficient_warns)}.",
                )
            )
        elif out_of_range_warns:
            checks.append(
                FeasibilityCheck(
                    criterion="evidence_integrity",
                    target_value=1.0,
                    predicted_value=0.5,
                    status=FeasibilityStatus.UNCERTAIN,
                    explanation=f"Extrapolation detected: {'; '.join(out_of_range_warns)}.",
                )
            )

        # Overall status driven by HARD checks + uncertainty checks
        hard_statuses = [c.status for c in detailed if c.severity == ConstraintSeverity.HARD]
        all_check_statuses = [c.status for c in checks]
        if FeasibilityStatus.INFEASIBLE in hard_statuses:
            overall = FeasibilityStatus.INFEASIBLE
        elif FeasibilityStatus.UNCERTAIN in all_check_statuses:
            overall = FeasibilityStatus.UNCERTAIN
        else:
            overall = FeasibilityStatus.FEASIBLE

        return overall, checks, detailed
