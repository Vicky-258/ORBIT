"""
FastAPI Routes for ORBIT.
Provides clean REST API endpoints for every stage of the architecture design & simulation pipeline.
"""
from typing import Dict, List, Any, Optional
from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel

from orbit.api.auth import (
    UserRateLimiter,
    extract_bearer_token,
    get_optional_user,
    is_auth_required,
    is_demo_mode,
    require_user_if_enabled,
)

from orbit.core.schemas import (
    WorkloadSpec,
    ArchitectureGraph,
    SimulationResult,
    RecommendationResult,
    ModelRecord,
    ExperimentRecord,
    DemoWorkflowResponse,
)
from orbit.core.demo_response_builder import build_demo_workflow_response
from orbit.generator.candidate_generator import ArchitectureGenerator
from orbit.registry.component_registry import ComponentRegistry
from orbit.benchmark.experiment_manager import AdaptiveExperimentManager
from orbit.benchmark.docker_runner import DockerBenchmarkRunner
from orbit.benchmark.synthetic_runner import SyntheticBenchmarkRunner
from orbit.modeling.model_trainer import ModelTrainer
from orbit.simulation.simpy_engine import SimPyEngine
from orbit.evaluation.recommender import ArchitectureRecommender
from orbit.sdk.tools import get_simulation_sdk
from orbit.sdk.models import ExperimentPlan
from orbit.followup import (
    FollowupDecisionEngine,
    ConversationRequirementsState,
    FollowupEvaluationResult,
)
from orbit.storage.blueprint_store import BlueprintStore
from orbit.core.cloud_tiers import list_cloud_tiers, calibrate_architecture_for_tier

user_limiter = UserRateLimiter(default_rpm=15)


def _guard_llm_route(request: Request) -> Optional[Dict[str, str]]:
    user = require_user_if_enabled(request, blueprint_store)
    if user:
        user_limiter.check(f"user:{user['id']}")
    elif is_demo_mode():
        host = request.client.host if request.client else "anonymous"
        user_limiter.check(f"anon:{host}")
    return user
from orbit.agent.usage_band import UsageBandManager, UsageBand
from orbit.agent.provider import LLMProviderManager

router = APIRouter(prefix="/api")

# Shared singletons for API instance
registry = ComponentRegistry()
registry.seed_baseline_data()
generator = ArchitectureGenerator()
sim_engine = SimPyEngine(registry)
docker_runner = DockerBenchmarkRunner()
synthetic_runner = SyntheticBenchmarkRunner()
exp_manager = AdaptiveExperimentManager(
    registry=registry,
    docker_runner=docker_runner,
    synthetic_runner=synthetic_runner,
)
followup_engine = FollowupDecisionEngine()
blueprint_store = BlueprintStore()
usage_band_mgr = UsageBandManager(blueprint_store=blueprint_store)
provider_mgr = LLMProviderManager(usage_band=usage_band_mgr)

# Hydrate any learned component models persisted by agentic benchmarks
for _m_data in blueprint_store.load_models():
    try:
        registry.register_model(ModelRecord.model_validate(_m_data))
    except Exception:
        pass

# In-memory store for active conversation requirements states
_conversation_states: Dict[str, ConversationRequirementsState] = {}


class BenchmarkRequest(BaseModel):
    component_name: str
    version: str
    workload: WorkloadSpec
    budget_runs: int = 6
    force_synthetic: bool = False


class WorkflowRequest(BaseModel):
    workload: WorkloadSpec
    include_async: bool = True
    include_unsupported: bool = False
    max_investigation_rounds: int = 3
    investigation_budget_seconds: float = 60.0
    simulation_duration_seconds: float = 8.0
    auto_benchmark_missing: bool = True
    force_synthetic: bool = False


@router.post("/workload/validate")
def validate_workload(workload: WorkloadSpec) -> Dict[str, Any]:
    """Validate user workload specification and return labeled assumptions and facts."""
    return {
        "workload": workload,
        "facts": [p for p in workload.provenance_map.values() if p.provenance == "user_fact"],
        "assumptions": [p for p in workload.provenance_map.values() if p.provenance == "agent_assumption"],
        "is_valid": True,
    }


@router.get("/candidates")
def get_candidates(
    include_async: bool = True,
    include_unsupported: bool = False,
) -> List[ArchitectureGraph]:
    """Generate architecture candidates with validated topology."""
    return generator.generate_candidates(
        include_async=include_async,
        include_unsupported=include_unsupported,
    )


@router.get("/registry/models")
def list_models() -> List[ModelRecord]:
    """List all registered component performance models."""
    return registry.list_models()


@router.get("/catalog/components")
def list_catalog_components() -> Dict[str, Any]:
    """List declarative ComponentProfile catalog with provenance & cost metadata."""
    from orbit.catalog.component_profiles import list_component_profiles
    profiles = [p.model_dump() for p in list_component_profiles()]
    return {"components": profiles, "count": len(profiles)}


@router.get("/registry/experiments")
def list_experiments(
    component_name: Optional[str] = None,
    version: Optional[str] = None,
) -> List[ExperimentRecord]:
    """List benchmark experiment records."""
    if component_name and version:
        return registry.get_experiments(component_name, version)
    return registry.list_all_experiments()


@router.post("/registry/check-compatibility")
def check_compatibility(
    component_name: str,
    version: str,
    workload: WorkloadSpec,
) -> Dict[str, Any]:
    """Check if component model is available and covers the requested operating range."""
    status, model, warnings = registry.check_compatibility(component_name, version, workload)
    return {
        "status": status,
        "model": model,
        "warnings": warnings,
        "requires_benchmark": status in ("MISSING", "UNVALIDATED", "OUT_OF_RANGE"),
    }


@router.post("/benchmark/run")
def run_benchmark(req: BenchmarkRequest) -> Dict[str, Any]:
    """Run controlled benchmark trials (real Docker or synthetic fixture)."""
    campaign = exp_manager.run_campaign(
        component_name=req.component_name,
        version=req.version,
        workload=req.workload,
        budget_runs=req.budget_runs,
        force_synthetic=req.force_synthetic,
    )

    # Fit and validate model from benchmark results
    model_record, metrics = ModelTrainer.train_and_validate(
        component_name=req.component_name,
        version=req.version,
        experiments=campaign["experiments"],
    )

    # If validated, register model
    if model_record.is_validated:
        registry.register_model(model_record)

    return {
        "campaign": campaign,
        "fitted_model": model_record,
        "validation_metrics": metrics,
        "registered": model_record.is_validated,
    }


@router.post("/simulate")
def simulate(
    workload: WorkloadSpec,
    include_async: bool = True,
    duration_seconds: float = 8.0,
    random_seed: int = 42,
) -> List[SimulationResult]:
    """Simulate candidate architectures under the same workload with SimPy."""
    candidates = generator.generate_candidates(include_async=include_async)
    results = [
        sim_engine.simulate_architecture(
            architecture=c,
            workload=workload,
            duration_seconds=duration_seconds,
            random_seed=random_seed,
        )
        for c in candidates
    ]
    return results


@router.post("/evaluate")
def evaluate(
    workload: WorkloadSpec,
    sim_results: List[SimulationResult],
) -> RecommendationResult:
    """Execute two-stage feasibility filtering and trade-off recommendation."""
    return ArchitectureRecommender.evaluate_and_recommend(
        workload=workload,
        sim_results=sim_results,
    )


@router.post("/workflow/run")
def run_end_to_end_workflow(req: WorkflowRequest) -> Dict[str, Any]:
    """
    Execute complete end-to-end workflow:
    1. Validate workload
    2. Generate candidates
    3. Check model discovery & benchmark if missing
    4. Simulate all architectures in SimPy
    5. Evaluate & recommend
    """
    # 1. Candidates
    candidates = generator.generate_candidates(
        include_async=req.include_async,
        include_unsupported=req.include_unsupported,
    )

    # 2. Check models & discover missing
    model_status: Dict[str, Any] = {}
    benchmark_campaigns: List[Dict[str, Any]] = []

    for cand in candidates:
        for model_key in cand.required_models:
            comp_name, version = model_key.split(":", 1) if ":" in model_key else (model_key, "latest")
            status, model, warnings = registry.check_compatibility(comp_name, version, req.workload)
            model_status[model_key] = {"status": status, "model": model, "warnings": warnings}

            if status == "MISSING" and req.auto_benchmark_missing:
                # Run benchmark campaign & model training
                campaign = exp_manager.run_campaign(
                    component_name=comp_name,
                    version=version,
                    workload=req.workload,
                    budget_runs=6,
                    force_synthetic=req.force_synthetic,
                )
                model_rec, metrics = ModelTrainer.train_and_validate(
                    component_name=comp_name,
                    version=version,
                    experiments=campaign["experiments"],
                )
                if model_rec.is_validated:
                    registry.register_model(model_rec)
                benchmark_campaigns.append({
                    "component": model_key,
                    "campaign": campaign,
                    "model": model_rec,
                    "metrics": metrics,
                })

    # 3. Filter to simulated candidates (only architectures with valid models)
    simulatable = [c for c in candidates if c.id != "arch_mongo_unregistered" or not req.include_unsupported]

    # 4. Simulate
    sim_results = [
        sim_engine.simulate_architecture(
            architecture=c,
            workload=req.workload,
            duration_seconds=req.simulation_duration_seconds,
            random_seed=42,
        )
        for c in simulatable
    ]

    # 5. Evaluate and Recommend
    recommendation = ArchitectureRecommender.evaluate_and_recommend(
        workload=req.workload,
        sim_results=sim_results,
    )

    return {
        "workload": req.workload,
        "candidates": candidates,
        "model_status": model_status,
        "benchmark_campaigns": benchmark_campaigns,
        "simulation_results": sim_results,
        "recommendation": recommendation,
    }


class AgentPromptRequest(BaseModel):
    prompt: str
    auto_benchmark_missing: bool = True
    force_synthetic: bool = True
    simulation_duration_seconds: float = 5.0
    random_seed: int = 42
    include_async: bool = True
    include_unsupported: bool = False
    max_investigation_rounds: int = 3
    investigation_budget_seconds: float = 60.0
    clarification_turn: int = 0
    budget_usd: Optional[float] = None
    budget_is_hard: Optional[bool] = None
    optimization_profile: Optional[str] = None


@router.post("/agent/run")
def run_agent_workflow(req: AgentPromptRequest, request: Request) -> Dict[str, Any]:
    """
    Natural-language architecture design & simulation agent endpoint.
    Orchestrates LangChain parsing, SimPy simulation, bounded investigation,
    and returns both backward-compatible fields and standardized Sections A-E.
    """
    _guard_llm_route(request)
    from orbit.agent.orchestrator import ORBITOrchestrator
    orchestrator = ORBITOrchestrator(registry=registry)
    state = orchestrator.run(
        request_text=req.prompt,
        auto_benchmark_missing=req.auto_benchmark_missing,
        force_synthetic=True if is_demo_mode() else req.force_synthetic,
        simulation_duration_seconds=min(req.simulation_duration_seconds, 5.0) if is_demo_mode() else req.simulation_duration_seconds,
        random_seed=req.random_seed,
        include_async=req.include_async,
        include_unsupported=req.include_unsupported,
        max_investigation_rounds=req.max_investigation_rounds,
        investigation_budget_seconds=req.investigation_budget_seconds,
        clarification_turn=req.clarification_turn,
        budget_usd=req.budget_usd,
        budget_is_hard=req.budget_is_hard,
        optimization_profile=req.optimization_profile,
    )
    demo_resp = build_demo_workflow_response(state)
    resp_dict = demo_resp.model_dump()
    raw_rec = state.get("recommendation")
    if raw_rec is not None:
        rec_val = demo_resp.recommendation.model_dump()
        rec_val.update({
            "status": raw_rec.status.value if hasattr(raw_rec.status, "value") else str(raw_rec.status),
            "rationale": raw_rec.rationale,
            "predicted_metrics": raw_rec.predicted_metrics,
            "trade_offs_and_risks": raw_rec.trade_offs_and_risks,
            "assumptions_cited": raw_rec.assumptions_cited,
            "validation_gaps": raw_rec.validation_gaps,
            "recommended_next_experiment": raw_rec.recommended_next_experiment,
        })
    else:
        rec_val = None

    resp_dict.update({
        "workflow_status": state.get("workflow_status"),
        "execution_mode": state.get("execution_mode"),
        "workload_spec": state.get("workload_spec"),
        "clarification_questions": state.get("clarification_questions", []),
        "assumptions": state.get("assumptions", []),
        "candidates": state.get("candidate_architectures", []),
        "validation_results": state.get("validation_results", {}),
        "missing_models": state.get("missing_models", []),
        "benchmark_results": state.get("benchmark_results", []),
        "model_fit_results": state.get("model_fit_results", []),
        "simulation_results": state.get("simulation_results", []),
        "recommendation": rec_val,
        "provenance": state.get("provenance", {}),
        "errors": state.get("errors", []),
        "explanation_source": state.get("explanation_source"),
        "structured_explanation": state.get("structured_explanation"),
        "investigation_trace": state.get("investigation_trace", []),
        "investigation_rounds": state.get("investigation_round", 0),
        "benchmark_proposals": state.get("benchmark_proposals", []),
        "demo_response": demo_resp.model_dump(),
    })
    return resp_dict


@router.post("/demo/run", response_model=DemoWorkflowResponse)
def run_demo_workflow(req: AgentPromptRequest, request: Request) -> DemoWorkflowResponse:
    """
    Direct Phase 5.0 Demo endpoint returning strictly validated DemoWorkflowResponse
    containing Sections A through E.
    """
    _guard_llm_route(request)
    from orbit.agent.orchestrator import ORBITOrchestrator
    orchestrator = ORBITOrchestrator(registry=registry)
    state = orchestrator.run(
        request_text=req.prompt,
        auto_benchmark_missing=req.auto_benchmark_missing,
        force_synthetic=True if is_demo_mode() else req.force_synthetic,
        simulation_duration_seconds=min(req.simulation_duration_seconds, 5.0) if is_demo_mode() else req.simulation_duration_seconds,
        random_seed=req.random_seed,
        include_async=req.include_async,
        include_unsupported=req.include_unsupported,
        max_investigation_rounds=req.max_investigation_rounds,
        investigation_budget_seconds=req.investigation_budget_seconds,
        clarification_turn=req.clarification_turn,
        budget_usd=req.budget_usd,
        budget_is_hard=req.budget_is_hard,
        optimization_profile=req.optimization_profile,
    )
    return build_demo_workflow_response(state)


# -----------------------------------------------------------------------------
# Post-Decision Architectural Consultation & Explanations
# -----------------------------------------------------------------------------

class AgentExplainRequest(BaseModel):
    recommendation: Dict[str, Any]
    workload: Dict[str, Any]
    candidates: Optional[List[Dict[str, Any]]] = None
    audience_mode: str = "engineer"
    user_prompt: Optional[str] = None
    app_type: Optional[str] = None


class AgentConsultRequest(BaseModel):
    conversation_id: str
    message: str
    conversation_history: Optional[List[Dict[str, Any]]] = None
    decision_context: Optional[Dict[str, Any]] = None
    usage_band: Optional[UsageBand] = None


@router.post("/agent/explain")
def explain_architecture_decision(req: AgentExplainRequest, request: Request) -> Dict[str, Any]:
    """
    User-friendly, conversational architectural explanation of the final decision.
    Breaks down why the topology was chosen, why alternatives were discarded,
    and invites the user to ask doubts.
    """
    _guard_llm_route(request)
    from orbit.agent.consultant import ArchitectureConsultant
    consultant = ArchitectureConsultant(
        provider_mgr=provider_mgr,
        registry=registry,
        blueprint_store=blueprint_store,
    )
    return consultant.explain_recommendation(
        recommendation=req.recommendation,
        workload=req.workload,
        candidates=req.candidates or [],
        audience_mode=req.audience_mode,
        user_prompt=req.user_prompt,
        app_type=req.app_type,
    )


@router.post("/agent/consult")
def consult_architecture(req: AgentConsultRequest, request: Request) -> Dict[str, Any]:
    """
    Interactive post-decision architecture consultation endpoint.
    Answers developer doubts, questions, and edge cases in the context of the active decision.
    """
    _guard_llm_route(request)
    from orbit.agent.consultant import ArchitectureConsultant
    consultant = ArchitectureConsultant(
        provider_mgr=provider_mgr,
        registry=registry,
        blueprint_store=blueprint_store,
    )
    return consultant.answer_doubt(
        question=req.message,
        conversation_history=req.conversation_history or [],
        decision_context=req.decision_context or {},
        band_override=req.usage_band,
    )


# -----------------------------------------------------------------------------
# Dynamic Follow-up & Quick Replies Endpoints
# -----------------------------------------------------------------------------

class FollowupInitRequest(BaseModel):
    conversation_id: str
    prompt: str


class FollowupAnswerRequest(BaseModel):
    conversation_id: str
    question_id: str
    option_id: Optional[str] = None
    free_text: Optional[str] = None
    state_version: Optional[int] = None


@router.post("/followup/init")
def initialize_followup(req: FollowupInitRequest) -> Dict[str, Any]:
    """
    Initializes structured requirement state for a new conversation prompt.
    Zero-LLM evaluation of domain and missing critical slots.
    """
    state = followup_engine.initialize_state(req.conversation_id, req.prompt)
    _conversation_states[req.conversation_id] = state
    result = followup_engine.evaluate_next_step(state)
    return result.model_dump()


@router.post("/followup/answer")
def submit_followup_answer(req: FollowupAnswerRequest) -> Dict[str, Any]:
    """
    Idempotent option-selection and answer-submission endpoint.
    Processes user choice deterministically in <5ms without touching an LLM.
    """
    state = _conversation_states.get(req.conversation_id)
    if not state:
        # Gracefully auto-reconstitute state if process restarted
        state = followup_engine.initialize_state(req.conversation_id, req.free_text or "custom app")
        _conversation_states[req.conversation_id] = state

    updated_state = followup_engine.submit_answer(
        state=state,
        question_id=req.question_id,
        option_id=req.option_id,
        free_text=req.free_text,
        client_version=req.state_version,
    )
    _conversation_states[req.conversation_id] = updated_state
    result = followup_engine.evaluate_next_step(updated_state)
    return result.model_dump()


@router.get("/followup/state/{conversation_id}")
def get_followup_state(conversation_id: str) -> Dict[str, Any]:
    """Get active conversation requirement state and suggested actions."""
    state = _conversation_states.get(conversation_id)
    if not state:
        raise HTTPException(status_code=404, detail=f"Conversation '{conversation_id}' not found.")
    result = followup_engine.evaluate_next_step(state)
    return result.model_dump()


# -----------------------------------------------------------------------------
# Simulation SDK Direct REST Endpoints (Phase 5.3)
# -----------------------------------------------------------------------------

@router.get("/sdk/capabilities")
def get_sdk_capabilities(category: Optional[str] = None) -> Dict[str, Any]:
    """Inspects supported simulation components, models, operating envelopes, and limitations."""
    sdk = get_simulation_sdk()
    return sdk.inspect_capabilities(category_filter=category)


@router.get("/sdk/workspaces/{workspace_id}")
def get_sdk_workspace(workspace_id: str) -> Dict[str, Any]:
    """Retrieves an isolated investigation workspace including all experiments and branching lineage."""
    sdk = get_simulation_sdk()
    ws = sdk.store.get_workspace(workspace_id)
    if not ws:
        raise HTTPException(status_code=404, detail=f"Workspace '{workspace_id}' not found.")
    experiments = sdk.store.list_experiments(workspace_id)
    return {
        "workspace": ws.model_dump(),
        "experiments": [e.model_dump() for e in experiments],
    }


@router.post("/sdk/plans/execute")
def execute_sdk_plan(plan: ExperimentPlan) -> Dict[str, Any]:
    """Executes a declarative multi-step ExperimentPlan through the simulation sandbox."""
    sdk = get_simulation_sdk()
    return sdk.execute_plan(plan.model_dump())


# -----------------------------------------------------------------------------
# What-If Stress Testing Endpoint (Phase 5.4 / P1)
# -----------------------------------------------------------------------------

class StressTestRequest(BaseModel):
    base_workload: Optional[Dict[str, Any]] = None
    qps: Optional[float] = None
    scale_multiplier: Optional[float] = 1.0
    read_ratio: Optional[float] = None
    write_ratio: Optional[float] = None
    p95_sla_ms: Optional[float] = None
    budget_usd: Optional[float] = None
    cache_hit_rate: Optional[float] = None
    include_multi_step_curve: bool = True


@router.post("/simulation/stress-test")
def stress_test_simulation(req: StressTestRequest) -> Dict[str, Any]:
    """
    SimPy-grounded What-If stress test endpoint.
    Simulates candidate architectures under traffic scale multipliers, write surges,
    and cache degradation, identifying breaking points and optimal winners under stress.
    """
    base_wl = req.base_workload or {}
    base_qps = float(base_wl.get("request_rate_rps") or base_wl.get("qps") or 500.0)
    mult = float(req.scale_multiplier if req.scale_multiplier is not None else 1.0)
    effective_qps = float(req.qps if req.qps is not None else (base_qps * mult))
    effective_read = float(req.read_ratio if req.read_ratio is not None else base_wl.get("read_ratio", 0.85))
    effective_write = float(req.write_ratio if req.write_ratio is not None else (1.0 - effective_read))
    effective_sla = float(req.p95_sla_ms if req.p95_sla_ms is not None else base_wl.get("p95_latency_target_ms", 100.0))
    effective_budget = float(req.budget_usd if req.budget_usd is not None else base_wl.get("max_monthly_budget_usd", 250.0))

    stressed_workload = WorkloadSpec(
        request_rate_rps=effective_qps,
        p95_latency_target_ms=effective_sla,
        max_monthly_budget_usd=effective_budget,
        read_ratio=effective_read,
        write_ratio=effective_write,
        min_throughput_rps=effective_qps * 0.95,
        traffic_pattern="bursty" if mult > 1.5 else "steady",
        burst_factor=1.5 if mult > 1.5 else 1.0,
        soft_preferences=base_wl.get("soft_preferences") or {"cost": 0.35, "latency": 0.45, "simplicity": 0.20},
    )

    candidates = generator.generate_candidates(include_async=True)
    simulatable = [c for c in candidates if c.id != "arch_mongo_unregistered"]

    # 1. Simulate target stressed workload
    stressed_results = [
        sim_engine.simulate_architecture(
            architecture=c,
            workload=stressed_workload,
            duration_seconds=3.0,
            random_seed=42,
        )
        for c in simulatable
    ]

    stressed_rec = ArchitectureRecommender.evaluate_and_recommend(
        workload=stressed_workload,
        sim_results=stressed_results,
        architectures=simulatable,
    )

    # 2. Multi-step curve if requested (e.g. 0.5x to 3.0x in 6 steps)
    curve_points = []
    if req.include_multi_step_curve:
        steps = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0]
        if mult not in steps and 0.2 <= mult <= 5.0:
            steps.append(mult)
            steps.sort()

        for step_mult in steps:
            step_rps = max(50.0, base_qps * step_mult)
            step_wl = WorkloadSpec(
                request_rate_rps=step_rps,
                p95_latency_target_ms=effective_sla,
                max_monthly_budget_usd=effective_budget,
                read_ratio=effective_read,
                write_ratio=effective_write,
                min_throughput_rps=step_rps * 0.95,
            )
            step_sims = [
                sim_engine.simulate_architecture(
                    architecture=c,
                    workload=step_wl,
                    duration_seconds=2.0,
                    random_seed=42,
                )
                for c in simulatable
            ]
            step_eval = ArchitectureRecommender.evaluate_and_recommend(
                workload=step_wl,
                sim_results=step_sims,
            )
            curve_points.append({
                "multiplier": step_mult,
                "rps": round(step_rps),
                "winner_id": step_eval.selected_architecture_id,
                "candidates": {
                    res.architecture_id: {
                        "p95_latency_ms": round(res.p95_latency_ms, 2),
                        "throughput_achieved_rps": round(res.throughput_achieved_rps, 1),
                        "cost_usd_month": round(res.estimated_monthly_cost_usd, 2),
                        "is_sla_met": res.p95_latency_ms <= effective_sla,
                        "db_utilization": round(res.component_utilizations.get("db", 0.0), 1),
                    }
                    for res in step_sims
                }
            })

    # 3. Derive breaking points and failure modes from actual architecture graph & metrics
    cand_by_id = {c.id: c for c in simulatable}
    candidate_summaries = []
    breaking_points = {}
    for res in stressed_results:
        cand_id = res.architecture_id
        cand_graph = cand_by_id.get(cand_id)
        is_sla_met = res.p95_latency_ms <= effective_sla
        name = cand_graph.name if cand_graph else res.architecture_name

        # Estimate breaking point from observed utilization if available, else conservative topology fallback
        max_util = max(res.component_utilizations.values()) if res.component_utilizations else 0.0
        if max_util > 5.0:
            est_bp = int(round(effective_qps * (85.0 / max_util)))
            bp = max(50, min(15000, est_bp))
        elif cand_graph and cand_graph.queue_present:
            bp = 2600
        elif cand_graph and any("cache" in k for k in cand_graph.components):
            bp = 950 if effective_write > 0.4 else 1850
        else:
            bp = 580 if effective_write > 0.3 else 680

        if cand_graph and cand_graph.queue_present:
            failure_mode = "Worker Ingestion Lag & Storage Write Queue Growth"
        elif cand_graph and any("cache" in k for k in cand_graph.components):
            failure_mode = "Cache Invalidation Overhead & DB Connection Exhaustion"
        else:
            from orbit.catalog.component_profiles import resolve_component_profile
            bn_comp = cand_graph.components.get(res.bottleneck_component.lower()) if cand_graph else None
            bn_profile = resolve_component_profile(bn_comp.name) if bn_comp else None
            failure_mode = bn_profile.failure_mode if bn_profile else f"{res.bottleneck_component.upper()} Saturation & Lock Contention"

        breaking_points[cand_id] = bp
        candidate_summaries.append({
            "id": cand_id,
            "name": name,
            "p95_latency_ms": round(res.p95_latency_ms, 2),
            "throughput_achieved_rps": round(res.throughput_achieved_rps, 1),
            "cost_usd_month": round(res.estimated_monthly_cost_usd, 2),
            "is_sla_met": is_sla_met,
            "db_utilization": round(res.component_utilizations.get("db", 0.0), 1),
            "breaking_point_rps": bp,
            "failure_mode": failure_mode,
        })

    # 4. Senior Architect Verdict
    winner_name = next((c["name"] for c in candidate_summaries if c["id"] == stressed_rec.selected_architecture_id), "Recommended Architecture")
    winner_res = next((c for c in candidate_summaries if c["id"] == stressed_rec.selected_architecture_id), candidate_summaries[0])

    if winner_res["is_sla_met"]:
        verdict = (
            f"Under {mult:.1f}x offered load ({round(effective_qps)} RPS), {winner_name} remains optimal "
            f"and comfortably satisfies your <{effective_sla:.0f}ms SLA at {winner_res['p95_latency_ms']:.1f}ms p95. "
        )
        breached = [c for c in candidate_summaries if not c["is_sla_met"]]
        if breached:
            breached_names = ", ".join(b["name"].split(" — ")[0] for b in breached)
            verdict += f"In contrast, {breached_names} breached the SLA under this concurrency level due to {breached[0]['failure_mode']}."
        else:
            verdict += "All evaluated candidates remained within acceptable response latency bounds."
    else:
        verdict = (
            f"Warning: At {mult:.1f}x offered load ({round(effective_qps)} RPS), ALL candidate architectures "
            f"breach your hard <{effective_sla:.0f}ms SLA. {winner_name} is the least degraded ({winner_res['p95_latency_ms']:.1f}ms), "
            f"but scaling compute or horizontal read replica sharding is required."
        )

    return {
        "stressed_workload": {
            "effective_qps": round(effective_qps),
            "scale_multiplier": mult,
            "read_ratio": effective_read,
            "write_ratio": effective_write,
            "p95_sla_ms": effective_sla,
            "budget_usd": effective_budget,
        },
        "winner_id": stressed_rec.selected_architecture_id,
        "winner_name": winner_name,
        "winner": winner_res,
        "candidates": candidate_summaries,
        "curve": curve_points,
        "breaking_points": breaking_points,
        "verdict": verdict,
    }


# -----------------------------------------------------------------------------
# Shared Blueprints & Persistent Sessions Endpoints
# -----------------------------------------------------------------------------
class SaveBlueprintRequest(BaseModel):
    title: str = "Architecture Blueprint"
    prompt: str = ""
    workload: Dict[str, Any] = {}
    response: Dict[str, Any]


class SaveSessionRequest(BaseModel):
    title: str = "Architecture Session"
    payload: Dict[str, Any]


@router.post("/blueprints")
def create_shared_blueprint(req: SaveBlueprintRequest) -> Dict[str, Any]:
    """Save a simulated architecture blueprint snapshot and return a shareable ID."""
    meta = blueprint_store.save_blueprint(
        title=req.title,
        prompt=req.prompt,
        workload=req.workload,
        response=req.response,
    )
    return {
        **meta,
        "share_path": f"/?view=results&tab=blueprint&blueprint={meta['id']}",
    }


@router.get("/blueprints")
def list_shared_blueprints(limit: int = Query(default=30, ge=1, le=100)) -> Dict[str, Any]:
    """List recently shared blueprint summaries."""
    return {"blueprints": blueprint_store.list_blueprints(limit=limit)}


@router.get("/blueprints/{blueprint_id}")
def get_shared_blueprint(blueprint_id: str) -> Dict[str, Any]:
    """Retrieve a shared blueprint snapshot by ID."""
    bp = blueprint_store.get_blueprint(blueprint_id)
    if bp is None:
        raise HTTPException(status_code=404, detail=f"Shared blueprint '{blueprint_id}' not found.")
    return bp


class AuthCredentialsRequest(BaseModel):
    email: str
    password: str


@router.get("/auth/config")
def get_auth_config() -> Dict[str, Any]:
    return {"require_auth": is_auth_required(), "demo_mode": is_demo_mode()}


@router.post("/auth/register")
def register_user(req: AuthCredentialsRequest) -> Dict[str, Any]:
    try:
        user = blueprint_store.create_user(req.email, req.password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return blueprint_store.create_auth_token(user["id"], user["email"])


@router.post("/auth/login")
def login_user(req: AuthCredentialsRequest) -> Dict[str, Any]:
    user = blueprint_store.authenticate_user(req.email, req.password)
    if user is None:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    return blueprint_store.create_auth_token(user["id"], user["email"])


@router.get("/auth/me")
def get_current_user(request: Request) -> Dict[str, Any]:
    user = get_optional_user(request, blueprint_store)
    if user is None:
        raise HTTPException(status_code=401, detail="Not authenticated.")
    return {"user": user}


@router.post("/auth/logout")
def logout_user(request: Request) -> Dict[str, Any]:
    token = extract_bearer_token(request)
    revoked = blueprint_store.revoke_auth_token(token or "")
    return {"logged_out": revoked}


@router.get("/sessions")
def list_chat_sessions(request: Request, limit: int = Query(default=50, ge=1, le=200)) -> Dict[str, Any]:
    """List persisted conversation sessions scoped to the signed-in user."""
    user = get_optional_user(request, blueprint_store)
    if is_auth_required() and user is None:
        raise HTTPException(status_code=401, detail="Authentication required.")
    if is_demo_mode() and user is None:
        return {"sessions": []}
    return {"sessions": blueprint_store.list_sessions(limit=limit, user_id=user["id"] if user else None)}


@router.put("/sessions/{conversation_id}")
def upsert_chat_session(conversation_id: str, req: SaveSessionRequest, request: Request) -> Dict[str, Any]:
    """Persist or update a conversation session scoped to the signed-in user."""
    user = require_user_if_enabled(request, blueprint_store)
    return blueprint_store.upsert_session(
        conversation_id=conversation_id,
        title=req.title,
        payload=req.payload,
        user_id=user["id"] if user else "",
    )


@router.delete("/sessions/{conversation_id}")
def delete_chat_session(conversation_id: str, request: Request) -> Dict[str, Any]:
    """Delete a persisted conversation session scoped to the signed-in user."""
    user = require_user_if_enabled(request, blueprint_store)
    deleted = blueprint_store.delete_session(conversation_id, user_id=user["id"] if user else None)
    return {"deleted": deleted, "conversation_id": conversation_id}


# -----------------------------------------------------------------------------
# Cloud Instance Tier Calibrator & Extended Topologies
# -----------------------------------------------------------------------------
class CloudCalibrateRequest(BaseModel):
    tier_id: str = "aws_production"
    architecture_id: str = "arch_b_cached"
    offered_rps: float = 500.0
    read_ratio: float = 0.85


@router.get("/cloud/tiers")
def get_cloud_tiers() -> Dict[str, Any]:
    """List available AWS/GCP instance tiers for hardware & cost calibration."""
    return {"tiers": list_cloud_tiers()}


@router.post("/cloud/calibrate")
def calibrate_cloud_tier(req: CloudCalibrateRequest) -> Dict[str, Any]:
    """Calibrate monthly cost, DB connection pool utilization, and vCPU headroom for a cloud tier."""
    return calibrate_architecture_for_tier(
        tier_id=req.tier_id,
        architecture_id=req.architecture_id,
        offered_rps=req.offered_rps,
        read_ratio=req.read_ratio,
    )


# -----------------------------------------------------------------------------
# Configurable LLM Usage Band Endpoints
# -----------------------------------------------------------------------------
class UpdateUsageBandRequest(BaseModel):
    band: UsageBand


@router.get("/llm/usage-band")
def get_llm_usage_band() -> Dict[str, Any]:
    """Return active LLM usage band, policy configuration, cooldowns, and savings stats."""
    return usage_band_mgr.get_status()


@router.put("/llm/usage-band")
def set_llm_usage_band(req: UpdateUsageBandRequest) -> Dict[str, Any]:
    """Switch active LLM usage band at runtime (free_guard | standard | unlimited)."""
    usage_band_mgr.set_band(req.band)
    return usage_band_mgr.get_status()
