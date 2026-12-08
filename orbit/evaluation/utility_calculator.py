"""
Evaluation Engine V2: Target-Anchored Utility Calculator.
Replaces candidate-relative min-max normalization with requirement-anchored utilities.
"""
import math
from typing import Dict, Optional
from pydantic import BaseModel

from orbit.core.schemas import SimulationResult, WorkloadSpec
from orbit.evaluation.capacity_analyzer import CapacityAnalysis
from orbit.evaluation.complexity_analyzer import ComplexityAnalysis
from orbit.evaluation.latency_analyzer import LatencyAnalysis


class UtilityScores(BaseModel):
    cost_utility: float
    latency_utility: float
    throughput_utility: float
    headroom_utility: float
    simplicity_utility: Optional[float] = None
    reliability_utility: Optional[float] = None
    excluded_dimensions: list[str] = []


class UtilityCalculator:
    """Computes normalized [0, 1] requirement-anchored utilities."""

    @staticmethod
    def _clamp(val: float, lo: float = 0.0, hi: float = 1.0) -> float:
        return max(lo, min(hi, float(val)))

    @classmethod
    def compute(
        cls,
        sim_result: SimulationResult,
        workload: WorkloadSpec,
        latency_analysis: LatencyAnalysis,
        capacity_analysis: CapacityAnalysis,
        complexity_analysis: ComplexityAnalysis,
        latency_sensitivity_k: float = 1.2,
    ) -> UtilityScores:
        # 1. Cost utility: U_cost = clamp(1 - actual_cost / budget, 0, 1)
        budget = max(1.0, float(workload.max_monthly_budget_usd))
        cost_u = cls._clamp(1.0 - (float(sim_result.estimated_monthly_cost_usd) / budget))

        # 2. Latency utility: diminishing-returns curve anchored to target SLA
        target_lat = max(0.5, float(workload.p95_latency_target_ms))
        actual_lat = max(0.0, float(latency_analysis.effective_comparison_p95_ms))
        profile = (workload.optimization_profile or "BALANCED").upper()
        k = latency_sensitivity_k * (1.75 if profile == "PERFORMANCE_OPTIMIZED" else 1.0)
        if actual_lat > target_lat:
            # Penalize SLA breach smoothly toward 0
            lat_u = cls._clamp(math.exp(-k * (actual_lat / target_lat)) * 0.25)
        else:
            lat_u = cls._clamp(math.exp(-k * (actual_lat / target_lat)))

        # 3. Throughput utility: achieved vs required + headroom
        tp_u = cls._clamp(capacity_analysis.achieved_rps / max(1.0, capacity_analysis.required_rps * 1.15))

        # 4. Operational headroom utility: penalizes high component utilization before saturation
        headroom_u = cls._clamp(capacity_analysis.headroom_ratio)

        # 5. Simplicity utility (only if ArchitectureGraph was available)
        excluded: list[str] = []
        simplicity_u = complexity_analysis.overall_simplicity if complexity_analysis.available else None
        if simplicity_u is None:
            excluded.append("simplicity")

        # 6. Reliability utility: only when simulator provides non-trivial error/recovery telemetry
        # Never fabricate synthetic reliability scores when failure injection wasn't run.
        reliability_u: Optional[float] = None
        if sim_result.total_requests > 0 and sim_result.error_rate_pct > 0.0:
            reliability_u = cls._clamp(1.0 - (sim_result.error_rate_pct / 5.0))
        else:
            excluded.append("reliability")

        return UtilityScores(
            cost_utility=round(cost_u, 4),
            latency_utility=round(lat_u, 4),
            throughput_utility=round(tp_u, 4),
            headroom_utility=round(headroom_u, 4),
            simplicity_utility=round(simplicity_u, 4) if simplicity_u is not None else None,
            reliability_utility=round(reliability_u, 4) if reliability_u is not None else None,
            excluded_dimensions=excluded,
        )
