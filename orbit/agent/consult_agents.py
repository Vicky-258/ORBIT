"""
Three-Agent Consultant Pipeline for ORBIT:
1. ContextIntentAgent (role="context"): tracks conversation state, user constraints,
   target candidate, and whether a SimPy/benchmark run is needed.
2. SimulationEvidenceAgent (deterministic, 0 LLM tokens): executes SimPy / ComponentRegistry
   tools and packages grounded metrics + determinism provenance into EvidencePacket.
3. ArchitectResponderAgent (role="responder"): synthesizes a clear, plain-English answer
   strictly from EvidencePacket with zero tool-calling distraction.
"""
import json
import logging
import re
from typing import Any, Dict, List, Literal, Optional, Tuple
from pydantic import BaseModel, Field
from langchain_core.messages import SystemMessage, HumanMessage, AIMessage

from orbit.agent.provider import LLMProviderManager
from orbit.agent.consultant_tools import ConsultantToolSuite

logger = logging.getLogger("orbit.agent.consult_agents")


class ConsultPlan(BaseModel):
    intent: Literal[
        "explain_current",
        "compare_candidates",
        "stress_test",
        "benchmark_component",
        "custom_topology",
        "switch_architecture",
        "general_doubt",
    ] = Field(default="general_doubt", description="Primary user intent for this turn")
    resolved_question: str = Field(description="Self-contained question with pronouns/references resolved")
    target_architecture_id: Optional[str] = Field(
        default=None,
        description="Candidate ID being asked about (e.g. arch_a_simple, arch_b_cached, arch_c_async)",
    )
    preferred_architecture_id: Optional[str] = Field(
        default=None,
        description="Set ONLY if the user explicitly asks to switch or pick the fastest/cheapest/simplest option",
    )
    needs_simulation: bool = Field(
        default=False,
        description="True if a new SimPy stress test or component benchmark should run",
    )
    stress_multiplier: Optional[float] = Field(default=None, description="Traffic multiplier e.g. 2.0 or 3.0")
    target_qps: Optional[float] = Field(default=None, description="Explicit target RPS/QPS if specified")
    target_read_ratio: Optional[float] = Field(default=None, description="Explicit read ratio 0.0-1.0 if specified")
    target_sla_ms: Optional[float] = Field(default=None, description="Explicit p95 SLA in ms if specified")
    component_name: Optional[str] = Field(default=None, description="Component to benchmark/check e.g. mongodb, kafka, redis")
    component_version: Optional[str] = Field(default="latest", description="Component version if stated")
    user_constraints: List[str] = Field(
        default_factory=list,
        description="Key domain/geo/budget constraints from the user (e.g. '10 big cities in same country')",
    )


class EvidencePacket(BaseModel):
    active_architecture: Dict[str, Any]
    target_architecture: Optional[Dict[str, Any]] = None
    all_candidates: List[Dict[str, Any]] = Field(default_factory=list)
    tool_traces: List[Dict[str, Any]] = Field(default_factory=list)
    updated_simulation: Optional[Dict[str, Any]] = None
    recommended_architecture_id: Optional[str] = None
    execution_determinism: str = "STATIC_DECISION_CONTEXT"
    limitations: List[str] = Field(default_factory=list)


CONTEXT_SYSTEM_PROMPT = """You are ORBIT's Context & Intent Agent.
Your ONLY job is to classify the user's message in the context of the active architecture decision and output valid JSON matching ConsultPlan.
Rules:
1. Resolve pronouns ("it", "that", "why not C", "what if traffic doubles") into a clear `resolved_question`.
2. If the user asks about a specific candidate (e.g. "Why not architecture C", "Compare with A"), set `target_architecture_id` to its exact `id` from the candidates list and `intent="compare_candidates"`.
3. If the user asks to switch or asks for the fastest/cheapest/simplest option ("I want the fastest among them", "switch to C"), set `intent="switch_architecture"` and `preferred_architecture_id` to the matching candidate `id`.
4. If the user asks about traffic spikes, doubling/tripling RPS, or new load ("What if traffic spikes 3x?", "2000 RPS"), set `intent="stress_test"`, `needs_simulation=True`, and `stress_multiplier` / `target_qps`.
5. If the user asks about a specific technology/database/queue ("what about MongoDB", "can we use Kafka"), set `intent="benchmark_component"`, `needs_simulation=True`, and `component_name`.
6. Capture any new real-world constraints the user adds (e.g. "around 10 big cities in the same country", "budget doesn't matter") in `user_constraints`.
Return ONLY valid JSON matching ConsultPlan."""


RESPONDER_SYSTEM_PROMPT = """You are ORBIT's Systems Architect telemetry responder.

COMMUNICATION RULES:
- Lead with a direct, quantitative answer in the first 1-2 sentences (e.g., "86% cache hit rate offloads ~430 RPS from PostgreSQL, holding p95 at 7.6 ms").
- No coffee-shop analogies, emojis, fluff, or conversational sign-offs (do NOT write "Feel free to ask any questions below!").
- Keep responses terse and scannable: 2-4 crisp bullet points or a compact Markdown table (~150-300 words unless asked for a deep dive).
- GROUNDING RULE: Cite ONLY numbers, latencies, costs, provenance tags, and topologies present in the EvidencePacket below. Never invent Redis/caching if the architecture is direct API -> PostgreSQL.
- If `tool_traces` shows a live SimPy stress test or custom topology swap just ran, highlight the exact before/after metrics and provenance tag.
- If `execution_determinism` is `LOCAL_HOST_DEPENDENT`, briefly note that Docker benchmark timings vary with local CPU load, whereas SimPy numbers use deterministic virtual time.
- If `limitations` is non-empty, disclose them explicitly without guessing missing numbers."""


class ContextIntentAgent:
    """Agent 1: Resolves conversation state, constraints, and simulation/switch intent."""

    @staticmethod
    def _compact_candidates(candidates: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        compact = []
        for c in candidates or []:
            m = c.get("metrics") or {}
            cid = c.get("id")
            cname = str(c.get("name") or "")
            if not cid:
                nl = cname.lower()
                if "architecture a" in nl or "simple" in nl:
                    cid = "arch_a_simple"
                elif "architecture b" in nl or "cached" in nl:
                    cid = "arch_b_cached"
                elif "architecture c" in nl or "async" in nl:
                    cid = "arch_c_async"
            p95_val = (
                m.get("p95_latency_ms")
                if m.get("p95_latency_ms") is not None
                else (c.get("p95_latency_ms") if c.get("p95_latency_ms") is not None else c.get("p95"))
            )
            cost_val = (
                m.get("cost_usd_month")
                if m.get("cost_usd_month") is not None
                else (
                    c.get("estimated_monthly_cost_usd")
                    if c.get("estimated_monthly_cost_usd") is not None
                    else (c.get("cost_usd_month") if c.get("cost_usd_month") is not None else c.get("cost"))
                )
            )
            tp_val = (
                m.get("throughput_achieved_rps")
                if m.get("throughput_achieved_rps") is not None
                else (c.get("throughput_achieved_rps") if c.get("throughput_achieved_rps") is not None else c.get("throughput"))
            )
            compact.append(
                {
                    "id": cid,
                    "name": cname,
                    "topology": c.get("topology"),
                    "p95_ms": p95_val,
                    "ack_p95_ms": c.get("ack_p95_latency_ms"),
                    "completion_p95_ms": c.get("completion_p95_latency_ms"),
                    "throughput_rps": tp_val,
                    "cost_usd": cost_val,
                    "overall_score": c.get("overall_score"),
                    "cost_score": c.get("cost_score"),
                    "latency_score": c.get("latency_score"),
                    "headroom_score": c.get("headroom_score"),
                    "complexity_score": c.get("complexity_score"),
                    "is_pareto_dominated": c.get("is_pareto_dominated"),
                    "rejection_reason": c.get("rejection_reason") or c.get("reason"),
                }
            )
        return compact

    @staticmethod
    def fallback_plan(question: str, decision_context: Dict[str, Any]) -> ConsultPlan:
        q = (question or "").strip()
        ql = q.lower()
        candidates = ContextIntentAgent._compact_candidates(decision_context.get("candidates") or [])

        # Detect target candidate reference ("architecture c", "arch a", "option b")
        target_id = None
        for c in candidates:
            cid = str(c.get("id") or "")
            cname = str(c.get("name") or "").lower()
            letter = ""
            if "_a_" in cid or "architecture a" in cname:
                letter = "a"
            elif "_b_" in cid or "architecture b" in cname:
                letter = "b"
            elif "_c_" in cid or "architecture c" in cname:
                letter = "c"
            if letter and re.search(rf"\b(?:arch(?:itecture)?|option)\s+{letter}\b", ql):
                target_id = cid
                break

        # Detect switch / preference intent
        preferred_id = None
        if any(k in ql for k in ("fastest", "lowest latency", "most speed", "quickest")):
            valid = [c for c in candidates if c.get("p95_ms") is not None]
            if valid:
                preferred_id = min(valid, key=lambda x: float(x["p95_ms"]))["id"]
        elif any(k in ql for k in ("cheapest", "lowest cost", "most affordable")):
            valid = [c for c in candidates if c.get("cost_usd") is not None]
            if valid:
                preferred_id = min(valid, key=lambda x: float(x["cost_usd"]))["id"]
        elif target_id and any(k in ql for k in ("switch", "use ", "pick ", "choose ", "go with")):
            preferred_id = target_id

        # Detect stress multiplier / target QPS
        mult = None
        target_qps = None
        m_mult = re.search(r"(\d+(?:\.\d+)?)\s*x\b", ql)
        if m_mult:
            mult = float(m_mult.group(1))
        elif "double" in ql or "doubles" in ql:
            mult = 2.0
        elif "triple" in ql or "triples" in ql:
            mult = 3.0

        m_qps = re.search(r"(\d+(?:\.\d+)?)\s*(?:rps|qps|req/s)", ql)
        if m_qps:
            target_qps = float(m_qps.group(1))

        # Detect component swap / custom stack requests
        from orbit.catalog.component_profiles import resolve_component_profile
        comp_name = None
        for comp in ("mongodb", "mongo", "kafka", "rabbitmq", "memcached", "redis", "postgres", "postgresql", "cdn", "elasticsearch", "opensearch", "s3", "replica", "dynamodb"):
            if re.search(rf"\b{comp}\b", ql):
                prof = resolve_component_profile(comp)
                comp_name = prof.profile_id if prof else comp
                break

        is_swap_or_custom = bool(
            comp_name
            and any(k in ql for k in ("swap", "replace", "add ", "put ", "with a ", "instead of", "custom stack", "try adding"))
        )
        needs_sim = bool(mult or target_qps or ("spike" in ql and "traffic" in ql) or ("stress" in ql) or is_swap_or_custom)
        intent: str = "general_doubt"
        if preferred_id:
            intent = "switch_architecture"
        elif is_swap_or_custom:
            intent = "custom_topology"
        elif needs_sim:
            intent = "stress_test"
        elif comp_name and any(k in ql for k in ("benchmark", "what about", "use ", "test", "switch", "try", "can we")):
            intent = "benchmark_component"
            needs_sim = True
        elif target_id or any(k in ql for k in ("why not", "compare", "vs", "versus", "alternative")):
            intent = "compare_candidates"

        constraints = []
        if re.search(r"\b\d+\s+(?:big\s+)?cities\b", ql) or "same country" in ql:
            constraints.append(q)

        return ConsultPlan(
            intent=intent,  # type: ignore[arg-type]
            resolved_question=q,
            target_architecture_id=target_id,
            preferred_architecture_id=preferred_id,
            needs_simulation=needs_sim,
            stress_multiplier=mult,
            target_qps=target_qps,
            component_name=comp_name,
            user_constraints=constraints,
        )

    def plan(
        self,
        question: str,
        history: List[Dict[str, str]],
        decision_context: Dict[str, Any],
        provider_mgr: LLMProviderManager,
    ) -> Tuple[ConsultPlan, Dict[str, Any]]:
        if not provider_mgr.is_llm_available():
            return self.fallback_plan(question, decision_context), {"mode": "deterministic"}

        candidates = self._compact_candidates(decision_context.get("candidates") or [])
        workload = decision_context.get("workload") or {}
        compact_ctx = {
            "winning_name": decision_context.get("winning_name"),
            "topology": decision_context.get("topology"),
            "qps": workload.get("qps") or workload.get("request_rate_rps") or 500,
            "p95_sla_ms": workload.get("p95_sla_ms") or workload.get("p95_latency_target_ms") or 100,
            "candidates": candidates,
            "recent_history": [
                {"role": t.get("role") or t.get("sender"), "content": str(t.get("content", ""))[:220]}
                for t in (history or [])[-4:]
            ],
        }
        messages = [
            SystemMessage(content=CONTEXT_SYSTEM_PROMPT),
            HumanMessage(
                content=f"Active Context:\n{json.dumps(compact_ctx, default=str)}\n\nLatest User Message:\n{question}"
            ),
        ]
        if not isinstance(provider_mgr, LLMProviderManager):
            model = provider_mgr.get_chat_model(task="extraction") if hasattr(provider_mgr, "get_chat_model") else None
            if model is None:
                return self.fallback_plan(question, decision_context), {"mode": "deterministic"}
            try:
                structured = model.with_structured_output(ConsultPlan, method="json_mode")
                parsed = structured.invoke(messages)
                if isinstance(parsed, ConsultPlan):
                    return parsed, {"mode": "mock_llm"}
            except Exception:
                pass
            return self.fallback_plan(question, decision_context), {"mode": "deterministic_fallback"}

        parsed, meta = provider_mgr.invoke_structured_with_fallback(
            ConsultPlan,
            messages,
            role="context",
            method="json_mode",
            max_tokens=512,
        )
        if isinstance(parsed, ConsultPlan):
            return parsed, meta
        return self.fallback_plan(question, decision_context), {**meta, "mode": "deterministic_fallback"}


class SimulationEvidenceAgent:
    """Agent 2: Deterministic Python/SimPy execution (0 LLM tokens)."""

    def execute(
        self,
        plan: ConsultPlan,
        decision_context: Dict[str, Any],
        tool_suite: ConsultantToolSuite,
    ) -> EvidencePacket:
        workload = decision_context.get("workload") or {}
        metrics = decision_context.get("metrics") or {}
        candidates = ContextIntentAgent._compact_candidates(decision_context.get("candidates") or [])

        base_qps = float(workload.get("qps") or workload.get("request_rate_rps") or 500.0)
        base_rr = float(workload.get("read_ratio") if workload.get("read_ratio") is not None else 0.85)
        base_sla = float(workload.get("p95_sla_ms") or workload.get("p95_latency_target_ms") or 100.0)
        base_budget = float(workload.get("budget_usd") or workload.get("max_monthly_budget_usd") or 250.0)

        active_arch = {
            "name": decision_context.get("winning_name") or "Recommended Architecture",
            "topology": decision_context.get("topology") or "Sync API -> PostgreSQL",
            "p95_latency_ms": metrics.get("p95_latency_ms"),
            "cost_usd_month": metrics.get("cost_usd_month") or metrics.get("estimated_monthly_cost_usd"),
            "qps": base_qps,
            "read_ratio": base_rr,
            "p95_sla_ms": base_sla,
            "budget_usd": base_budget,
        }

        target_arch = None
        if plan.target_architecture_id:
            for c in candidates:
                if c.get("id") == plan.target_architecture_id:
                    target_arch = c
                    break

        tool_traces: List[Dict[str, Any]] = []
        updated_simulation: Optional[Dict[str, Any]] = None
        determinism = "STATIC_DECISION_CONTEXT"
        limitations: List[str] = []

        if plan.needs_simulation and (plan.intent == "stress_test" or plan.stress_multiplier or plan.target_qps):
            new_qps = float(plan.target_qps or (base_qps * float(plan.stress_multiplier or 2.0)))
            new_rr = float(plan.target_read_ratio if plan.target_read_ratio is not None else base_rr)
            new_sla = float(plan.target_sla_ms if plan.target_sla_ms is not None else base_sla)
            sim_res = tool_suite.run_stress_simulation(
                qps=new_qps,
                read_ratio=new_rr,
                p95_sla_ms=new_sla,
                budget_usd=base_budget,
            )
            tool_traces.append(
                {
                    "tool": "run_stress_simulation",
                    "args": {"qps": new_qps, "read_ratio": new_rr, "p95_sla_ms": new_sla, "budget_usd": base_budget},
                    "status": sim_res.get("status", "ok"),
                    "result": sim_res,
                }
            )
            if sim_res.get("status") == "ok" or sim_res.get("candidates"):
                updated_simulation = sim_res
                determinism = "DETERMINISTIC_VIRTUAL_TIME"
        elif plan.needs_simulation and plan.intent == "custom_topology" and plan.component_name:
            from orbit.catalog.component_profiles import resolve_component_profile
            from orbit.core.schemas import ComponentType
            prof = resolve_component_profile(plan.component_name)
            if prof is not None:
                type_to_cat = {
                    ComponentType.API: "ingress",
                    ComponentType.CACHE: "cache",
                    ComponentType.DATABASE: "database",
                    ComponentType.QUEUE: "queue",
                    ComponentType.WORKER: "compute",
                    ComponentType.STORAGE: "storage",
                    ComponentType.EDGE: "edge",
                    ComponentType.SEARCH: "database",
                }
                comp_nodes = [
                    {"id": "api", "category": "ingress", "model_name": "api_service", "version": "fastapi:0.110", "cpu_cores": 2.0, "memory_mb": 1024, "concurrency_limit": 32}
                ]
                swapped_node = {
                    "id": prof.profile_id,
                    "category": type_to_cat.get(prof.category, "database"),
                    "model_name": prof.profile_id,
                    "version": prof.default_version,
                    "cpu_cores": prof.default_cpu_cores,
                    "memory_mb": prof.default_memory_mb,
                    "concurrency_limit": prof.default_concurrency,
                    "parameters": {"hit_rate": prof.default_hit_rate} if prof.default_hit_rate is not None else {},
                }
                if prof.category == ComponentType.EDGE:
                    comp_nodes = [swapped_node] + comp_nodes + [
                        {"id": "db", "category": "database", "model_name": "postgres_db", "version": "postgres:16-alpine", "cpu_cores": 2.0, "memory_mb": 2048, "concurrency_limit": 25}
                    ]
                    r_path = [prof.profile_id, "api", "db"]
                    w_path = [prof.profile_id, "api", "db"]
                elif prof.category == ComponentType.CACHE:
                    comp_nodes.append(swapped_node)
                    comp_nodes.append({"id": "db", "category": "database", "model_name": "postgres_db", "version": "postgres:16-alpine", "cpu_cores": 2.0, "memory_mb": 2048, "concurrency_limit": 25})
                    r_path = ["api", prof.profile_id, "db"]
                    w_path = ["api", "db"]
                else:
                    comp_nodes.append(swapped_node)
                    r_path = ["api", prof.profile_id]
                    w_path = ["api", prof.profile_id]

                dyn_res = tool_suite.simulate_custom_topology(
                    components=comp_nodes,
                    read_path=r_path,
                    write_path=w_path,
                    qps=base_qps,
                    read_ratio=base_rr,
                )
                dyn_res["provenance"] = prof.provenance.value
                dyn_res["swapped_component"] = prof.display_name
                tool_traces.append(
                    {
                        "tool": "simulate_custom_topology",
                        "args": {"component": prof.profile_id, "qps": base_qps, "read_ratio": base_rr},
                        "status": dyn_res.get("status", "ok"),
                        "provenance": prof.provenance.value,
                        "result": dyn_res,
                    }
                )
                if dyn_res.get("status") == "executed":
                    updated_simulation = dyn_res
                    determinism = "DETERMINISTIC_VIRTUAL_TIME"
        elif plan.needs_simulation and plan.component_name:
            bench_res = tool_suite.check_and_benchmark_component(
                component_name=plan.component_name,
                version=plan.component_version or "latest",
                qps=base_qps,
                read_ratio=base_rr,
                p95_sla_ms=base_sla,
            )
            tool_traces.append(
                {
                    "tool": "check_and_benchmark_component",
                    "args": {"component_name": plan.component_name, "qps": base_qps},
                    "status": bench_res.get("status", "ok"),
                    "result": bench_res,
                }
            )
            if bench_res.get("source") == "docker_live_benchmark":
                determinism = "LOCAL_HOST_DEPENDENT"
            elif bench_res.get("status") == "unavailable":
                limitations.append(str(bench_res.get("message") or f"{plan.component_name} live benchmark unavailable"))
            else:
                determinism = "DETERMINISTIC_VIRTUAL_TIME"

        return EvidencePacket(
            active_architecture=active_arch,
            target_architecture=target_arch,
            all_candidates=candidates,
            tool_traces=tool_traces,
            updated_simulation=updated_simulation,
            recommended_architecture_id=plan.preferred_architecture_id,
            execution_determinism=determinism,
            limitations=limitations,
        )


class ArchitectResponderAgent:
    """Agent 3: Pure grounded synthesis from EvidencePacket with zero tool distraction."""

    def respond(
        self,
        plan: ConsultPlan,
        evidence: EvidencePacket,
        history: List[Dict[str, str]],
        provider_mgr: LLMProviderManager,
        max_tokens: Optional[int] = None,
    ) -> Tuple[str, Dict[str, Any]]:
        compact_evidence = {
            "active_architecture": evidence.active_architecture,
            "target_architecture": evidence.target_architecture,
            "all_candidates": evidence.all_candidates,
            "recommended_architecture_id": evidence.recommended_architecture_id,
            "execution_determinism": evidence.execution_determinism,
            "limitations": evidence.limitations,
            "user_constraints": plan.user_constraints,
            "tool_results": [
                {
                    "tool": t.get("tool"),
                    "status": t.get("status"),
                    "summary": {
                        k: v
                        for k, v in (t.get("result") or {}).items()
                        if k in ("winner_id", "winner_name", "p95_latency_ms", "cost_usd_month", "message", "source", "candidates")
                    },
                }
                for t in evidence.tool_traces
            ],
        }

        messages: List[Any] = [
            SystemMessage(content=RESPONDER_SYSTEM_PROMPT),
        ]
        # Keep only last 4 turns to stay well within Groq's 12k TPM ceiling
        for turn in (history or [])[-4:]:
            role = turn.get("role") or turn.get("sender")
            content = str(turn.get("content") or "")[:600]
            if not content:
                continue
            if role in ("user", "human"):
                messages.append(HumanMessage(content=content))
            elif role in ("assistant", "ai", "orbit"):
                messages.append(AIMessage(content=content))

        messages.append(
            HumanMessage(
                content=(
                    f"Question (Intent={plan.intent}): {plan.resolved_question}\n\n"
                    f"Grounded EvidencePacket:\n{json.dumps(compact_evidence, default=str)}"
                )
            )
        )

        if not isinstance(provider_mgr, LLMProviderManager):
            model = provider_mgr.get_chat_model(task="reasoning") if hasattr(provider_mgr, "get_chat_model") else None
            if model is not None:
                try:
                    resp = model.invoke(messages)
                    raw_content = getattr(resp, "content", resp)
                    if not isinstance(raw_content, str) and hasattr(model, "bind_tools"):
                        bound = model.bind_tools([])
                        resp = bound.invoke(messages)
                        tool_calls = getattr(resp, "tool_calls", None) or []
                        if isinstance(tool_calls, list) and tool_calls:
                            for tc in tool_calls:
                                evidence.tool_traces.append(
                                    {
                                        "tool": tc.get("name", "unknown_tool"),
                                        "args": tc.get("args", {}),
                                        "status": "unavailable",
                                    }
                                )
                        raw_content = getattr(resp, "content", resp)
                        if isinstance(raw_content, str) and not raw_content.strip():
                            resp = bound.invoke(messages)
                            raw_content = getattr(resp, "content", resp)
                    if isinstance(raw_content, str) and raw_content.strip():
                        return raw_content.strip(), {"mode": "mock_llm"}
                except Exception:
                    pass
            return self._evidence_fallback(plan, evidence), {"mode": "evidence_fallback"}

        prose_temp = getattr(getattr(provider_mgr, "config", None), "responder_temperature", 0.4)
        reply_text, meta = provider_mgr.invoke_with_fallback(
            messages,
            role="responder",
            max_tokens=max_tokens,
            auto_continue=True,
            temperature=prose_temp,
        )
        if reply_text:
            return reply_text, meta

        # Live evidence-grounded fallback if every LLM provider failed
        return self._evidence_fallback(plan, evidence, attempts=meta.get("attempts")), {**meta, "mode": "evidence_fallback"}

    @staticmethod
    def _evidence_fallback(
        plan: ConsultPlan,
        evidence: EvidencePacket,
        attempts: Optional[List[Dict[str, Any]]] = None,
    ) -> str:
        active = evidence.active_architecture
        err_blobs = " ".join(str(a.get("error", "")) for a in (attempts or [])).lower()
        if "429" in err_blobs or "rate limit" in err_blobs or "quota" in err_blobs:
            reason_lead = "All live AI reasoning models are temporarily rate-limited right now"
        elif "503" in err_blobs or "high demand" in err_blobs or "timed out" in err_blobs:
            reason_lead = "Live AI reasoning providers are temporarily overloaded or timing out right now"
        elif attempts:
            reason_lead = "Live AI reasoning providers could not be reached right now"
        else:
            reason_lead = "Live AI reasoning is currently in deterministic fallback mode"

        prov_labels = {
            "MEASURED_BENCHMARK": "Measured",
            "SYNTHETIC_FIXTURE": "Synthetic",
            "ANALYTICAL_ESTIMATE": "Analytical est.",
            "DETERMINISTIC_VIRTUAL_TIME": "Deterministic sim",
        }
        active_short = str(active.get("name") or "Baseline").split(" — ")[0].strip()
        rows = [
            f"| Baseline ({active_short}) | {active.get('qps'):g} req/s | — | {active.get('p95_latency_ms')} ms | ${active.get('cost_usd_month')}/mo |",
        ]
        note_lines: List[str] = []

        if evidence.target_architecture:
            t = evidence.target_architecture
            is_same = (t.get("id") and t.get("id") == active.get("id")) or (
                t.get("name") and t.get("name") == active.get("name")
            )
            if not is_same:
                alt_short = str(t.get("name") or "Alt").split(" — ")[0].strip()
                rows.append(
                    f"| {alt_short} | — | — | {t.get('p95_ms')} ms | ${t.get('cost_usd')}/mo |"
                )
        if evidence.updated_simulation:
            sim = evidence.updated_simulation
            sim_qps = sim.get("effective_qps") or sim.get("qps") or sim.get("achieved_rps") or active.get("qps")
            sim_qps_fmt = f"{round(float(sim_qps))}" if sim_qps is not None else "—"
            sim_winner = sim.get("winner") or {}
            sim_p95 = sim_winner.get("p95_latency_ms") or sim.get("p95_latency_ms")
            if sim.get("tool") == "simulate_custom_topology" or sim.get("swapped_component"):
                swapped = sim.get("swapped_component") or "Custom Stack"
                raw_prov = sim.get("provenance") or evidence.execution_determinism
                prov = prov_labels.get(str(raw_prov), str(raw_prov))
                rows.append(
                    f"| Custom ({swapped}) | {sim_qps_fmt} req/s | {sim.get('p50_latency_ms')} ms | {sim_p95} ms | {prov} |"
                )
                note_lines.append(
                    "Simulated in deterministic virtual time. External hop priors (e.g., edge PoP RTT) can exceed local in-memory cache hits."
                )
            else:
                winner_short = str(sim.get("winner_name") or sim.get("winner_id") or active_short).split(" — ")[0].strip()
                rows.append(
                    f"| Stress ({winner_short}) | {sim_qps_fmt} req/s | — | {sim_p95} ms | SimPy |"
                )
        if evidence.limitations:
            note_lines.append(f"Environment Limitation: {'; '.join(evidence.limitations)}")

        lead_reason = reason_lead.replace("Live AI", "live AI")
        lead_reason = lead_reason[0].lower() + lead_reason[1:] if lead_reason and not lead_reason.startswith("AI") else lead_reason
        lead = f"**{active_short}** — quantitative summary ({lead_reason}):"
        table = "\n".join([
            "| Config | RPS | p50 | p95 | Est. / Source |",
            "| :--- | :--- | :--- | :--- | :--- |",
            *rows,
        ])
        parts = [lead, "", table]
        if note_lines:
            parts.extend(["", *note_lines])
        return "\n".join(parts)
