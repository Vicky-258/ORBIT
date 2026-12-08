"""
Stage 1: Feasibility Filtering.
Evaluates candidate architectures against hard constraints (p95 latency, throughput, budget)
and flags uncertainty boundary overlaps. Delegates to Evaluation Engine V2 ConstraintEvaluator.
"""
from typing import List, Tuple
from orbit.core.schemas import (
    WorkloadSpec,
    SimulationResult,
    FeasibilityStatus,
    FeasibilityCheck,
)
from orbit.evaluation.constraint_evaluator import ConstraintEvaluator


class FeasibilityFilter:
    """Filters architectures by mandatory SLA and cost constraints."""

    @staticmethod
    def evaluate_candidate(
        workload: WorkloadSpec,
        sim_result: SimulationResult,
    ) -> Tuple[FeasibilityStatus, List[FeasibilityCheck]]:
        status, checks, _ = ConstraintEvaluator.evaluate(
            workload=workload,
            sim_result=sim_result,
        )
        return status, checks
