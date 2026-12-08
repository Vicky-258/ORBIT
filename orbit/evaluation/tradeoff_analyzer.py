"""
Stage 2: Trade-off Comparison and Multi-Objective Scoring.
Delegates to Evaluation Engine V2 ArchitectureRanker (target-anchored utilities,
graph-derived complexity, saturation headroom, and Pareto frontier analysis).
"""
from typing import List, Dict, Optional, Tuple
from orbit.core.schemas import (
    ArchitectureGraph,
    WorkloadSpec,
    SimulationResult,
    CandidateEvaluation,
    FeasibilityStatus,
    FeasibilityCheck,
)
from orbit.evaluation.architecture_ranker import ArchitectureRanker


class TradeoffAnalyzer:
    """Multi-objective trade-off comparison and Pareto analysis."""

    @staticmethod
    def analyze_candidates(
        workload: WorkloadSpec,
        sim_results: List[SimulationResult],
        feasibility_map: Optional[Dict[str, Tuple[FeasibilityStatus, List[FeasibilityCheck]]]] = None,
        architectures: Optional[Dict[str, ArchitectureGraph]] = None,
    ) -> List[CandidateEvaluation]:
        return ArchitectureRanker.rank(
            workload=workload,
            sim_results=sim_results,
            architectures=architectures,
            feasibility_overrides=feasibility_map,
        )
