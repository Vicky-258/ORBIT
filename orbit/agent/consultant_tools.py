"""
Agentic Tool Suite & Environment Capability Discovery for ArchitectureConsultant.
Gives the conversational architect safe, bounded access to ComponentRegistry checks,
on-demand benchmarking, SimPy stress simulations, and DynamicSimPyEngine topologies,
with graceful structured degradation when a requested tool or runtime is unavailable.
"""
import shutil
import subprocess
from typing import Any, Dict, List, Optional

from langchain_core.tools import tool

from orbit.agent.tools import (
    ALLOWED_BENCHMARK_COMPONENTS,
    fit_and_validate_model,
    run_benchmark,
)
from orbit.core.schemas import WorkloadSpec
from orbit.evaluation.recommender import ArchitectureRecommender
from orbit.generator.candidate_generator import ArchitectureGenerator
from orbit.registry.component_registry import ComponentRegistry
from orbit.sdk.models import (
    ComponentCategory,
    ComponentNode,
    ConnectionEdge,
    TopologyGraph,
)
from orbit.simulation.dynamic_simpy_engine import DynamicSimPyEngine
from orbit.simulation.simpy_engine import SimPyEngine
from orbit.storage.blueprint_store import BlueprintStore


def probe_docker_available(timeout_seconds: float = 2.0) -> bool:
    """Safely detect whether Docker CLI and daemon are reachable in this environment."""
    if not shutil.which("docker"):
        return False
    try:
        res = subprocess.run(
            ["docker", "info"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=timeout_seconds,
            check=False,
        )
        return res.returncode == 0
    except Exception:
        return False


def get_environment_capabilities() -> Dict[str, Any]:
    """Pre-flight capability manifest injected into ArchitectureConsultant."""
    return {
        "simpy_available": True,
        "docker_available": probe_docker_available(),
        "synthetic_benchmark_available": True,
        "allowed_benchmark_components": sorted(ALLOWED_BENCHMARK_COMPONENTS),
        "available_tools": [
            "check_and_benchmark_component",
            "run_stress_simulation",
            "simulate_custom_topology",
        ],
    }


class ConsultantToolSuite:
    """Binds agentic simulation & benchmarking tools to a shared ComponentRegistry."""

    def __init__(
        self,
        registry: Optional[ComponentRegistry] = None,
        blueprint_store: Optional[BlueprintStore] = None,
    ):
        self.registry = registry or ComponentRegistry()
        if len(self.registry.list_models()) == 0:
            self.registry.seed_baseline_data()
        self.blueprint_store = blueprint_store
        self.capabilities = get_environment_capabilities()

    def check_and_benchmark_component(
        self,
        component_name: str,
        version: str = "latest",
        qps: float = 500.0,
        read_ratio: float = 0.85,
        p95_sla_ms: float = 100.0,
        require_docker: bool = False,
    ) -> Dict[str, Any]:
        """
        Checks ComponentRegistry for a calibrated model. If MISSING or OUT_OF_RANGE,
        runs a bounded 6-point benchmark, fits a Ridge model, and registers it.
        Returns status='unavailable' gracefully if the component/runtime isn't supported.
        """
        clean_name = (component_name or "").strip().lower()
        if clean_name not in ALLOWED_BENCHMARK_COMPONENTS:
            return {
                "status": "unavailable",
                "tool": "check_and_benchmark_component",
                "reason": (
                    f"Component '{component_name}' has no local benchmark runner or empirical calibration "
                    f"profile in this environment."
                ),
                "available_alternatives": sorted(ALLOWED_BENCHMARK_COMPONENTS),
                "fallback_mode": "analytical_bound_only",
            }

        if require_docker and not self.capabilities["docker_available"]:
            return {
                "status": "unavailable",
                "tool": "check_and_benchmark_component",
                "reason": "Docker daemon is not running in this environment, so a live container benchmark cannot run.",
                "available_alternatives": ["Re-run with synthetic calibration (require_docker=False)"],
                "fallback_mode": "synthetic_available",
            }

        workload = WorkloadSpec(
            request_rate_rps=max(10.0, min(5000.0, float(qps))),
            read_ratio=max(0.05, min(0.99, float(read_ratio))),
            write_ratio=round(1.0 - max(0.05, min(0.99, float(read_ratio))), 4),
            p95_latency_target_ms=max(5.0, float(p95_sla_ms)),
            max_monthly_budget_usd=500.0,
        )

        compat_status, existing_model, warns = self.registry.check_compatibility(
            clean_name, version, workload
        )

        if compat_status == "VALID" and existing_model is not None:
            return {
                "status": "executed",
                "tool": "check_and_benchmark_component",
                "action": "registry_cache_hit",
                "component_name": clean_name,
                "version": existing_model.version,
                "provenance": "synthetic" if existing_model.is_synthetic_fixture else "measured",
                "r2_score": existing_model.r2_score,
                "validation_rmse_ms": existing_model.validation_rmse_ms,
                "fitted_parameters": existing_model.fitted_parameters,
                "warnings": warns,
            }

        force_syn = not (self.capabilities["docker_available"] and require_docker)
        bench_res = run_benchmark.invoke(
            {
                "component_name": clean_name,
                "version": version,
                "workload_data": workload.model_dump(),
                "budget_runs": 6,
                "force_synthetic": force_syn,
                "seed": 42,
                "registry": self.registry,
            }
        )
        if not bench_res.get("success"):
            return {
                "status": "unavailable",
                "tool": "check_and_benchmark_component",
                "reason": bench_res.get("error", "Benchmark campaign failed"),
                "available_alternatives": sorted(ALLOWED_BENCHMARK_COMPONENTS),
            }

        fit_res = fit_and_validate_model.invoke(
            {
                "component_name": clean_name,
                "version": version,
                "experiments_data": bench_res.get("experiments", []),
                "registry": self.registry,
            }
        )

        # Persist newly learned model if validated and BlueprintStore is wired
        if fit_res.get("is_validated") and self.blueprint_store is not None:
            _, saved_model, _ = self.registry.check_compatibility(clean_name, version, workload)
            if saved_model is not None:
                self.blueprint_store.save_model(
                    f"{clean_name}:{version}", saved_model.model_dump()
                )

        provenance = bench_res.get("provenance", "synthetic")
        exps = bench_res.get("experiments", [])
        avg_p95 = round(sum(e.get("p95_ms", 0.0) for e in exps) / max(1, len(exps)), 2)

        return {
            "status": "fallback_synthetic" if provenance == "synthetic" else "executed",
            "tool": "check_and_benchmark_component",
            "action": "benchmarked_and_registered",
            "component_name": clean_name,
            "version": version,
            "prior_registry_status": compat_status,
            "provenance": provenance,
            "total_experiments": bench_res.get("total_experiments", len(exps)),
            "mean_observed_p95_ms": avg_p95,
            "is_validated": fit_res.get("is_validated", False),
            "r2_score": fit_res.get("r2_score"),
            "validation_rmse_ms": fit_res.get("validation_rmse_ms"),
        }

    def run_stress_simulation(
        self,
        qps: float = 500.0,
        read_ratio: float = 0.85,
        p95_sla_ms: float = 100.0,
        budget_usd: float = 250.0,
        scale_multiplier: float = 1.0,
    ) -> Dict[str, Any]:
        """Runs SimPy discrete-event simulations across candidate architectures under stressed load."""
        effective_qps = max(10.0, min(5000.0, float(qps) * float(scale_multiplier)))
        clean_read = max(0.05, min(0.99, float(read_ratio)))
        workload = WorkloadSpec(
            request_rate_rps=effective_qps,
            read_ratio=clean_read,
            write_ratio=round(1.0 - clean_read, 4),
            p95_latency_target_ms=max(5.0, float(p95_sla_ms)),
            max_monthly_budget_usd=max(20.0, float(budget_usd)),
        )

        gen = ArchitectureGenerator()
        candidates = gen.generate_candidates(include_async=True, include_unsupported=False)
        engine = SimPyEngine(self.registry)
        sim_results = [
            engine.simulate_architecture(c, workload, duration_seconds=3.0, random_seed=42)
            for c in candidates
        ]
        rec = ArchitectureRecommender.evaluate_and_recommend(workload, sim_results, architectures=candidates)

        summaries = []
        for cand, sim in zip(candidates, sim_results):
            summaries.append(
                {
                    "id": cand.id,
                    "name": cand.name,
                    "p95_latency_ms": round(sim.p95_latency_ms, 2),
                    "ack_p95_latency_ms": sim.ack_p95_latency_ms,
                    "completion_p95_latency_ms": sim.completion_p95_latency_ms,
                    "achieved_rps": round(sim.throughput_achieved_rps, 1),
                    "monthly_cost_usd": round(cand.total_monthly_cost_usd, 2),
                    "is_sla_met": sim.p95_latency_ms <= workload.p95_latency_target_ms,
                    "db_utilization_pct": round(sim.component_utilizations.get("db", 0.0), 1),
                }
            )

        winner = next(
            (s for s in summaries if s["id"] == rec.selected_architecture_id),
            summaries[0],
        )
        return {
            "status": "executed",
            "tool": "run_stress_simulation",
            "provenance": "simulated_simpy",
            "effective_qps": round(effective_qps, 1),
            "read_ratio": clean_read,
            "p95_sla_ms": workload.p95_latency_target_ms,
            "winner_id": rec.selected_architecture_id,
            "winner_name": winner["name"],
            "winner": winner,
            "candidates": summaries,
        }

    def simulate_custom_topology(
        self,
        components: List[Dict[str, Any]],
        read_path: List[str],
        write_path: List[str],
        qps: float = 500.0,
        read_ratio: float = 0.85,
    ) -> Dict[str, Any]:
        """Simulates a custom TopologyGraph via DynamicSimPyEngine with full registry checks."""
        clean_read = max(0.05, min(0.99, float(read_ratio)))
        workload = WorkloadSpec(
            request_rate_rps=max(10.0, min(5000.0, float(qps))),
            read_ratio=clean_read,
            write_ratio=round(1.0 - clean_read, 4),
            p95_latency_target_ms=100.0,
            max_monthly_budget_usd=500.0,
        )

        nodes: List[ComponentNode] = []
        for idx, c in enumerate(components or []):
            cat_str = str(c.get("category", "database")).lower()
            try:
                cat = ComponentCategory(cat_str)
            except ValueError:
                cat = ComponentCategory.DATABASE
            nodes.append(
                ComponentNode(
                    id=c.get("id") or f"node_{idx}",
                    category=cat,
                    model_name=c.get("model_name", "postgres_db"),
                    version=c.get("version", "postgres:16-alpine"),
                    concurrency_limit=int(c.get("concurrency_limit", 25)),
                    cpu_cores=float(c.get("cpu_cores", 2.0)),
                    memory_mb=int(c.get("memory_mb", 1024)),
                )
            )

        if not nodes:
            return {
                "status": "unavailable",
                "tool": "simulate_custom_topology",
                "reason": "No valid components provided to simulate.",
            }

        edges: List[ConnectionEdge] = []
        for path in (read_path or [], write_path or []):
            for i in range(len(path) - 1):
                edges.append(ConnectionEdge(source_id=path[i], target_id=path[i + 1]))

        topology = TopologyGraph(
            topology_id="custom_agent_topology",
            name="Agent Synthesized Custom Topology",
            components=nodes,
            connections=edges,
            ingress_node_id=nodes[0].id,
            read_path=read_path or [nodes[0].id],
            write_path=write_path or [nodes[0].id],
        )

        dyn_engine = DynamicSimPyEngine(self.registry)
        sim = dyn_engine.simulate_topology(topology, workload, duration_seconds=3.0, random_seed=42)
        return {
            "status": "executed",
            "tool": "simulate_custom_topology",
            "provenance": "simulated_dynamic_simpy",
            "p95_latency_ms": round(sim.p95_latency_ms, 2),
            "p50_latency_ms": round(sim.p50_latency_ms, 2),
            "achieved_rps": round(sim.throughput_achieved_rps, 1),
            "component_utilizations": {
                k: round(v, 1) for k, v in sim.component_utilizations.items()
            },
            "warnings": sim.warnings,
        }

    def get_langchain_tools(self) -> List[Any]:
        """Returns bound LangChain @tool functions for model.bind_tools()."""
        suite = self

        @tool("check_and_benchmark_component")
        def check_and_benchmark_component(
            component_name: str,
            version: str = "latest",
            qps: float = 500.0,
            read_ratio: float = 0.85,
            p95_sla_ms: float = 100.0,
            require_docker: bool = False,
        ) -> Dict[str, Any]:
            """Check ComponentRegistry for a component model and run a bounded benchmark if missing/out-of-range."""
            return suite.check_and_benchmark_component(
                component_name=component_name,
                version=version,
                qps=qps,
                read_ratio=read_ratio,
                p95_sla_ms=p95_sla_ms,
                require_docker=require_docker,
            )

        @tool("run_stress_simulation")
        def run_stress_simulation(
            qps: float = 500.0,
            read_ratio: float = 0.85,
            p95_sla_ms: float = 100.0,
            budget_usd: float = 250.0,
            scale_multiplier: float = 1.0,
        ) -> Dict[str, Any]:
            """Run SimPy discrete-event simulations across candidate architectures under stressed RPS/read-write/SLA parameters."""
            return suite.run_stress_simulation(
                qps=qps,
                read_ratio=read_ratio,
                p95_sla_ms=p95_sla_ms,
                budget_usd=budget_usd,
                scale_multiplier=scale_multiplier,
            )

        @tool("simulate_custom_topology")
        def simulate_custom_topology(
            components: List[Dict[str, Any]],
            read_path: List[str],
            write_path: List[str],
            qps: float = 500.0,
            read_ratio: float = 0.85,
        ) -> Dict[str, Any]:
            """Simulate a custom multi-node TopologyGraph via DynamicSimPyEngine."""
            return suite.simulate_custom_topology(
                components=components,
                read_path=read_path,
                write_path=write_path,
                qps=qps,
                read_ratio=read_ratio,
            )

        return [
            check_and_benchmark_component,
            run_stress_simulation,
            simulate_custom_topology,
        ]
