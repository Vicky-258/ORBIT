"""
Evaluation Engine V2: Latency Semantics Analyzer.
Explicitly separates synchronous completion latency from asynchronous
acknowledgment latency and end-to-end worker completion latency.
"""
from typing import Any, Dict, Optional
from pydantic import BaseModel

from orbit.core.schemas import ArchitectureGraph, SimulationResult, WorkloadSpec


class LatencyAnalysis(BaseModel):
    is_asynchronous: bool
    sync_completion_p95_ms: Optional[float] = None
    async_ack_p95_ms: Optional[float] = None
    async_completion_p95_ms: Optional[float] = None
    effective_comparison_p95_ms: float
    avg_queue_length: float
    max_queue_length: int
    semantics_note: str


class LatencyAnalyzer:
    """Classifies and evaluates latency semantics without conflating ack vs completion."""

    @staticmethod
    def analyze(
        sim_result: SimulationResult,
        workload: WorkloadSpec,
        architecture: Optional[ArchitectureGraph] = None,
    ) -> LatencyAnalysis:
        is_async = bool(
            (architecture is not None and architecture.queue_present)
            or sim_result.ack_p95_latency_ms is not None
            or sim_result.completion_p95_latency_ms is not None
            or "worker" in (sim_result.component_utilizations or {})
        )

        if not is_async:
            return LatencyAnalysis(
                is_asynchronous=False,
                sync_completion_p95_ms=sim_result.p95_latency_ms,
                effective_comparison_p95_ms=sim_result.p95_latency_ms,
                avg_queue_length=sim_result.avg_queue_length,
                max_queue_length=sim_result.max_queue_length,
                semantics_note="Synchronous end-to-end completion p95 latency.",
            )

        ack_p95 = sim_result.ack_p95_latency_ms if sim_result.ack_p95_latency_ms is not None else sim_result.p95_latency_ms
        comp_p95 = sim_result.completion_p95_latency_ms
        if comp_p95 is not None and workload.async_completion_sla_ms is not None:
            effective_p95 = round(
                (workload.read_ratio * ack_p95) + (workload.write_ratio * comp_p95),
                2,
            )
            note = (
                f"Async topology: API ack p95 is {ack_p95:.2f}ms, while background write completion "
                f"p95 is {comp_p95:.2f}ms (against completion SLA {workload.async_completion_sla_ms:.0f}ms)."
            )
        elif comp_p95 is not None:
            effective_p95 = ack_p95
            note = (
                f"Async topology: API ack p95 is {ack_p95:.2f}ms; background worker persistence "
                f"completes in {comp_p95:.2f}ms p95 (eventual consistency)."
            )
        else:
            effective_p95 = ack_p95
            note = (
                f"Async topology: measured p95 ({ack_p95:.2f}ms) reflects API queue acknowledgment; "
                "background persistence completion latency was not separately recorded."
            )

        return LatencyAnalysis(
            is_asynchronous=True,
            async_ack_p95_ms=ack_p95,
            async_completion_p95_ms=comp_p95,
            effective_comparison_p95_ms=effective_p95,
            avg_queue_length=sim_result.avg_queue_length,
            max_queue_length=sim_result.max_queue_length,
            semantics_note=note,
        )
