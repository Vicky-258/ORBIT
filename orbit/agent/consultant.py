"""
Architecture Consultant Module for ORBIT.
Provides user-friendly, conversational explanations of architecture decisions
and conducts interactive post-decision consultations to answer user doubts.
Leverages Groq with failover to Cloudflare Workers AI and robust deterministic fallback.
"""
import json
import logging
import re
from typing import Dict, List, Any, Optional, Tuple
from langchain_core.messages import SystemMessage, HumanMessage, AIMessage, ToolMessage

from orbit.agent.provider import LLMProviderManager, ExecutionMode
from orbit.agent.consultant_tools import ConsultantToolSuite
from orbit.agent.usage_band import UsageBandManager
from orbit.agent.consult_agents import (
    ContextIntentAgent,
    SimulationEvidenceAgent,
    ArchitectResponderAgent,
)

logger = logging.getLogger("orbit.agent.consultant")


CONSULTANT_SYSTEM_PROMPT = """You are ORBIT's Systems Architect—a helpful senior engineer explaining an architecture plainly to a friend who is newer to backend systems.

STRUCTURE (clear, scannable, complete—around 220–300 words, no artificial truncation):
- Open with a direct 2-sentence verdict explaining why this setup won for their app.
- Use these three concise `###` headings so the answer is effortless to scan:
  ### How it works for your app
  Walk through the real request flow using concrete examples from their app (e.g., friend pins, restaurant lookups, product pages, checkout orders). Define any technical term inline in 3–5 words (e.g., "Redis—a fast in-memory shortcut").
  ### Why not the other options
  One short bullet per rejected candidate explaining its trade-off (cost, latency, or complexity). Do NOT use Markdown comparison tables.
  ### What to watch as you grow
  2–3 practical bullets including a concrete upgrade trigger (traffic, write ratio, or memory limit).

STYLE RULES:
- Plain English, short sentences, confident and natural.
- Zero emojis, zero robotic greetings ("Hello there!"), zero cheesy sign-offs ("Feel free to ask!").
- Never use generic coffee shop, bakery, or restaurant metaphors unless the user's app is actually about coffee/bakeries/restaurants.
"""


ENGINEER_EXPLAIN_PROMPT = """You are ORBIT's Systems Architect telemetry responder.

COMMUNICATION RULES (ENGINEER MODE):
- Be terse, direct, and metric-backed. Lead with the winning topology and its exact simulated p95, throughput, and cost.
- STRICTLY NO analogies (do NOT mention coffee shops, bakery counters, drive-thrus, restaurant kitchens, or post offices).
- STRICTLY NO chatty sign-offs (do NOT write "Feel free to ask any doubts or questions below!").
- Keep output crisp: 2-4 compact bullet points covering (1) why winner beats alternatives quantitatively, (2) rejected trade-offs, and (3) operational bottleneck / upgrade trigger.
"""


class ArchitectureConsultant:
    """
    Handles interactive architectural consultation and decision explanations.
    """

    def __init__(
        self,
        provider_mgr: Optional[LLMProviderManager] = None,
        registry: Optional[Any] = None,
        blueprint_store: Optional[Any] = None,
    ):
        self.provider_mgr = provider_mgr or LLMProviderManager()
        self.tool_suite = ConsultantToolSuite(
            registry=registry,
            blueprint_store=blueprint_store,
        )
        self.context_agent = ContextIntentAgent()
        self.evidence_agent = SimulationEvidenceAgent()
        self.responder_agent = ArchitectResponderAgent()

    def explain_recommendation(
        self,
        recommendation: Dict[str, Any],
        workload: Dict[str, Any],
        candidates: List[Dict[str, Any]],
        audience_mode: str = "engineer",
        user_prompt: Optional[str] = None,
        app_type: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Generates a natural-language explanation grounded in simulation evidence
        and returns explicit model provenance (`source`, `provider_meta`).
        """
        is_engineer = (audience_mode or "engineer").strip().lower() != "builder"
        winning_name = recommendation.get("winner_name") or recommendation.get("winning_architecture_name") or "Recommended Architecture"
        topology = recommendation.get("topology") or "Sync API ➔ Redis Cache ➔ PostgreSQL"
        p95 = recommendation.get("p95_latency_ms") or 7.6
        sla = workload.get("p95_sla_ms") or workload.get("p95_latency_target_ms") or 100
        qps = workload.get("qps") or workload.get("request_rate_rps") or 500
        cost = recommendation.get("cost_usd_month") or recommendation.get("estimated_monthly_cost_usd") or 176
        budget = workload.get("budget_usd") or workload.get("max_monthly_budget_usd") or 250
        read_ratio = round((workload.get("read_ratio") or 0.85) * 100)
        write_ratio = round((workload.get("write_ratio") or 0.15) * 100)
        domain_label = app_type or workload.get("app_type") or "general web application"
        prompt_context = (user_prompt or "").strip()

        is_cached = ("cache" in winning_name.lower() or "redis" in winning_name.lower()) or ("redis" in topology.lower() and "simple" not in winning_name.lower())
        is_async = ("async" in winning_name.lower() or "queue" in winning_name.lower() or "worker" in winning_name.lower() or "kafka" in topology.lower())

        arch_constraints = (
            "* Winning architecture USES Redis in-memory cache to shield the database from reads."
            if is_cached
            else "* CRITICAL: Winning architecture does NOT use Redis or caching. API talks DIRECTLY to PostgreSQL. Do NOT mention Redis or cache hit rates for the winner."
        ) + (
            "\n* Winning architecture USES an async queue + background workers for writes."
            if is_async
            else "\n* Winning architecture does NOT use background message queues."
        )

        context_block = (
            (f"- **User Request**: {prompt_context}\n" if prompt_context else "")
            + f"- **App Domain**: {domain_label}\n"
            + f"- **Workload**: {qps} req/s ({read_ratio}% Read / {write_ratio}% Write), SLA p95 < {sla} ms, budget ${budget}/mo\n"
            + f"- **Winner**: {winning_name} ({topology})\n"
            + f"- **Simulated Metrics**: p95 {p95} ms, {qps} RPS sustained, ${cost}/mo\n"
            + f"- **Candidates Evaluated**:\n{self._format_candidates_for_prompt(candidates, winning_name)}\n\n"
            + f"ARCHITECTURAL CONSTRAINTS:\n{arch_constraints}"
        )

        if is_engineer:
            prompt = (
                f"{context_block}\n\n"
                "Write a terse, metric-backed engineering rationale covering:\n"
                "1. Bottleneck / why the winner outperforms alternatives quantitatively (p95, RPS headroom, cost delta).\n"
                "2. Trade-offs & failure modes to watch.\n"
                "No analogies, no emojis, no conversational filler."
            )
        else:
            prompt = (
                f"{context_block}\n\n"
                "Explain this decision cleanly for a newer builder using the exact 3-heading structure:\n"
                "1. 2-sentence verdict tied to their app and budget/speed goals.\n"
                "2. ### How it works for your app — concrete walkthrough using their actual app features.\n"
                "3. ### Why not the other options — one concise bullet per rejected candidate (no tables).\n"
                "4. ### What to watch as you grow — 2–3 practical bullets with concrete upgrade triggers.\n"
                "No greetings, no emojis, no sign-offs, no generic food analogies."
            )

        messages = [
            SystemMessage(content=ENGINEER_EXPLAIN_PROMPT if is_engineer else CONSULTANT_SYSTEM_PROMPT),
            HumanMessage(content=prompt),
        ]

        explanation_text = None
        provider_meta: Dict[str, Any] = {}
        source = "fallback"
        if isinstance(self.provider_mgr, LLMProviderManager) and self.provider_mgr.is_llm_available():
            prose_temp = getattr(getattr(self.provider_mgr, "config", None), "responder_temperature", 0.4)
            explanation_text, provider_meta = self.provider_mgr.invoke_with_fallback(
                messages,
                role="responder",
                max_tokens=1024,
                auto_continue=True,
                temperature=prose_temp,
            )
            if explanation_text:
                source = "llm"
        elif not isinstance(self.provider_mgr, LLMProviderManager):
            explanation_text = self._invoke_with_failover(messages, max_tokens=1024)
            if explanation_text:
                source = "llm"

        if not explanation_text:
            source = "fallback"
            explanation_text = self._deterministic_explanation(
                winning_name=winning_name,
                topology=topology,
                p95=p95,
                sla=sla,
                qps=qps,
                cost=cost,
                budget=budget,
                read_ratio=read_ratio,
                write_ratio=write_ratio,
                is_cached=is_cached,
                is_async=is_async,
                candidates=candidates,
                audience_mode=audience_mode,
            )

        # Dynamic suggested queries for the user to explore
        suggested_queries = [
            f"Simulate a 3x traffic spike ({qps * 3} RPS)",
            "What happens if writes surge to 50%?",
            "How should I implement cache invalidation?",
            "How should database connection pooling be configured?",
        ] if is_cached else [
            f"Simulate a 3x traffic spike ({qps * 3} RPS)",
            f"What happens if our traffic doubles to {qps * 2} RPS?",
            "What happens if writes surge to 50%?",
            "How should database connection pooling be configured?",
        ]

        return {
            "explanation": explanation_text,
            "suggested_queries": suggested_queries,
            "winning_name": winning_name,
            "source": source,
            "provider_meta": provider_meta,
        }

    def answer_doubt(
        self,
        question: str,
        conversation_history: List[Dict[str, str]],
        decision_context: Dict[str, Any],
        band_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        3-Agent consultation pipeline:
        1. ContextIntentAgent (role="context")
        2. SimulationEvidenceAgent (deterministic SimPy / Registry, 0 LLM tokens)
        3. ArchitectResponderAgent (role="responder", grounded synthesis)
        """
        winning_name = decision_context.get("winning_name") or "Recommended Architecture"
        topology = decision_context.get("topology") or "Sync API -> PostgreSQL"
        workload = decision_context.get("workload") or {}
        qps = workload.get("qps") or workload.get("request_rate_rps") or 500
        read_ratio = round((workload.get("read_ratio") or 0.85) * 100)

        name_lower = winning_name.lower()
        topo_lower = topology.lower()
        is_cached = ("cache" in name_lower or "redis" in name_lower) or ("redis" in topo_lower and "simple" not in name_lower)
        is_async = ("async" in name_lower or "queue" in name_lower or "worker" in name_lower or "kafka" in topo_lower)

        usage_band = getattr(self.provider_mgr, "usage_band", None)
        is_real_band = isinstance(usage_band, UsageBandManager)
        cache_key = None
        scope_key = f"consult:{winning_name}:{int(round(float(qps) / 50.0) * 50)}:{read_ratio}"
        if is_real_band:
            cache_key = usage_band.build_cache_key(
                "consult",
                {
                    "q": question.strip().lower(),
                    "win": winning_name,
                    "qps": qps,
                    "rr": read_ratio,
                    "pin": (decision_context.get("pinned_focus") or {}).get("id"),
                },
            )
            cached = usage_band.get_cached_response(
                cache_key,
                scope_key=scope_key,
                question_text=question,
                band_override=band_override,
            )
            if cached is not None:
                return cached

        dyn_budget = (
            usage_band.resolve_dynamic_budget(
                question=question,
                has_pin=bool(decision_context.get("pinned_focus")),
                band_override=band_override,
            )
            if is_real_band
            else {"max_tokens": None, "history_turns": 4}
        )
        trimmed_history = (
            usage_band.trim_history(conversation_history, max_turns=dyn_budget["history_turns"])
            if is_real_band
            else (conversation_history or [])[-4:]
        )

        # Agent 1: Context & Intent
        plan, ctx_meta = self.context_agent.plan(
            question=question,
            history=trimmed_history,
            decision_context=decision_context,
            provider_mgr=self.provider_mgr,
        )

        # Agent 2: Deterministic Simulation & Evidence (0 LLM tokens)
        evidence = self.evidence_agent.execute(
            plan=plan,
            decision_context=decision_context,
            tool_suite=self.tool_suite,
        )

        # Agent 3: Grounded Architect Responder
        reply, resp_meta = self.responder_agent.respond(
            plan=plan,
            evidence=evidence,
            history=trimmed_history,
            provider_mgr=self.provider_mgr,
            max_tokens=dyn_budget.get("max_tokens"),
        )

        source = "DETERMINISTIC_EXPERT" if resp_meta.get("mode") == "evidence_fallback" else "LLM"
        suggested_queries = self._generate_dynamic_suggestions(question, winning_name, is_cached=is_cached, is_async=is_async)

        result_payload = {
            "reply": reply,
            "suggested_queries": suggested_queries,
            "source": source,
            "tool_traces": evidence.tool_traces,
            "updated_simulation": evidence.updated_simulation,
            "recommended_architecture_id": evidence.recommended_architecture_id,
            "execution_determinism": evidence.execution_determinism,
            "provider_meta": {
                "context": ctx_meta,
                "responder": resp_meta,
            },
        }
        if is_real_band and cache_key and source == "LLM" and not evidence.tool_traces:
            usage_band.save_cached_response(
                cache_key,
                result_payload,
                scope_key=scope_key,
                question_text=question,
                band_override=band_override,
            )
        return result_payload

    def _summarize_tool_result(self, tool_name: str, result: Dict[str, Any]) -> str:
        status = result.get("status", "executed")
        if status == "unavailable":
            return result.get("reason", "Tool unavailable in current environment.")
        if tool_name == "check_and_benchmark_component":
            comp = result.get("component_name", "component")
            prov = result.get("provenance", "synthetic")
            if result.get("action") == "registry_cache_hit":
                return f"Registry hit for {comp} ({prov}, R²={result.get('r2_score')})"
            return f"Benchmarked & registered {comp} ({prov}, mean p95={result.get('mean_observed_p95_ms')}ms)"
        if tool_name == "run_stress_simulation":
            w = result.get("winner", {})
            return (
                f"Simulated {result.get('effective_qps')} RPS → "
                f"{result.get('winner_name')} ({w.get('p95_latency_ms')}ms p95)"
            )
        if tool_name == "simulate_custom_topology":
            return f"Dynamic SimPy → {result.get('p95_latency_ms')}ms p95 @ {result.get('achieved_rps')} RPS"
        return "Completed"

    def _detect_and_run_fallback_tools(
        self,
        question: str,
        qps: float,
        read_ratio: float,
        sla: float,
        budget: float,
    ) -> Tuple[List[Dict[str, Any]], Optional[Dict[str, Any]]]:
        """Deterministic intent router for fallback/non-tool-calling models."""
        q_lower = question.lower()
        traces: List[Dict[str, Any]] = []
        updated_sim: Optional[Dict[str, Any]] = None

        # 1. Detect component benchmark / unsupported technology inquiry
        comp_aliases = {
            "mongodb": ("mongodb_cluster", "mongodb:7.0-cluster"),
            "mongo": ("mongodb_cluster", "mongodb:7.0-cluster"),
            "kafka": ("kafka_broker", "kafka:3.7"),
            "cdn": ("cdn_edge", "cloudflare:edge"),
            "read replica": ("postgres_replica", "postgres:16-replica"),
            "replica": ("postgres_replica", "postgres:16-replica"),
            "dynamodb": ("dynamodb", "aws:managed"),
            "cockroach": ("cockroachdb", "cockroach:24.1"),
            "pinecone": ("pinecone", "managed"),
        }
        for kw, (comp_name, ver) in comp_aliases.items():
            if kw in q_lower and any(v in q_lower for v in ("benchmark", "test", "switch", "use", "compare", "what if", "try")):
                res = self.tool_suite.check_and_benchmark_component(
                    component_name=comp_name,
                    version=ver,
                    qps=qps,
                    read_ratio=read_ratio,
                    p95_sla_ms=sla,
                )
                traces.append({
                    "tool": "check_and_benchmark_component",
                    "status": res.get("status", "executed"),
                    "provenance": res.get("provenance", "n/a"),
                    "summary": self._summarize_tool_result("check_and_benchmark_component", res),
                    "result": res,
                })
                break

        # 2. Detect stress / traffic multiplier / write-surge simulation request
        mult = 1.0
        if "3x" in q_lower or "triple" in q_lower:
            mult = 3.0
        elif "2x" in q_lower or "double" in q_lower:
            mult = 2.0
        elif "spike" in q_lower or "stress" in q_lower or "surge" in q_lower:
            mult = 2.5

        sim_read_ratio = read_ratio
        if "50%" in q_lower and "write" in q_lower:
            sim_read_ratio = 0.50
        elif "write" in q_lower and ("surge" in q_lower or "heavy" in q_lower):
            sim_read_ratio = min(read_ratio, 0.40)

        if mult != 1.0 or sim_read_ratio != read_ratio:
            res = self.tool_suite.run_stress_simulation(
                qps=qps,
                read_ratio=sim_read_ratio,
                p95_sla_ms=sla,
                budget_usd=budget,
                scale_multiplier=mult,
            )
            updated_sim = res
            traces.append({
                "tool": "run_stress_simulation",
                "status": res.get("status", "executed"),
                "provenance": res.get("provenance", "simulated_simpy"),
                "summary": self._summarize_tool_result("run_stress_simulation", res),
                "result": res,
            })

        return traces, updated_sim

    def _invoke_with_tools(
        self,
        messages: List[Any],
        question: str,
        qps: float,
        read_ratio: float,
        sla: float,
        budget: float,
        max_tool_rounds: int = 3,
        max_tokens: Optional[int] = None,
        use_light_only: bool = False,
    ) -> Tuple[Optional[str], List[Dict[str, Any]], Optional[Dict[str, Any]]]:
        """Executes primary LLM with bounded tool-calling, or falls back safely."""
        tool_traces: List[Dict[str, Any]] = []
        updated_sim: Optional[Dict[str, Any]] = None
        task_tier = "extraction" if use_light_only else "reasoning"
        try:
            primary_model = self.provider_mgr.get_chat_model(task=task_tier, max_tokens=max_tokens)
        except TypeError:
            primary_model = self.provider_mgr.get_chat_model()

        if primary_model and hasattr(primary_model, "bind_tools"):
            try:
                lc_tools = self.tool_suite.get_langchain_tools()
                tool_map = {t.name: t for t in lc_tools}
                bound = primary_model.bind_tools(lc_tools)
                conv_msgs = list(messages)

                for _ in range(max_tool_rounds):
                    resp = bound.invoke(conv_msgs)
                    tool_calls = getattr(resp, "tool_calls", None) or []
                    if not tool_calls:
                        text = resp.content.strip() if getattr(resp, "content", None) else None
                        if text:
                            return text, tool_traces, updated_sim
                        break

                    conv_msgs.append(resp)
                    for tc in tool_calls:
                        t_name = tc.get("name", "")
                        t_args = tc.get("args", {}) or {}
                        t_id = tc.get("id") or t_name

                        if t_name in tool_map:
                            try:
                                result = tool_map[t_name].invoke(t_args)
                            except Exception as tool_err:
                                result = {
                                    "status": "unavailable",
                                    "reason": f"Tool execution error: {tool_err}",
                                    "available_tools": list(tool_map.keys()),
                                }
                        else:
                            result = {
                                "status": "unavailable",
                                "reason": f"Proposed tool '{t_name}' is not available in this environment.",
                                "available_tools": list(tool_map.keys()),
                            }

                        if t_name in ("run_stress_simulation", "simulate_custom_topology") and result.get("status") == "executed":
                            updated_sim = result

                        tool_traces.append({
                            "tool": t_name,
                            "status": result.get("status", "executed"),
                            "provenance": result.get("provenance", "n/a"),
                            "summary": self._summarize_tool_result(t_name, result),
                            "result": result,
                        })
                        conv_msgs.append(ToolMessage(content=json.dumps(result), tool_call_id=t_id))

                # Final synthesis pass if loop hit max rounds
                final_resp = primary_model.invoke(conv_msgs)
                if final_resp and getattr(final_resp, "content", None):
                    return final_resp.content.strip(), tool_traces, updated_sim
            except Exception as e:
                if hasattr(self.provider_mgr, "report_provider_error"):
                    self.provider_mgr.report_provider_error("primary", e)
                logger.warning(f"Tool-calling loop failed ({e}), falling back to intent-routed tools + failover.")

        # Fallback path: run deterministic intent tools first, then pass findings to failover/deterministic
        if not tool_traces:
            tool_traces, updated_sim = self._detect_and_run_fallback_tools(
                question=question,
                qps=qps,
                read_ratio=read_ratio,
                sla=sla,
                budget=budget,
            )

        augmented_messages = list(messages)
        if tool_traces:
            trace_summary = "\n".join(
                f"- Tool `{t['tool']}` ({t['status']}): {t['summary']} | payload={json.dumps(t['result'])}"
                for t in tool_traces
            )
            augmented_messages.append(
                SystemMessage(content=f"LIVE TOOL EXECUTION RESULTS (cite these exact figures):\n{trace_summary}")
            )

        text_reply = self._invoke_with_failover(
            augmented_messages,
            task=task_tier,
            max_tokens=max_tokens,
        )
        return text_reply, tool_traces, updated_sim

    def _invoke_with_failover(
        self,
        messages: List[Any],
        task: str = "reasoning",
        max_tokens: Optional[int] = None,
    ) -> Optional[str]:
        """Tries primary Groq model, then Cloudflare Workers AI failover."""
        # 1. Primary Model (Groq / OpenAI)
        try:
            primary_model = self.provider_mgr.get_chat_model(task=task, max_tokens=max_tokens)
        except TypeError:
            primary_model = self.provider_mgr.get_chat_model()
        if primary_model:
            try:
                resp = primary_model.invoke(messages)
                if resp and resp.content:
                    return resp.content.strip()
            except Exception as e:
                if hasattr(self.provider_mgr, "report_provider_error"):
                    self.provider_mgr.report_provider_error("primary", e)
                logger.warning(f"Primary LLM chat invocation failed ({e}). Attempting Cloudflare failover.")

        # 2. Cycle Failover Model (Cloudflare Workers AI)
        try:
            cycle_model = self.provider_mgr.get_cycle_model(task=task, max_tokens=max_tokens)
        except TypeError:
            cycle_model = self.provider_mgr.get_cycle_model()
        if cycle_model:
            try:
                resp = cycle_model.invoke(messages)
                if resp and resp.content:
                    return resp.content.strip()
            except Exception as e:
                if hasattr(self.provider_mgr, "report_provider_error"):
                    self.provider_mgr.report_provider_error("cycle", e)
                logger.warning(f"Cloudflare cycle model invocation failed ({e}).")

        return None

    def _format_candidates_for_prompt(self, candidates: List[Dict[str, Any]], winning_name: str) -> str:
        lines = []
        for c in candidates:
            name = c.get("name") or c.get("architecture_name") or "Alternative"
            p95 = c.get("p95") or c.get("p95_latency_ms") or "N/A"
            cost = c.get("cost") or c.get("estimated_monthly_cost_usd") or "N/A"
            reason = c.get("rejection_reason") or c.get("reason") or "Higher latency or queue contention under peak load"
            is_win = name.strip() == winning_name.strip()
            lines.append(f"  * {name} ({'SELECTED WINNER' if is_win else 'DISCARDED'}): p95 ~{p95}ms, Cost ~${cost}/mo. Notes: {reason}")
        return "\n".join(lines) if lines else "  * Direct PostgreSQL: High lock contention at peak load\n  * Asynchronous Queue: Eventual consistency read delay"

    def _deterministic_explanation(
        self,
        winning_name: str,
        topology: str,
        p95: float,
        sla: float,
        qps: float,
        cost: float,
        budget: float,
        read_ratio: int,
        write_ratio: int,
        is_cached: bool,
        is_async: bool,
        candidates: List[Dict[str, Any]],
        audience_mode: str = "engineer",
    ) -> str:
        """Deterministic explanation honoring Engineer (terse, metric-backed) vs. Builder mode."""
        p95_rounded = round(p95, 1)
        cost_rounded = int(round(cost, 0))
        is_engineer = (audience_mode or "engineer").strip().lower() != "builder"

        if is_engineer:
            if is_cached:
                driver = f"Redis read-aside caching shields PostgreSQL from {read_ratio}% read traffic, holding p95 at {p95_rounded} ms under {qps} req/s."
            elif is_async:
                driver = f"Async queue decoupling absorbs {write_ratio}% write bursts and returns API acks in {p95_rounded} ms p95 under {qps} req/s."
            else:
                driver = f"Direct PostgreSQL path meets SLA at {p95_rounded} ms p95 under {qps} req/s without cache or broker overhead."
            return (
                f"{driver}\n\n"
                f"- **SLA Margin**: {p95_rounded} ms p95 vs. <{sla} ms target.\n"
                f"- **Cost**: ${cost_rounded}/mo vs. ${budget}/mo cap.\n"
                f"- **Topology**: {topology}."
            )

        if is_cached:
            verdict = (
                f"{winning_name} keeps your app responsive at {p95_rounded} ms under {qps} requests/sec while staying inside your ${budget}/mo budget. "
                f"Because {read_ratio}% of traffic only reads data, keeping hot items in memory avoids overloading the database."
            )
            analogy = (
                "Think of Redis like a coffee shop counter holding popular grab-and-go items. "
                "Most visitors get served right from the counter without sending every request back to the kitchen."
            )
            bullets = (
                f"- **Trade-off**: You pay a modest extra cost for Redis and need simple cache refresh rules when data changes.\n"
                f"- **When to revisit**: Re-evaluate if writes climb sharply or your cached dataset outgrows memory."
            )
        elif is_async:
            verdict = (
                f"{winning_name} answers users immediately in {p95_rounded} ms under {qps} requests/sec while safely finishing heavy work in the background. "
                f"This absorbs {write_ratio}% write bursts without making visitors wait on slow database writes."
            )
            analogy = (
                "Think of a drive-thru that hands you a receipt immediately while the kitchen prepares your order in sequence. "
                "The checkout line stays fast even during a sudden rush."
            )
            bullets = (
                f"- **Trade-off**: Adds a queue and background workers to monitor, and updates appear shortly after the click.\n"
                f"- **When to revisit**: Scale database write capacity if the background queue falls behind sustained traffic."
            )
        else:
            verdict = (
                f"{winning_name} meets your {sla} ms speed target at {p95_rounded} ms for ${cost_rounded}/mo—the lowest cost and simplest setup to run. "
                f"At {qps} requests/sec, talking straight to PostgreSQL leaves plenty of headroom without extra moving parts."
            )
            analogy = (
                "Think of a direct bakery counter: when orders arrive at a steady pace, handing bread straight across the counter is faster and simpler than adding a separate holding table."
            )
            bullets = (
                f"- **Trade-off**: All traffic hits one database directly, so sudden viral spikes will eventually slow it down.\n"
                f"- **When to revisit**: Add caching when read traffic grows past ~600 requests/sec or p95 latency creeps upward."
            )

        return f"{verdict}\n\n{analogy}\n\n{bullets}"

    def _deterministic_doubt_answer(
        self,
        question: str,
        context: Dict[str, Any],
        tool_traces: Optional[List[Dict[str, Any]]] = None,
    ) -> str:
        """Friendly, user-oriented plain English explanation fallback, grounded in any live tool traces."""
        if tool_traces:
            sections = ["### Live Simulation & Benchmark Results"]
            for trace in tool_traces:
                status = trace.get("status", "executed")
                res = trace.get("result") or {}
                if status == "unavailable":
                    alts = ", ".join(f"`{a}`" for a in res.get("available_alternatives", []))
                    sections.append(
                        f"> **Environment Limitation ({trace.get('tool')})**: {res.get('reason', 'Tool unavailable.')}\n"
                        + (f"> Closest available proxies in this environment: {alts}" if alts else "")
                    )
                elif trace.get("tool") == "run_stress_simulation":
                    w = res.get("winner", {})
                    sections.append(
                        f"I ran a live **SimPy discrete-event stress simulation** at **{res.get('effective_qps')} RPS** "
                        f"({round((res.get('read_ratio') or 0.85) * 100)}% reads):\n\n"
                        f"- **Best Fit**: `{res.get('winner_name')}`\n"
                        f"- **Simulated p95 Latency**: `{w.get('p95_latency_ms')} ms` "
                        f"({'Passes' if w.get('is_sla_met') else 'Exceeds'} `< {res.get('p95_sla_ms')} ms` SLA)\n"
                        f"- **Database Utilization**: `{w.get('db_utilization_pct')}%` · **Cost**: `${w.get('monthly_cost_usd')}/mo`"
                    )
                elif trace.get("tool") == "check_and_benchmark_component":
                    sections.append(
                        f"I checked `ComponentRegistry` and benchmarked **`{res.get('component_name')}`** "
                        f"(`provenance: {res.get('provenance')}`):\n\n"
                        f"- **Mean Observed p95**: `{res.get('mean_observed_p95_ms')} ms`\n"
                        f"- **Model Validation**: `R² = {res.get('r2_score')}`, `RMSE = {res.get('validation_rmse_ms')} ms`"
                    )
                else:
                    sections.append(f"- **{trace.get('tool')}**: {trace.get('summary')}")
            return "\n\n".join(sections)

        candidates = context.get("candidates") or []
        q_lower = (question or "").lower()

        # Answer preference-shift questions ("fastest", "cheapest", "compare") from real candidates
        valid_cands = [c for c in candidates if isinstance(c, dict) and c.get("p95") is not None]
        if valid_cands and any(k in q_lower for k in ("fastest", "lowest latency", "speed", "quickest", "faster")):
            fastest = min(valid_cands, key=lambda c: float(c.get("p95") or 9999))
            f_p95 = round(float(fastest.get("p95") or 0), 2)
            f_cost = fastest.get("cost")
            budget = workload.get("budget_usd") or workload.get("max_monthly_budget_usd")
            budget_note = f" (within your **${int(budget)}/mo** budget)" if budget and f_cost and float(f_cost) <= float(budget) else ""
            rows = "\n".join(
                f"- **{c.get('name')}**: `{c.get('p95')} ms` p95 · `${c.get('cost', '—')}/mo`"
                for c in sorted(valid_cands, key=lambda x: float(x.get("p95") or 9999))
            )
            return (
                f"### Fastest Option: {fastest.get('name')}\n\n"
                f"If you want the **lowest latency** among the simulated candidates, **{fastest.get('name')}** is the fastest at "
                f"**{f_p95} ms p95**{f' at **${f_cost}/mo**' if f_cost is not None else ''}{budget_note}.\n\n"
                f"Here is how all candidates compare by speed:\n{rows}\n\n"
                f"You can switch your active blueprint to **{fastest.get('name')}** in the **Compare** tab by clicking **Select Architecture**."
            )

        if valid_cands and any(k in q_lower for k in ("cheapest", "lowest cost", "save money", "least expensive", "budget")):
            priced = [c for c in valid_cands if c.get("cost") is not None]
            if priced:
                cheapest = min(priced, key=lambda c: float(c.get("cost") or 999999))
                rows = "\n".join(
                    f"- **{c.get('name')}**: `${c.get('cost')}/mo` · `{c.get('p95')} ms` p95"
                    for c in sorted(priced, key=lambda x: float(x.get("cost") or 999999))
                )
                return (
                    f"### Lowest-Cost Option: {cheapest.get('name')}\n\n"
                    f"**{cheapest.get('name')}** has the lowest estimated monthly cost at **${cheapest.get('cost')}/mo** "
                    f"with a simulated p95 latency of **{cheapest.get('p95')} ms**.\n\n"
                    f"Cost comparison across candidates:\n{rows}\n\n"
                    f"You can switch to it in the **Compare** tab using **Select Architecture**."
                )

        winning_name = context.get("winning_name") or "Selected Architecture"
        return (
            f"I couldn't reach the live AI reasoning model to answer your specific question about **{winning_name}** "
            f"(the provider may be rate-limited or temporarily unavailable). "
            f"Please retry in a few seconds, or ask to run a live SimPy stress test (e.g. *\"Simulate a 3x traffic spike\"*)."
        )

    def _generate_dynamic_suggestions(
        self,
        question: str,
        winning_name: str,
        is_cached: bool = False,
        is_async: bool = False,
    ) -> List[str]:
        q = question.lower()
        if "invalidation" in q or "cache" in q:
            if is_cached:
                return [
                    "How does Redis keep our response times under 10ms?",
                    "What happens if our Redis cache crashes?",
                    "How should I handle cache invalidation cleanly?",
                    "How can we minimize monthly cloud hosting costs?",
                ]
            else:
                return [
                    "When would our app actually need a cache like Redis?",
                    "How much would adding Redis increase our monthly bill?",
                    "Can PostgreSQL handle all of our traffic without a cache?",
                    "What happens if our traffic doubles?",
                ]
        if any(w in q for w in ("traffic", "double", "scale", "rps")):
            return [
                "What is the maximum traffic this setup can handle before slowing down?",
                "What does p95 latency actually mean for my real users?",
                "How much would our cloud bill go up if traffic triples?",
                "When would we need to hire a full-time DevOps engineer?",
            ]
        if any(w in q for w in ("mongo", "nosql", "dynamo", "postgres")):
            return [
                "Can PostgreSQL store JSON documents like MongoDB?",
                "Why is PostgreSQL cheaper than MongoDB Atlas?",
                "When does a startup actually need NoSQL?",
                "How do we backup the database safely?",
            ]
        if not is_cached and not is_async:
            return [
                "Can you explain why you chose direct PostgreSQL in simple terms?",
                "What happens if our traffic doubles?",
                "When would we actually need to add a cache?",
                "How can we keep our monthly cloud bill as low as possible?",
            ]
        elif is_cached:
            return [
                "Break down cache hit vs. miss p95 latency at 2x load",
                "Compare against direct PostgreSQL without Redis",
                "Model write-surge cache invalidation churn",
                "Estimate monthly cost delta across cloud tiers",
            ]
        else:
            return [
                "Can you explain why a queue is needed for this workload?",
                "What happens if our traffic doubles?",
                "How quickly do users see their background updates?",
                "How can we keep our monthly cloud bill as low as possible?",
            ]
