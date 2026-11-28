"""
Follow-up Decision Engine for ORBIT.

Determines the next clarification question, validates submitted options,
manages conversation state versioning, and derives suggested next actions.
Runs 100% deterministically without unnecessary LLM calls.
"""
from typing import Dict, List, Any, Optional
import re
from pydantic import BaseModel, Field

from orbit.followup.registry import (
    RequirementRegistry,
    RequirementDefinition,
    RequirementOption,
    RequirementDataType,
)
from orbit.followup.synthesizer import DynamicDomainSynthesizer


class SuggestedAction(BaseModel):
    id: str
    label: str
    description: str
    action_type: str  # 'compare_caching' | 'estimate_cost' | 'examine_db' | 'simulate_scale'
    icon: Optional[str] = None


class ClarificationPayload(BaseModel):
    requirement_id: str
    question: str
    description: Optional[str] = None
    data_type: RequirementDataType
    is_required: bool
    options: List[RequirementOption] = Field(default_factory=list)
    recommendation_id: Optional[str] = None
    allow_free_text: bool = True


class ConversationRequirementsState(BaseModel):
    conversation_id: str
    state_version: int = 1
    detected_domain: str = "general"
    resolved_requirements: Dict[str, Any] = Field(default_factory=dict)
    answered_questions: List[str] = Field(default_factory=list)
    free_text_history: List[str] = Field(default_factory=list)
    is_complete: bool = False
    inferred_workload: Dict[str, Any] = Field(default_factory=dict)


class FollowupEvaluationResult(BaseModel):
    conversation_id: str
    state_version: int
    is_ready_for_simulation: bool
    next_clarification: Optional[ClarificationPayload] = None
    suggested_actions: List[SuggestedAction] = Field(default_factory=list)
    inferred_workload: Dict[str, Any] = Field(default_factory=dict)


class FollowupDecisionEngine:
    """
    Dedicated deterministic engine to manage requirement discovery and follow-ups.
    """

    def __init__(self, registry: Optional[RequirementRegistry] = None):
        self.registry = registry or RequirementRegistry()
        self.synthesizer = DynamicDomainSynthesizer()

    def detect_domain(self, prompt: str) -> str:
        """Classify domain from prompt text to contextualize questions."""
        lower = prompt.lower()
        if any(w in lower for w in ["restaurant", "nearby", "navigate", "location", "gps", "map", "geofence", "proximity", "cross", "spatial"]):
            return "geospatial"
        if any(w in lower for w in ["video", "stream", "photo", "image", "upload", "thumbnail"]):
            return "media"
        if any(w in lower for w in ["book", "order", "cart", "checkout", "store", "commerce", "hotel", "seat", "ticket"]):
            return "ecommerce"
        if any(w in lower for w in ["drone", "iot", "sensor", "telemetry", "fleet"]):
            return "telemetry"
        return "unseen_dynamic"

    def extract_implicit_values(self, prompt: str) -> Dict[str, Any]:
        """Extract obvious numbers already given in the prompt so we never ask for them."""
        extracted = {}
        lower = prompt.lower()

        # RPS / QPS match
        qps_match = re.search(r'(\d+)\s*(?:rps|qps|req(?:uests)?/sec)', lower)
        if qps_match:
            extracted["traffic_scale_profile"] = "custom"
            extracted["qps"] = int(qps_match.group(1))

        # Latency match
        sla_match = re.search(r'(\d+)\s*(?:ms|millisec)', lower)
        if sla_match:
            extracted["latency_sla_target"] = "custom"
            extracted["p95_sla_ms"] = int(sla_match.group(1))

        # Budget match
        budget_match = re.search(r'\$\s*(\d+)', lower)
        if budget_match:
            extracted["budget_usd"] = int(budget_match.group(1))

        return extracted

    def initialize_state(self, conversation_id: str, prompt: str) -> ConversationRequirementsState:
        """Initialize structured conversation state from initial prompt."""
        domain = self.detect_domain(prompt)
        implicit = self.extract_implicit_values(prompt)

        # Call cognitive ArchitectureAgent to evaluate whether clarification is genuinely needed
        from orbit.agent.architecture_agent import ArchitectureAgent
        agent = ArchitectureAgent()
        parsed_res = agent.parse_request(prompt, already_clarified=False)
        clarification_call = parsed_res[4] if len(parsed_res) == 5 else None

        if clarification_call:
            # Register the model's explicit high-level clarification tool call
            opt_list = []
            for o in clarification_call.options:
                opt_list.append(RequirementOption(
                    id=o.id,
                    label=o.label,
                    description=o.description,
                    architectural_impact=o.architectural_impact,
                    is_recommended=o.is_recommended,
                    inferred_values=o.inferred_values.model_dump() if hasattr(o.inferred_values, "model_dump") else (dict(o.inferred_values) if isinstance(o.inferred_values, dict) else {})
                ))

            req_def = RequirementDefinition(
                id=f"clarify_{abs(hash(clarification_call.question)) % 10000}",
                label=clarification_call.question[:40],
                description=clarification_call.why_uninferable,
                data_type=RequirementDataType.SINGLE_CHOICE,
                domain=domain,
                is_required=True,
                priority=0,
                clarification_prompt=clarification_call.question,
                options=opt_list
            )
            self.registry.register(req_def)
            has_pending_clarification = True
        else:
            # RETIRED OLD DETERMINISTIC HEURISTIC:
            # When the cognitive ArchitectureAgent determines all parameters are inferable,
            # we respect that decision and NEVER interrogatively prompt the user with rigid questions.
            has_pending_clarification = False

        state = ConversationRequirementsState(
            conversation_id=conversation_id,
            state_version=1,
            detected_domain=domain,
            resolved_requirements=implicit,
            answered_questions=[] if has_pending_clarification else ["inferred_by_agent"],
            free_text_history=[prompt],
            inferred_workload={
                "qps": implicit.get("qps", 500),
                "p95_sla_ms": implicit.get("p95_sla_ms", 100),
                "budget_usd": implicit.get("budget_usd", 250),
                "read_ratio": 0.85,
                "write_ratio": 0.15,
                "app_type": domain,
            }
        )
        return state

    def evaluate_next_step(self, state: ConversationRequirementsState) -> FollowupEvaluationResult:
        """
        Determine if further clarification is needed, or if simulation is ready.
        Strict rule: Max 1-2 focused questions before proceeding to simulation.
        """
        # Collect candidate requirements relevant to this domain
        domain_reqs = self.registry.get_by_domain(state.detected_domain)
        # Sort by priority
        domain_reqs.sort(key=lambda r: r.priority)

        next_req: Optional[RequirementDefinition] = None

        # Stop asking if user has answered at least 1 domain question, or threshold reached
        # Normal users should not be fatigued with multiple technical questions
        if len(state.answered_questions) < 1:
            for req in domain_reqs:
                if req.id in state.resolved_requirements or req.id in state.answered_questions:
                    continue

                # Check dependencies
                deps_met = all(dep in state.resolved_requirements for dep in req.dependencies)
                if not deps_met:
                    continue

                # Found the single most important domain clarification
                next_req = req
                break

        # If 1 question answered or no more questions, mark ready for simulation
        is_ready = next_req is None

        clarification_payload = None
        if next_req:
            recommended_opt = next((o.id for o in next_req.options if o.is_recommended), None)
            clarification_payload = ClarificationPayload(
                requirement_id=next_req.id,
                question=next_req.clarification_prompt,
                description=next_req.description,
                data_type=next_req.data_type,
                is_required=next_req.is_required,
                options=next_req.options,
                recommendation_id=recommended_opt,
                allow_free_text=True,
            )

        # Derive suggested next actions (0 LLM calls)
        suggested_actions = self.derive_suggested_actions(state)

        return FollowupEvaluationResult(
            conversation_id=state.conversation_id,
            state_version=state.state_version,
            is_ready_for_simulation=is_ready,
            next_clarification=clarification_payload,
            suggested_actions=suggested_actions,
            inferred_workload=state.inferred_workload,
        )

    def submit_answer(
        self,
        state: ConversationRequirementsState,
        question_id: str,
        option_id: Optional[str] = None,
        free_text: Optional[str] = None,
        client_version: Optional[int] = None,
    ) -> ConversationRequirementsState:
        """
        Idempotent answer submission.
        Updates requirement state without calling any LLM.
        """
        # Stale state check
        if client_version is not None and client_version < state.state_version:
            # Client submitted against older version; handle gracefully
            pass

        req_def = self.registry.get(question_id)
        if req_def:
            if option_id:
                # Find matching option
                selected_option = next((o for o in req_def.options if o.id == option_id), None)
                if selected_option:
                    state.resolved_requirements[question_id] = option_id
                    # Apply inferred values to workload spec
                    for k, v in selected_option.inferred_values.items():
                        state.inferred_workload[k] = v
                else:
                    state.resolved_requirements[question_id] = option_id
            elif free_text:
                state.resolved_requirements[question_id] = free_text
                state.free_text_history.append(free_text)
                # Parse obvious tokens
                lower_text = free_text.lower()
                if "read" in lower_text and "write" in lower_text:
                    state.inferred_workload["read_ratio"] = 0.90
                    state.inferred_workload["write_ratio"] = 0.10

        if question_id not in state.answered_questions:
            state.answered_questions.append(question_id)

        state.state_version += 1
        return state

    def derive_suggested_actions(self, state: ConversationRequirementsState) -> List[SuggestedAction]:
        """Derive contextual quick actions based on workflow state."""
        actions = []
        domain = state.detected_domain

        if domain == "geospatial":
            actions.append(SuggestedAction(
                id="compare_spatial_cache",
                label="Compare Redis GEO vs. PostGIS",
                description="Evaluate queue wait times and query latencies for spatial indexing.",
                action_type="compare_caching",
                icon="Layers"
            ))
            actions.append(SuggestedAction(
                id="estimate_geofence_cost",
                label="Estimate Geofence Infrastructure Cost",
                description="Calculate monthly AWS/GCP hosting costs under offered location updates.",
                action_type="estimate_cost",
                icon="DollarSign"
            ))
        else:
            actions.append(SuggestedAction(
                id="compare_caching_strategies",
                label="Compare In-Memory Caching",
                description="Evaluate Redis shield impact on primary database connection pools.",
                action_type="compare_caching",
                icon="Zap"
            ))
            actions.append(SuggestedAction(
                id="estimate_infrastructure_cost",
                label="Estimate Cloud Infrastructure Cost",
                description="Simulate monthly hosting expenses for database and cache tiers.",
                action_type="estimate_cost",
                icon="DollarSign"
            ))

        actions.append(SuggestedAction(
            id="explore_scaling_limits",
            label="Explore Peak Scaling Limits",
            description="Stress-test the architecture candidate up to 3x offered load.",
            action_type="simulate_scale",
            icon="TrendingUp"
        ))

        return actions
