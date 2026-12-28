"""
Evaluation Engine V2: Topology-Derived Complexity Analyzer.
Derives structural, operational, and failure complexity directly from
ArchitectureGraph nodes/edges/types — never from hardcoded architecture names.
"""
from typing import Dict, Optional
from pydantic import BaseModel

from orbit.core.schemas import ArchitectureGraph, ComponentType, SimulationResult


COMPONENT_COMPLEXITY_WEIGHTS: Dict[ComponentType, float] = {
    ComponentType.API: 0.15,
    ComponentType.DATABASE: 0.25,
    ComponentType.CACHE: 0.30,
    ComponentType.QUEUE: 0.40,
    ComponentType.WORKER: 0.35,
    ComponentType.STORAGE: 0.20,
    ComponentType.EDGE: 0.25,
    ComponentType.SEARCH: 0.35,
}


class ComplexityAnalysis(BaseModel):
    available: bool = True
    structural_complexity: Optional[float] = None
    operational_complexity: Optional[float] = None
    failure_complexity: Optional[float] = None
    overall_simplicity: Optional[float] = None
    component_count: int = 0
    distinct_types: int = 0
    has_cache: bool = False
    has_async_queue: bool = False
    note: str = ""


class ComplexityAnalyzer:
    """Computes graph-derived simplicity utilities (1.0 = simplest, 0.0 = most complex)."""

    @staticmethod
    def analyze(
        architecture: Optional[ArchitectureGraph],
        sim_result: Optional[SimulationResult] = None,
    ) -> ComplexityAnalysis:
        if architecture is None:
            return ComplexityAnalysis(
                available=False,
                note="ArchitectureGraph topology unavailable; complexity excluded rather than fabricated.",
            )

        comps = architecture.components or {}
        if not comps:
            return ComplexityAnalysis(
                available=False,
                note="Empty component graph; complexity unavailable.",
            )

        types = {c.component_type for c in comps.values()}
        has_cache = bool(getattr(architecture, "cache_present", False) or ComponentType.CACHE in types)
        has_async = bool(
            getattr(architecture, "queue_present", False)
            or ComponentType.QUEUE in types
            or ComponentType.WORKER in types
        )
        edge_count = len(getattr(architecture, "connections", []) or [])

        # A. Structural Complexity (weighted component footprint + edges)
        raw_struct = sum(COMPONENT_COMPLEXITY_WEIGHTS.get(c.component_type, 0.25) for c in comps.values())
        raw_struct += 0.08 * max(0, edge_count - 1)
        # Baseline API + DB = 0.40 -> simplicity ~ 0.90; API + Cache + DB = 0.78 -> ~0.70; Async = 1.31 -> ~0.48
        structural_simplicity = round(max(0.05, min(1.0, 1.0 / (1.0 + max(0.0, raw_struct - 0.35) * 1.15))), 3)

        # B. Operational Complexity (cache invalidation, queue/worker management, stateful ops)
        op_burden = 0.10 * len(comps)
        if has_cache:
            op_burden += 0.22  # cache invalidation + TTL tuning + memory sizing
        if has_async:
            op_burden += 0.35  # broker ops, DLQ, consumer lag monitoring, worker scaling
        operational_simplicity = round(max(0.05, min(1.0, 1.0 - min(0.95, op_burden))), 3)

        # C. Failure Complexity (failure boundaries, dependency chain length, async recovery paths)
        fail_burden = 0.12 * len(types) + 0.06 * max(0, edge_count - 1)
        if has_async:
            fail_burden += 0.25  # eventual consistency, partial write retries, poison messages
        if has_cache:
            fail_burden += 0.10  # cache stampede / cold-start risk
        failure_simplicity = round(max(0.05, min(1.0, 1.0 - min(0.95, fail_burden))), 3)

        overall_simplicity = round(
            0.40 * structural_simplicity + 0.35 * operational_simplicity + 0.25 * failure_simplicity,
            3,
        )

        return ComplexityAnalysis(
            available=True,
            structural_complexity=structural_simplicity,
            operational_complexity=operational_simplicity,
            failure_complexity=failure_simplicity,
            overall_simplicity=overall_simplicity,
            component_count=len(comps),
            distinct_types=len(types),
            has_cache=has_cache,
            has_async_queue=has_async,
            note=(
                f"Graph-derived from {len(comps)} components ({len(types)} types, {edge_count} edges; "
                f"cache={has_cache}, async={has_async})."
            ),
        )
