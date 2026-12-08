"""
Evaluation Engine V2: Capacity & Operational Headroom Analyzer.
Evaluates throughput margin, peak component utilization, bottleneck risk,
and remaining capacity headroom before saturation.
"""
from typing import Dict, Optional
from pydantic import BaseModel

from orbit.core.schemas import SimulationResult, WorkloadSpec


class CapacityAnalysis(BaseModel):
    required_rps: float
    achieved_rps: float
    throughput_ratio: float
    max_component_utilization_pct: float
    bottleneck_component: str
    critical_utilization_pct: float
    headroom_ratio: float
    projected_max_sustainable_rps: float
    near_saturation: bool


class CapacityAnalyzer:
    """Analyzes component saturation and sustainable capacity headroom."""

    DEFAULT_CRITICAL_UTILIZATION_PCT = 85.0

    @classmethod
    def analyze(
        cls,
        sim_result: SimulationResult,
        workload: WorkloadSpec,
        critical_utilization_pct: float = DEFAULT_CRITICAL_UTILIZATION_PCT,
    ) -> CapacityAnalysis:
        utils: Dict[str, float] = sim_result.component_utilizations or {}
        if utils:
            bottleneck_comp, max_util = max(utils.items(), key=lambda kv: float(kv[1]))
            max_util = float(max_util)
        else:
            bottleneck_comp = sim_result.bottleneck_component or "unknown"
            max_util = 0.0

        required_rps = max(1.0, float(workload.min_throughput_rps))
        achieved_rps = float(sim_result.throughput_achieved_rps)
        tp_ratio = min(1.5, achieved_rps / required_rps)

        headroom = max(0.0, min(1.0, 1.0 - (max_util / max(1.0, critical_utilization_pct))))
        if max_util > 1.0:
            projected_max = round(achieved_rps * (critical_utilization_pct / max_util), 1)
        else:
            projected_max = round(achieved_rps * 2.0, 1)

        return CapacityAnalysis(
            required_rps=required_rps,
            achieved_rps=achieved_rps,
            throughput_ratio=round(tp_ratio, 4),
            max_component_utilization_pct=round(max_util, 2),
            bottleneck_component=bottleneck_comp,
            critical_utilization_pct=critical_utilization_pct,
            headroom_ratio=round(headroom, 4),
            projected_max_sustainable_rps=projected_max,
            near_saturation=max_util >= (critical_utilization_pct * 0.88),
        )
