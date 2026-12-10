"""
LangGraph Orchestrator for ORBIT.
Coordinates natural-language parsing, candidate generation, registry model checking,
adaptive benchmarking, discrete-event simulation, and explainable recommendation.
"""
import logging
from typing import Dict, Any, Optional, List
from langgraph.graph import StateGraph, START, END

from orbit.agent.state import AgentWorkflowState
from orbit.agent.provider import LLMProviderManager, ExecutionMode
from orbit.agent.architecture_agent import ArchitectureAgent
from orbit.agent.recommendation_synthesizer import RecommendationSynthesizer
from orbit.agent.schemas import (
    InvestigationActionType,
    InvestigationDecision,
    InvestigationRecord,
)
from orbit.agent.investigation_policy import (
    InvestigationPolicy,
    PolicyVerdict,
    PolicyEvaluationResult,
)
from orbit.agent.investigation_dispatcher import InvestigationDispatcher
from orbit.agent.investigation_planner import InvestigationPlanner
from orbit.core.schemas import (
    WorkloadSpec,
    ArchitectureGraph,
    SimulationResult,
    RecommendationResult,
    FeasibilityStatus,
)
from orbit.registry.component_registry import ComponentRegistry
from orbit.sdk.interface import SimulationSDK
from orbit.sdk.models import TopologyGraph, ExperimentStatus
from orbit.sdk.tools import get_simulation_sdk
from orbit.agent.tools import (
    validate_workload,
    generate_architecture_candidates,
    check_component_models,
    run_benchmark,
    fit_and_validate_model,
    simulate_architecture,
    evaluate_candidates,
)

logger = logging.getLogger("orbit.agent.orchestrator")


class ORBITOrchestrator:
    """
    Main LangGraph workflow orchestrator for ORBIT.
    Controls execution sequence and handles conditional routing for ambiguities,
    missing models, tool failures, and constraint evaluations.
    """

    def __init__(
        self,
        registry: Optional[ComponentRegistry] = None,
        provider_mgr: Optional[LLMProviderManager] = None,
    ):
        self.registry = registry or ComponentRegistry()
        self.registry.seed_baseline_data()
        self.provider_mgr = provider_mgr or LLMProviderManager()
        self.agent = ArchitectureAgent(provider_mgr=self.provider_mgr)
        self.graph = self._build_graph()

    def _build_graph(self):
        builder = StateGraph(AgentWorkflowState)

        # 1. Register Nodes
        builder.add_node("parse_workload", self._parse_workload_node)
        builder.add_node("generate_candidates", self._generate_candidates_node)
        builder.add_node("check_models", self._check_models_node)
        builder.add_node("benchmark_and_train", self._benchmark_and_train_node)
        builder.add_node("simulate", self._simulate_node)
        builder.add_node("evaluate_and_recommend", self._evaluate_and_recommend_node)
        builder.add_node("investigate_and_plan", self._investigate_and_plan_node)
        builder.add_node("dispatch_investigation_tool", self._dispatch_investigation_tool_node)
        builder.add_node("synthesize_explanation", self._synthesize_explanation_node)

        # 2. Register Edges
        builder.add_edge(START, "parse_workload")

        builder.add_conditional_edges(
            "parse_workload",
            self._route_after_parse,
            {
                "clarification": END,
                "failed": END,
                "proceed": "generate_candidates",
            },
        )

        builder.add_conditional_edges(
            "generate_candidates",
            self._route_after_candidates,
            {
                "failed": END,
                "proceed": "check_models",
            },
        )

        builder.add_conditional_edges(
            "check_models",
            self._route_after_check_models,
            {
                "simulate": "simulate",
                "benchmark": "benchmark_and_train",
                "unresolved": END,
            },
        )

        builder.add_conditional_edges(
            "benchmark_and_train",
            self._route_after_benchmark,
            {
                "simulate": "simulate",
                "unresolved": END,
            },
        )

        builder.add_edge("simulate", "evaluate_and_recommend")
        builder.add_edge("evaluate_and_recommend", "investigate_and_plan")

        builder.add_conditional_edges(
            "investigate_and_plan",
            self._route_investigation_decision,
            {
                "execute_tool": "dispatch_investigation_tool",
                "stop": "synthesize_explanation",
            },
        )
        builder.add_edge("dispatch_investigation_tool", "investigate_and_plan")
        builder.add_edge("synthesize_explanation", END)

        return builder.compile()

    # --- Node Implementations ---

    def _parse_workload_node(self, state: AgentWorkflowState) -> Dict[str, Any]:
        req_text = state.get("request_text", "")
        turn = state.get("clarification_turn", 0)
        already_clarified = bool(turn > 0)
        parsed_res = self.agent.parse_request(req_text, already_clarified=already_clarified)
        if len(parsed_res) == 5:
            spec, questions, assumptions, mode, clarification_call = parsed_res
        else:
            spec, questions, assumptions, mode = parsed_res
            clarification_call = None
        
        errors = list(state.get("errors", []))
        provenance = dict(state.get("provenance", {}))
        provenance["request_parsing"] = "user_fact" if mode == ExecutionMode.LLM else "agent_assumption"

        if spec is not None:
            # Apply explicit structured overrides from follow-up discovery (e.g., budget_tier)
            if state.get("budget_usd") is not None:
                spec.max_monthly_budget_usd = float(state["budget_usd"])
            if state.get("budget_is_hard") is False:
                spec.hard_constraints = [c for c in (spec.hard_constraints or []) if c != "max_budget"]
                if state.get("budget_usd") is None:
                    spec.max_monthly_budget_usd = max(float(spec.max_monthly_budget_usd), 5000.0)
            if state.get("optimization_profile"):
                prof = str(state["optimization_profile"]).upper()
                if prof in {"COST_OPTIMIZED", "PERFORMANCE_OPTIMIZED", "RELIABILITY_OPTIMIZED", "BALANCED"}:
                    spec.optimization_profile = prof

            # Pass through existing AADS schema validation tool
            val_res = validate_workload.invoke({"workload_data": spec.model_dump()})
            if not val_res.get("valid", True):
                errors.extend(val_res.get("errors", []))
                status = "FAILED"
            elif questions and not already_clarified:
                status = "NEEDS_CLARIFICATION"
            else:
                status = "WORKLOAD_PARSED"
        else:
            status = "NEEDS_CLARIFICATION" if (questions and not already_clarified) else "FAILED"

        new_turn = (turn + 1) if status == "NEEDS_CLARIFICATION" else turn

        return {
            "workload_spec": spec,
            "clarification_questions": questions if status == "NEEDS_CLARIFICATION" else [],
            "clarification_call": clarification_call.model_dump() if clarification_call and hasattr(clarification_call, "model_dump") else clarification_call,
            "assumptions": assumptions,
            "execution_mode": mode.value,
            "errors": errors,
            "provenance": provenance,
            "workflow_status": status,
            "clarification_turn": new_turn,
        }

    def _generate_candidates_node(self, state: AgentWorkflowState) -> Dict[str, Any]:
        include_async = state.get("include_async", True)
        include_unsupported = state.get("include_unsupported", False)
        
        candidates_raw, val_meta = self.agent.generate_and_validate_candidates(
            include_async=include_async,
            include_unsupported=include_unsupported,
        )

        errors = list(state.get("errors", []))
        if not val_meta.get("valid", True):
            errors.extend(val_meta.get("errors", []))
            status = "FAILED"
        else:
            status = "CANDIDATES_GENERATED"

        # Initialize Simulation SDK Workspace and link experiments
        sdk = get_simulation_sdk()
        workload = state.get("workload_spec")
        app_domain = workload.app_type if workload else "general"
        ws_res = sdk.create_workspace(
            name=f"Workspace: {app_domain}",
            intent_summary=state.get("request_text", ""),
        )
        workspace_id = ws_res.get("workspace_id")
        sdk_exp_ids: List[str] = []

        if val_meta.get("valid", True) and workspace_id:
            for cand in candidates_raw:
                try:
                    exp_res = sdk.create_experiment(workspace_id=workspace_id, label=cand.id)
                    exp_id = exp_res["experiment_id"]
                    topo = TopologyGraph.from_architecture_graph(cand)
                    sdk.define_topology(experiment_id=exp_id, topology_data=topo.model_dump())
                    if workload:
                        sdk.define_workload(experiment_id=exp_id, workload_data=workload.model_dump())
                    sdk_exp_ids.append(exp_id)
                except Exception as e:
                    logger.warning(f"Failed to register SDK experiment for candidate {cand.id}: {e}")

        return {
            "candidate_architectures": candidates_raw,
            "validation_results": val_meta,
            "errors": errors,
            "workflow_status": status,
            "sdk_workspace_id": workspace_id,
            "sdk_experiments": sdk_exp_ids,
        }

    def _check_models_node(self, state: AgentWorkflowState) -> Dict[str, Any]:
        candidates = state.get("candidate_architectures", [])
        workload = state.get("workload_spec")
        if not workload or not candidates:
            return {"workflow_status": "FAILED", "errors": ["Missing candidates or workload for model checking"]}

        res = check_component_models.invoke({
            "candidates_data": [c.model_dump() for c in candidates],
            "workload_data": workload.model_dump(),
            "registry": self.registry,
        })

        missing = res.get("missing_models", [])
        status = "MODELS_CHECKED" if not missing else ("BENCHMARKING" if state.get("auto_benchmark_missing", True) else "UNRESOLVED")

        return {
            "missing_models": missing,
            "workflow_status": status,
        }

    def _benchmark_and_train_node(self, state: AgentWorkflowState) -> Dict[str, Any]:
        workload = state.get("workload_spec")
        missing = state.get("missing_models", [])
        force_syn = state.get("force_synthetic", True)
        seed = state.get("random_seed", 42)

        benchmark_results = []
        model_fit_results = []
        provenance = dict(state.get("provenance", {}))
        errors = list(state.get("errors", []))

        for model_key in missing:
            comp_name, version = model_key.split(":", 1) if ":" in model_key else (model_key, "latest")
            # 1. Run controlled benchmark tool
            bench_res = run_benchmark.invoke({
                "component_name": comp_name,
                "version": version,
                "workload_data": workload.model_dump(),
                "budget_runs": 6,
                "force_synthetic": force_syn,
                "seed": seed,
                "registry": self.registry,
            })
            benchmark_results.append(bench_res)
            provenance[f"benchmark_{comp_name}"] = bench_res.get("provenance", "synthetic")

            if not bench_res.get("success", False):
                errors.append(f"Benchmarking failed for {comp_name}: {bench_res.get('error')}")
                continue

            # 2. Fit and validate model tool
            fit_res = fit_and_validate_model.invoke({
                "component_name": comp_name,
                "version": version,
                "experiments_data": bench_res.get("experiments", []),
                "registry": self.registry,
            })
            model_fit_results.append(fit_res)
            provenance[f"model_{comp_name}"] = "model-predicted"

            if not fit_res.get("is_validated", False):
                errors.append(f"Model validation threshold not met for {comp_name}")

        status = "BENCHMARK_COMPLETED" if not errors else "UNRESOLVED"

        return {
            "benchmark_results": benchmark_results,
            "model_fit_results": model_fit_results,
            "errors": errors,
            "provenance": provenance,
            "workflow_status": status,
        }

    def _simulate_node(self, state: AgentWorkflowState) -> Dict[str, Any]:
        candidates = state.get("candidate_architectures", [])
        workload = state.get("workload_spec")
        duration = state.get("simulation_duration_seconds", 5.0)
        seed = state.get("random_seed", 42)
        sdk_exp_ids = state.get("sdk_experiments", [])
        sdk = get_simulation_sdk()

        sim_results: List[SimulationResult] = []
        provenance = dict(state.get("provenance", {}))
        provenance["simulation"] = "simulated"

        # Simulate candidates whose required models are all registered
        for idx, c in enumerate(candidates):
            all_models_present = all(
                self.registry.get_model(*(m.split(":", 1) if ":" in m else (m, "latest"))) is not None
                for m in c.required_models
            )
            if all_models_present:
                sim_res = simulate_architecture.invoke({
                    "architecture_data": c.model_dump(),
                    "workload_data": workload.model_dump(),
                    "duration_seconds": duration,
                    "random_seed": seed,
                    "registry": self.registry,
                })
                if sim_res.get("success", False):
                    res_obj = SimulationResult.model_validate(sim_res["result"])
                    sim_results.append(res_obj)
                    # Sync into corresponding SDK experiment
                    if idx < len(sdk_exp_ids):
                        exp_id = sdk_exp_ids[idx]
                        try:
                            exp = sdk.store.get_experiment(exp_id)
                            if exp:
                                exp.results = res_obj
                                exp.status = ExperimentStatus.COMPLETED
                                exp.simulation_duration_seconds = duration
                                exp.random_seed = seed
                                sdk.store.save_experiment(exp)
                        except Exception as e:
                            logger.warning(f"Could not sync SDK experiment {exp_id}: {e}")

        return {
            "simulation_results": sim_results,
            "provenance": provenance,
            "workflow_status": "SIMULATED",
        }

    def _evaluate_and_recommend_node(self, state: AgentWorkflowState) -> Dict[str, Any]:
        workload = state.get("workload_spec")
        sim_results = state.get("simulation_results", [])

        if not sim_results:
            return {
                "workflow_status": "UNRESOLVED",
                "errors": ["No candidates could be simulated due to missing models or validation failures"],
            }

        eval_res = evaluate_candidates.invoke({
            "workload_data": workload.model_dump(),
            "simulation_results_data": [s.model_dump() for s in sim_results],
            "candidates_data": [c.model_dump() for c in (state.get("candidate_architectures") or [])],
        })

        if eval_res.get("success", False):
            rec = RecommendationResult.model_validate(eval_res["recommendation"])
            status = "RECOMMENDED"
        else:
            rec = None
            status = "FAILED"

        provenance = dict(state.get("provenance", {}))
        provenance["recommendation"] = "model-predicted"

        # If multiple experiments were simulated, perform SDK comparative trade-off analysis
        sdk_exp_ids = state.get("sdk_experiments", [])
        if len(sim_results) > 1 and sdk_exp_ids:
            try:
                sdk = get_simulation_sdk()
                completed_ids = [
                    eid for eid in sdk_exp_ids
                    if sdk.store.get_experiment(eid) and sdk.store.get_experiment(eid).status == ExperimentStatus.COMPLETED
                ]
                if len(completed_ids) >= 2:
                    comparison = sdk.compare_experiments(completed_ids, primary_metric="p95_latency_ms")
                    provenance["sdk_comparison"] = comparison
            except Exception as e:
                logger.warning(f"SDK comparison failed: {e}")

        return {
            "recommendation": rec,
            "evaluation_results": eval_res,
            "provenance": provenance,
            "workflow_status": status,
        }

    def _investigate_and_plan_node(self, state: AgentWorkflowState) -> Dict[str, Any]:
        """
        Decision node: evaluates evidence, solicits structured action proposal from planner (LLM/fallback),
        validates proposal against deterministic policy, and prepares for tool dispatch or stopping.
        """
        planner = InvestigationPlanner(provider_mgr=self.provider_mgr)
        policy = InvestigationPolicy()

        current_round = state.get("investigation_round", 0)

        # 1. Propose action via planner (LLM or heuristic fallback)
        proposal = planner.plan_next_action(state)

        # 2. Authoritative policy validation
        validation: PolicyEvaluationResult = policy.evaluate_action(proposal, state)
        decision_to_use = validation.sanitized_decision

        # 3. If policy stopped or rejected the action, record trace entry directly
        trace = list(state.get("investigation_trace", []))
        if validation.verdict in (PolicyVerdict.STOPPED, PolicyVerdict.REJECTED):
            trace_entry = InvestigationRecord(
                round=current_round + 1,
                action=str(proposal.action.value if hasattr(proposal.action, "value") else proposal.action),
                target=proposal.target,
                reason=proposal.reason,
                expected_information_gain=proposal.expected_information_gain,
                evidence_reference=proposal.evidence_reference,
                policy_verdict=validation.verdict.value,
                policy_reason=validation.reason,
                tool_invoked=None,
                tool_input={},
                tool_output={"allowed": False, "reason": validation.reason},
                duration_seconds=0.0,
                provenance="investigation_policy",
                stop_reason=decision_to_use.stop_reason or validation.reason,
            )
            trace.append(trace_entry.model_dump())

        return {
            "active_decision": decision_to_use.model_dump(),
            "investigation_trace": trace,
            "investigation_status": validation.verdict.value,
        }

    def _dispatch_investigation_tool_node(self, state: AgentWorkflowState) -> Dict[str, Any]:
        """
        Executes approved investigation action through explicit dispatcher, updates state,
        and appends execution record to investigation trace.
        """
        raw_decision = state.get("active_decision", {})
        decision = InvestigationDecision.model_validate(raw_decision)
        current_round = state.get("investigation_round", 0) + 1

        dispatcher = InvestigationDispatcher(registry=self.registry)
        updates, record = dispatcher.dispatch(decision, state, round_num=current_round)

        trace = list(state.get("investigation_trace", []))
        trace.append(record.model_dump())
        updates["investigation_trace"] = trace
        updates["investigation_round"] = current_round

        return updates

    def _route_investigation_decision(self, state: AgentWorkflowState) -> str:
        decision = state.get("active_decision", {})
        action = decision.get("action")
        status = state.get("investigation_status")

        if action in ("stop_and_recommend", "stop_inconclusive") or status in ("STOPPED", "REJECTED"):
            return "stop"
        return "execute_tool"

    def _synthesize_explanation_node(self, state: AgentWorkflowState) -> Dict[str, Any]:
        """
        Synthesizes an explainable architectural rationale and trade-off assessment
        using the configured LLM, strictly grounded in deterministic simulation evidence.
        Falls back seamlessly to deterministic template rationale when offline.
        """
        rec = state.get("recommendation")
        workload = state.get("workload_spec")
        sim_results = state.get("simulation_results", [])
        status = state.get("workflow_status")

        if rec is None or status in ("FAILED", "UNRESOLVED") or workload is None:
            return {}

        synthesizer = RecommendationSynthesizer(provider_mgr=self.provider_mgr)
        updated_rec, exp_mode = synthesizer.synthesize(
            workload=workload,
            sim_results=sim_results,
            recommendation=rec,
            provenance=state.get("provenance", {}),
            raw_prompt=state.get("request_text", ""),
            investigation_trace=state.get("investigation_trace", []),
        )

        provenance = dict(state.get("provenance", {}))
        provenance["recommendation_explanation"] = "llm_synthesized" if exp_mode == ExecutionMode.LLM else "deterministic_template"

        return {
            "recommendation": updated_rec,
            "executive_summary": updated_rec.executive_summary,
            "structured_explanation": updated_rec.structured_explanation,
            "explanation_source": updated_rec.explanation_source,
            "provenance": provenance,
        }

    # --- Routing Conditions ---

    def _route_after_parse(self, state: AgentWorkflowState) -> str:
        if state.get("clarification_questions") and state.get("workload_spec") is None:
            return "clarification"
        if state.get("errors"):
            return "failed"
        return "proceed"

    def _route_after_candidates(self, state: AgentWorkflowState) -> str:
        if not state.get("candidate_architectures") or state.get("workflow_status") == "FAILED":
            return "failed"
        return "proceed"

    def _route_after_check_models(self, state: AgentWorkflowState) -> str:
        missing = state.get("missing_models", [])
        if not missing:
            return "simulate"
        if state.get("auto_benchmark_missing", True):
            return "benchmark"
        return "unresolved"

    def _route_after_benchmark(self, state: AgentWorkflowState) -> str:
        if state.get("workflow_status") == "UNRESOLVED" or state.get("errors"):
            return "unresolved"
        return "simulate"

    # --- Top-Level Runner ---

    def run(
        self,
        request_text: str,
        auto_benchmark_missing: bool = True,
        force_synthetic: bool = True,
        simulation_duration_seconds: float = 5.0,
        random_seed: int = 42,
        include_async: bool = True,
        include_unsupported: bool = False,
        max_investigation_rounds: int = 3,
        investigation_budget_seconds: float = 60.0,
        clarification_turn: int = 0,
        budget_usd: Optional[float] = None,
        budget_is_hard: Optional[bool] = None,
        optimization_profile: Optional[str] = None,
    ) -> AgentWorkflowState:
        """
        Executes the compiled LangGraph workflow from start to finish.
        """
        initial_state: AgentWorkflowState = {
            "request_text": request_text,
            "clarification_turn": clarification_turn,
            "budget_usd": budget_usd,
            "budget_is_hard": budget_is_hard,
            "optimization_profile": optimization_profile,
            "sdk_workspace_id": None,
            "sdk_experiments": [],
            "auto_benchmark_missing": auto_benchmark_missing,
            "force_synthetic": force_synthetic,
            "simulation_duration_seconds": simulation_duration_seconds,
            "random_seed": random_seed,
            "include_async": include_async,
            "include_unsupported": include_unsupported,
            "workload_spec": None,
            "clarification_questions": [],
            "assumptions": [],
            "candidate_architectures": [],
            "validation_results": {},
            "missing_models": [],
            "benchmark_results": [],
            "model_fit_results": [],
            "simulation_results": [],
            "evaluation_results": None,
            "recommendation": None,
            "provenance": {},
            "errors": [],
            "executive_summary": "",
            "structured_explanation": None,
            "explanation_source": "deterministic",
            "workflow_status": "INITIALIZED",
            "execution_mode": self.provider_mgr.get_execution_mode().value,
            "investigation_round": 0,
            "max_investigation_rounds": max_investigation_rounds,
            "investigation_trace": [],
            "investigation_budget_seconds": investigation_budget_seconds,
            "investigation_budget_spent": 0.0,
            "benchmark_proposals": [],
            "active_decision": None,
            "investigation_status": "PENDING",
        }

        final_state = self.graph.invoke(initial_state)
        return final_state


# Backward compatibility alias
AADSOrchestrator = ORBITOrchestrator
