"""
Generalized Dynamic SimPy Discrete-Event Simulation Engine (Phase 5.3B).
Simulates Poisson request arrival, queueing contention, inter-process network delays,
cache-aside hit/miss short-circuiting, and asynchronous write pipelines
across arbitrary, validated TopologyGraph DAGs.
"""
import logging
import random
from typing import Dict, List, Optional, Any, Tuple
import simpy

from orbit.core.schemas import WorkloadSpec, SimulationResult
from orbit.registry.component_registry import ComponentRegistry
from orbit.catalog.workload_profile import WorkloadProfile
from orbit.sdk.models import (
    TopologyGraph,
    ComponentNode,
    ComponentCategory,
    ConnectionEdge,
)
from orbit.simulation.metrics_collector import SimulationMetricsCollector, RequestTrace

logger = logging.getLogger(__name__)


class DynamicSimPyEngine:
    """
    Generalized discrete-event simulation engine powered by SimPy.
    Traverses arbitrary validated TopologyGraph architectures under stochastic workloads.
    """

    def __init__(self, registry: Optional[ComponentRegistry] = None):
        self.registry = registry or ComponentRegistry()
        self.registry.seed_baseline_data()

    def simulate_topology(
        self,
        topology: TopologyGraph,
        workload: WorkloadSpec,
        duration_seconds: float = 10.0,
        random_seed: int = 42,
    ) -> SimulationResult:
        """
        Executes discrete-event queueing simulation of the provided topology.
        """
        rng = random.Random(random_seed)
        env = simpy.Environment()
        collector = SimulationMetricsCollector(simulation_duration_s=duration_seconds)
        warnings: List[str] = []

        # 1. Component Map & Service Demand Lookup
        node_map: Dict[str, ComponentNode] = {c.id: c for c in topology.components}
        service_demands = self._resolve_service_demands(topology, workload, warnings)

        # 2. Instantiate SimPy Resources for all nodes
        resources: Dict[str, simpy.Resource] = {}
        cpu_resources: Dict[str, simpy.Resource] = {}

        for node in topology.components:
            cap = max(1, node.concurrency_limit)
            resources[node.id] = simpy.Resource(env, capacity=cap)
            collector.register_resource(node.id, cap)

            # Nodes with dedicated CPU scheduling (e.g. database, heavy compute)
            if node.category in (ComponentCategory.DATABASE, ComponentCategory.COMPUTE):
                cpu_cores = max(1, int(round(node.cpu_cores)))
                cpu_resources[node.id] = simpy.Resource(env, capacity=cpu_cores)
                collector.register_resource(f"{node.id}_cpu", cpu_cores)

        # 3. Instantiate Asynchronous Queues and Background Worker Processes
        async_queues: Dict[str, simpy.Store] = {}
        edge_map: Dict[Tuple[str, str], ConnectionEdge] = {
            (e.source_id, e.target_id): e for e in topology.connections
        }

        async_completion_latencies_ms: List[float] = []
        for edge in topology.connections:
            if edge.protocol == "async_event":
                q_key = f"{edge.source_id}->{edge.target_id}"
                q_store = simpy.Store(env, capacity=50000)
                async_queues[q_key] = q_store

                # If target is worker/compute, spawn background drain loops
                target_node = node_map.get(edge.target_id)
                if target_node and target_node.category == ComponentCategory.COMPUTE:
                    worker_cap = max(1, target_node.concurrency_limit)
                    for worker_idx in range(min(worker_cap, 16)):
                        env.process(
                            self._async_drain_process(
                                env=env,
                                worker_id=worker_idx,
                                queue_key=q_key,
                                queue_store=q_store,
                                target_node=target_node,
                                topology=topology,
                                resources=resources,
                                cpu_resources=cpu_resources,
                                service_demands=service_demands,
                                collector=collector,
                                rng=rng,
                                async_completion_latencies_ms=async_completion_latencies_ms,
                            )
                        )

        # 4. Request Arrival Process (Poisson arrival with exponential inter-arrival times)
        arrival_rate = max(1.0, workload.request_rate_rps)

        def request_generator():
            req_id = 0
            while True:
                iat = rng.expovariate(arrival_rate)
                yield env.timeout(iat)
                req_id += 1
                is_read = rng.random() < workload.read_ratio
                path = list(topology.read_path) if is_read else list(topology.write_path)

                env.process(
                    self._handle_request(
                        env=env,
                        req_id=req_id,
                        is_read=is_read,
                        path=path,
                        topology=topology,
                        node_map=node_map,
                        edge_map=edge_map,
                        resources=resources,
                        cpu_resources=cpu_resources,
                        async_queues=async_queues,
                        service_demands=service_demands,
                        workload=workload,
                        collector=collector,
                        rng=rng,
                    )
                )

        env.process(request_generator())
        env.run(until=duration_seconds)

        # 5. Metrics Synthesis
        summary = collector.compute_summary()
        summary["warnings"] = list(set(warnings))

        # Calculate monthly infrastructure cost
        total_cost_usd = self._calculate_topology_cost(topology)

        # Bottleneck detection
        bottleneck = self._identify_bottleneck(summary.get("component_utilizations", {}), topology)

        ack_p95: Optional[float] = None
        comp_p95: Optional[float] = None
        if async_completion_latencies_ms:
            ack_p95 = summary["p95_latency_ms"]
            sorted_comp = sorted(async_completion_latencies_ms)
            idx95 = min(len(sorted_comp) - 1, int(0.95 * (len(sorted_comp) - 1)))
            comp_p95 = round(sorted_comp[idx95], 2)

        return SimulationResult(
            architecture_id=topology.topology_id,
            architecture_name=topology.name,
            throughput_achieved_rps=summary["throughput_achieved_rps"],
            p50_latency_ms=summary["p50_latency_ms"],
            p90_latency_ms=summary["p90_latency_ms"],
            p95_latency_ms=summary["p95_latency_ms"],
            p99_latency_ms=summary["p99_latency_ms"],
            max_latency_ms=summary["max_latency_ms"],
            error_rate_pct=summary["error_rate_pct"],
            total_requests=summary["total_requests"],
            completed_requests=summary["completed_requests"],
            error_count=summary["error_count"],
            avg_queue_length=summary["avg_queue_length"],
            max_queue_length=summary["max_queue_length"],
            component_utilizations=summary["component_utilizations"],
            cache_hit_rate=summary["cache_hit_rate"],
            bottleneck_component=bottleneck,
            estimated_monthly_cost_usd=total_cost_usd,
            simulation_duration_seconds=duration_seconds,
            random_seed=random_seed,
            latency_uncertainty_p95_ms=summary["latency_uncertainty_p95_ms"],
            ack_p95_latency_ms=ack_p95,
            completion_p95_latency_ms=comp_p95,
            warnings=summary["warnings"],
            workload_metrics=summary.get("workload_metrics", {}),
        )

    def simulate_multi_workload(
        self,
        topology: TopologyGraph,
        workloads: List[WorkloadProfile],
        duration_seconds: float = 10.0,
        random_seed: int = 42,
    ) -> SimulationResult:
        """
        Executes concurrent discrete-event queueing simulation of multiple independent workloads
        competing for shared resources across an arbitrary validated TopologyGraph.
        """
        rng = random.Random(random_seed)
        env = simpy.Environment()
        collector = SimulationMetricsCollector(simulation_duration_s=duration_seconds)
        warnings: List[str] = []

        # 1. Component Map & Service Demand Lookup
        node_map: Dict[str, ComponentNode] = {c.id: c for c in topology.components}
        total_rps = sum(w.traffic.arrival_rate_rps for w in workloads)
        synthetic_spec = WorkloadSpec(
            request_rate_rps=max(1.0, total_rps),
            peak_load_factor=1.5,
            read_ratio=0.8,
            write_ratio=0.2,
            p95_latency_target_ms=50.0,
            min_throughput_rps=max(1.0, total_rps * 0.9),
            max_monthly_budget_usd=1000.0,
        )
        service_demands = self._resolve_service_demands(topology, synthetic_spec, warnings)

        # 2. Instantiate SimPy Resources for all nodes
        resources: Dict[str, simpy.Resource] = {}
        cpu_resources: Dict[str, simpy.Resource] = {}

        for node in topology.components:
            cap = max(1, node.concurrency_limit)
            resources[node.id] = simpy.Resource(env, capacity=cap)
            collector.register_resource(node.id, cap)

            if node.category in (ComponentCategory.DATABASE, ComponentCategory.COMPUTE):
                cpu_cores = max(1, int(round(node.cpu_cores)))
                cpu_resources[node.id] = simpy.Resource(env, capacity=cpu_cores)
                collector.register_resource(f"{node.id}_cpu", cpu_cores)

        # 3. Instantiate Asynchronous Queues and Background Worker Processes
        async_queues: Dict[str, simpy.Store] = {}
        edge_map: Dict[Tuple[str, str], ConnectionEdge] = {
            (e.source_id, e.target_id): e for e in topology.connections
        }

        for edge in topology.connections:
            if edge.protocol == "async_event":
                q_key = f"{edge.source_id}->{edge.target_id}"
                q_store = simpy.Store(env, capacity=50000)
                async_queues[q_key] = q_store

                target_node = node_map.get(edge.target_id)
                if target_node and target_node.category == ComponentCategory.COMPUTE:
                    worker_cap = max(1, target_node.concurrency_limit)
                    for worker_idx in range(min(worker_cap, 16)):
                        env.process(
                            self._async_drain_process(
                                env=env,
                                worker_id=worker_idx,
                                queue_key=q_key,
                                queue_store=q_store,
                                target_node=target_node,
                                topology=topology,
                                resources=resources,
                                cpu_resources=cpu_resources,
                                service_demands=service_demands,
                                collector=collector,
                                rng=rng,
                            )
                        )

        # 4. Request Arrival Process for EACH Workload
        req_counter = [0]

        for w_prof in workloads:
            def create_generator(w: WorkloadProfile):
                arrival_rate = max(0.5, w.traffic.arrival_rate_rps)
                read_ratio = w.operations.read_ratio
                cache_hit_rate = w.data.cacheability

                if w.workload_id in topology.workload_routes:
                    w_path = topology.workload_routes[w.workload_id]
                else:
                    w_path = topology.read_path if read_ratio >= 0.5 else topology.write_path

                def proc():
                    while True:
                        iat = rng.expovariate(arrival_rate)
                        yield env.timeout(iat)
                        req_counter[0] += 1
                        r_id = req_counter[0]
                        is_read = rng.random() < read_ratio

                        w_spec = WorkloadSpec(
                            request_rate_rps=arrival_rate,
                            peak_load_factor=w.traffic.burst_multiplier,
                            read_ratio=read_ratio,
                            write_ratio=round(max(0.0, 1.0 - read_ratio), 2),
                            p95_latency_target_ms=w.performance.p95_latency_target_ms,
                            min_throughput_rps=round(arrival_rate * 0.85, 1),
                            max_monthly_budget_usd=500.0,
                            cache_assumed_hit_rate=cache_hit_rate,
                        )

                        env.process(
                            self._handle_request(
                                env=env,
                                req_id=r_id,
                                is_read=is_read,
                                path=list(w_path),
                                topology=topology,
                                node_map=node_map,
                                edge_map=edge_map,
                                resources=resources,
                                cpu_resources=cpu_resources,
                                async_queues=async_queues,
                                service_demands=service_demands,
                                workload=w_spec,
                                collector=collector,
                                rng=rng,
                                workload_id=w.workload_id,
                            )
                        )
                return proc

            env.process(create_generator(w_prof)())

        # 5. Run simulation
        env.run(until=duration_seconds)

        # 6. Metrics Synthesis
        summary = collector.compute_summary()
        summary["warnings"] = list(set(warnings))

        workload_metrics = summary.get("workload_metrics", {})
        for w in workloads:
            wid = w.workload_id
            if wid in workload_metrics:
                sla_target = w.performance.p95_latency_target_ms
                actual_p95 = workload_metrics[wid]["p95_latency_ms"]
                workload_metrics[wid]["p95_sla_target_ms"] = sla_target
                workload_metrics[wid]["sla_compliant"] = actual_p95 <= sla_target

        total_cost_usd = self._calculate_topology_cost(topology)
        bottleneck = self._identify_bottleneck(summary.get("component_utilizations", {}), topology)

        return SimulationResult(
            architecture_id=topology.topology_id,
            architecture_name=topology.name,
            throughput_achieved_rps=summary["throughput_achieved_rps"],
            p50_latency_ms=summary["p50_latency_ms"],
            p90_latency_ms=summary["p90_latency_ms"],
            p95_latency_ms=summary["p95_latency_ms"],
            p99_latency_ms=summary["p99_latency_ms"],
            max_latency_ms=summary["max_latency_ms"],
            error_rate_pct=summary["error_rate_pct"],
            total_requests=summary["total_requests"],
            completed_requests=summary["completed_requests"],
            error_count=summary["error_count"],
            avg_queue_length=summary["avg_queue_length"],
            max_queue_length=summary["max_queue_length"],
            component_utilizations=summary["component_utilizations"],
            cache_hit_rate=summary["cache_hit_rate"],
            bottleneck_component=bottleneck,
            estimated_monthly_cost_usd=total_cost_usd,
            simulation_duration_seconds=duration_seconds,
            random_seed=random_seed,
            latency_uncertainty_p95_ms=summary["latency_uncertainty_p95_ms"],
            warnings=summary["warnings"],
            workload_metrics=workload_metrics,
        )

    def _resolve_service_demands(
        self,
        topology: TopologyGraph,
        workload: WorkloadSpec,
        warnings: List[str],
    ) -> Dict[str, Dict[str, float]]:
        """Resolves empirical service demand baselines for all nodes from ComponentRegistry."""
        demands: Dict[str, Dict[str, float]] = {}

        for node in topology.components:
            cat = node.category
            name_lower = node.model_name.lower()

            if cat == ComponentCategory.DATABASE or "postgres" in name_lower or "mongo" in name_lower:
                # Query calibrated model in registry
                status, model, warns = self.registry.check_compatibility(node.model_name, node.version, workload)
                warnings.extend(warns)

                if model and model.model_type == "piecewise_ridge" and "intercept" in model.fitted_parameters:
                    from orbit.modeling.regression_model import RegressionPerformanceModel
                    p = model.fitted_parameters
                    reg = RegressionPerformanceModel(
                        intercept=p["intercept"],
                        coef_concurrency=p["coef_concurrency"],
                        coef_log_rps=p["coef_log_rps"],
                        coef_is_write=p["coef_is_write"],
                        min_concurrency=p["min_concurrency"],
                        max_concurrency=p["max_concurrency"],
                        min_rps=p["min_rps"],
                        max_rps=p["max_rps"],
                        rmse=p["rmse"],
                    )
                    est_conc = max(
                        int(p.get("min_concurrency", 1)),
                        min(
                            int(p.get("max_concurrency", 32)),
                            max(1, int(round(workload.request_rate_rps * 0.01))),
                        ),
                    )
                    pred_r, _, _ = reg.predict_service_time_ms("read", concurrency=est_conc, offered_rps=workload.request_rate_rps)
                    pred_w, _, _ = reg.predict_service_time_ms("write", concurrency=est_conc, offered_rps=workload.request_rate_rps)
                    demands[node.id] = {"read_ms": max(0.5, pred_r), "write_ms": max(1.0, pred_w)}
                elif model:
                    p = model.fitted_parameters
                    demands[node.id] = {
                        "read_ms": p.get("base_read_service_ms", 2.8),
                        "write_ms": p.get("base_write_service_ms", 6.5),
                    }
                else:
                    demands[node.id] = {"read_ms": 3.0, "write_ms": 7.0}

            elif cat == ComponentCategory.CACHE or "redis" in name_lower:
                status, model, warns = self.registry.check_compatibility(node.model_name, node.version, workload)
                warnings.extend(warns)
                if model:
                    p = model.fitted_parameters
                    demands[node.id] = {
                        "lookup_ms": float(p.get("base_hit_latency_ms", 0.65)),
                        "write_ms": float(p.get("write_ms", p.get("base_hit_latency_ms", 0.65) + 0.10)),
                    }
                else:
                    warnings.append(f"Uncalibrated CACHE node '{node.model_name}:{node.version}' (status={status}); applying conservative fallback.")
                    demands[node.id] = {"lookup_ms": 1.10, "write_ms": 1.25}

            elif cat in (ComponentCategory.INGRESS, ComponentCategory.COMPUTE):
                status, model, warns = self.registry.check_compatibility(node.model_name, node.version, workload)
                warnings.extend(warns)
                if model:
                    p = model.fitted_parameters
                    demands[node.id] = {
                        "route_ms": float(p.get("route_ms", 0.35)),
                        "process_ms": float(p.get("process_ms", 1.20)),
                    }
                else:
                    warnings.append(f"Uncalibrated {cat.value} node '{node.model_name}:{node.version}' (status={status}); using fallback baseline.")
                    demands[node.id] = {"route_ms": 0.50, "process_ms": 1.50}

            elif cat == ComponentCategory.QUEUE:
                status, model, warns = self.registry.check_compatibility(node.model_name, node.version, workload)
                warnings.extend(warns)
                if model:
                    p = model.fitted_parameters
                    demands[node.id] = {
                        "enqueue_ms": float(p.get("enqueue_ms", 0.45)),
                        "dequeue_ms": float(p.get("dequeue_ms", 0.50)),
                    }
                else:
                    warnings.append(f"Uncalibrated QUEUE node '{node.model_name}:{node.version}' (status={status}); using fallback baseline.")
                    demands[node.id] = {"enqueue_ms": 0.70, "dequeue_ms": 0.80}

            elif cat == ComponentCategory.EDGE:
                status, model, warns = self.registry.check_compatibility(node.model_name, node.version, workload)
                warnings.extend(warns)
                if model:
                    p = model.fitted_parameters
                    demands[node.id] = {
                        "edge_hit_ms": float(p.get("edge_hit_latency_ms", p.get("base_hit_latency_ms", 12.0))),
                        "edge_miss_ms": float(p.get("edge_miss_overhead_ms", 2.0)),
                        "edge_hit_rate": float(node.parameters.get("hit_rate", p.get("default_hit_rate", 0.70))),
                    }
                else:
                    warnings.append(f"Uncalibrated EDGE node '{node.model_name}:{node.version}' (status={status}); applying analytical baseline.")
                    demands[node.id] = {
                        "edge_hit_ms": 12.0,
                        "edge_miss_ms": 2.0,
                        "edge_hit_rate": float(node.parameters.get("hit_rate", 0.70)),
                    }

            elif cat == ComponentCategory.STORAGE:
                status, model, warns = self.registry.check_compatibility(node.model_name, node.version, workload)
                warnings.extend(warns)
                if model:
                    p = model.fitted_parameters
                    demands[node.id] = {
                        "read_ms": float(p.get("base_read_service_ms", 20.0)),
                        "write_ms": float(p.get("base_write_service_ms", 35.0)),
                    }
                else:
                    warnings.append(f"Uncalibrated STORAGE node '{node.model_name}:{node.version}' (status={status}); applying analytical baseline.")
                    demands[node.id] = {"read_ms": 20.0, "write_ms": 35.0}

            else:
                status, model, warns = self.registry.check_compatibility(node.model_name, node.version, workload)
                warnings.extend(warns)
                demands[node.id] = {"default_ms": 1.0 if model else 1.5}

        return demands

    def _handle_request(
        self,
        env: simpy.Environment,
        req_id: int,
        is_read: bool,
        path: List[str],
        topology: TopologyGraph,
        node_map: Dict[str, ComponentNode],
        edge_map: Dict[Tuple[str, str], ConnectionEdge],
        resources: Dict[str, simpy.Resource],
        cpu_resources: Dict[str, simpy.Resource],
        async_queues: Dict[str, simpy.Store],
        service_demands: Dict[str, Dict[str, float]],
        workload: WorkloadSpec,
        collector: SimulationMetricsCollector,
        rng: random.Random,
        workload_id: Optional[str] = None,
    ):
        arrival_s = env.now
        is_cache_hit = None
        success = True
        error_type = None

        prev_node_id: Optional[str] = None
        path_idx = 0

        while path_idx < len(path):
            node_id = path[path_idx]
            node = node_map[node_id]
            res = resources[node_id]

            # Inter-node network hop latency
            if prev_node_id:
                edge = edge_map.get((prev_node_id, node_id))
                hop_delay_s = (edge.network_latency_ms / 1000.0) if edge else 0.0005
                yield env.timeout(hop_delay_s)

            # Asynchronous Queue Decoupling
            # If the outgoing connection to this node is an async queue, client execution returns early!
            if prev_node_id:
                q_key = f"{prev_node_id}->{node_id}"
                if q_key in async_queues:
                    # Enqueue payload and return immediate acknowledgment to client
                    q_store = async_queues[q_key]
                    enqueue_start = env.now
                    with res.request() as q_req:
                        yield q_req
                        eq_lat_s = service_demands.get(prev_node_id, {}).get("enqueue_ms", 0.45) / 1000.0
                        yield env.timeout(eq_lat_s)
                        collector.record_busy_time(prev_node_id, eq_lat_s)
                        yield q_store.put({"req_id": req_id, "timestamp": env.now, "arrival_s": arrival_s, "remaining_path": path[path_idx:]})

                    # Write client receives immediate response
                    break

            # Contention: acquire node concurrency slot
            collector.record_queue_length(node_id, len(res.queue))
            with res.request() as comp_req:
                yield comp_req

                # Edge / CDN Behavior (Outer PoP short-circuit for cacheable reads)
                if node.category == ComponentCategory.EDGE and is_read:
                    edge_dem = service_demands.get(node_id, {})
                    edge_hit_rate = float(edge_dem.get("edge_hit_rate", 0.70))
                    is_edge_hit = rng.random() < edge_hit_rate
                    collector.record_cache_access(is_edge_hit)
                    if is_edge_hit:
                        is_cache_hit = True
                        edge_ms = float(edge_dem.get("edge_hit_ms", 12.0))
                        edge_s = max(0.0005, (edge_ms * rng.uniform(0.80, 1.25)) / 1000.0)
                        yield env.timeout(edge_s)
                        collector.record_busy_time(node_id, edge_s)
                        break
                    else:
                        miss_ms = float(edge_dem.get("edge_miss_ms", 2.0))
                        miss_s = max(0.0002, (miss_ms * rng.uniform(0.85, 1.20)) / 1000.0)
                        yield env.timeout(miss_s)
                        collector.record_busy_time(node_id, miss_s)
                        prev_node_id = node_id
                        path_idx += 1
                        continue

                # Cache Behavior (Short-circuit on hit for reads, using resolved registry latency)
                if node.category == ComponentCategory.CACHE and is_read:
                    hit_rate = workload.cache_assumed_hit_rate
                    is_cache_hit = rng.random() < hit_rate
                    collector.record_cache_access(is_cache_hit)

                    base_lookup_ms = float(service_demands.get(node_id, {}).get("lookup_ms", 0.65))
                    lookup_s = max(0.0001, (base_lookup_ms * rng.uniform(0.80, 1.20)) / 1000.0)
                    yield env.timeout(lookup_s)
                    collector.record_busy_time(node_id, lookup_s)

                    if is_cache_hit:
                        # Cache Hit: request is completely satisfied, short-circuit remaining path!
                        break
                    else:
                        # Cache Miss: proceed down the remaining path to database
                        prev_node_id = node_id
                        path_idx += 1
                        continue

                # Database & Storage Processing
                if node.category == ComponentCategory.DATABASE:
                    demand_ms = service_demands.get(node_id, {}).get("read_ms" if is_read else "write_ms", 3.0)
                    # Exponential or log-normal variance in query execution
                    actual_demand_s = max(0.0005, rng.expovariate(1.0 / (demand_ms / 1000.0)))

                    # Database CPU resource contention
                    if node_id in cpu_resources:
                        with cpu_resources[node_id].request() as cpu_req:
                            yield cpu_req
                            yield env.timeout(actual_demand_s)
                            collector.record_busy_time(f"{node_id}_cpu", actual_demand_s)
                    else:
                        yield env.timeout(actual_demand_s)
                    collector.record_busy_time(node_id, actual_demand_s)

                elif node.category == ComponentCategory.STORAGE:
                    storage_ms = service_demands.get(node_id, {}).get("read_ms" if is_read else "write_ms", 20.0)
                    storage_s = max(0.001, (storage_ms * rng.uniform(0.75, 1.35)) / 1000.0)
                    yield env.timeout(storage_s)
                    collector.record_busy_time(node_id, storage_s)

                elif node.category == ComponentCategory.QUEUE:
                    q_ms = service_demands.get(node_id, {}).get("enqueue_ms", 0.70)
                    q_s = max(0.0002, (q_ms * rng.uniform(0.85, 1.25)) / 1000.0)
                    yield env.timeout(q_s)
                    collector.record_busy_time(node_id, q_s)

                elif node.category == ComponentCategory.INGRESS:
                    # Ingress JSON serialization / routing overhead
                    api_overhead_s = rng.uniform(0.0002, 0.0005)
                    yield env.timeout(api_overhead_s)
                    collector.record_busy_time(node_id, api_overhead_s)

                elif node.category == ComponentCategory.COMPUTE:
                    comp_s = rng.uniform(0.0008, 0.0020)
                    yield env.timeout(comp_s)
                    collector.record_busy_time(node_id, comp_s)

                elif node.category == ComponentCategory.CACHE and not is_read:
                    write_ms = float(service_demands.get(node_id, {}).get("write_ms", 0.75))
                    w_s = max(0.0001, (write_ms * rng.uniform(0.85, 1.20)) / 1000.0)
                    yield env.timeout(w_s)
                    collector.record_busy_time(node_id, w_s)

                else:
                    # Default generic node delay
                    gen_ms = float(service_demands.get(node_id, {}).get("default_ms", 1.0))
                    gen_s = max(0.0002, gen_ms / 1000.0)
                    yield env.timeout(gen_s)
                    collector.record_busy_time(node_id, gen_s)

            prev_node_id = node_id
            path_idx += 1

        # Completed: record client end-to-end response latency
        latency_ms = max(0.1, (env.now - arrival_s) * 1000.0)
        collector.record_request(
            RequestTrace(
                request_id=req_id,
                op_type="read" if is_read else "write",
                arrival_time_s=arrival_s,
                completion_time_s=env.now,
                latency_ms=latency_ms,
                success=success,
                error_type=error_type,
                cache_hit=is_cache_hit,
                workload_id=workload_id,
            )
        )

    def _async_drain_process(
        self,
        env: simpy.Environment,
        worker_id: int,
        queue_key: str,
        queue_store: simpy.Store,
        target_node: ComponentNode,
        topology: TopologyGraph,
        resources: Dict[str, simpy.Resource],
        cpu_resources: Dict[str, simpy.Resource],
        service_demands: Dict[str, Dict[str, float]],
        collector: SimulationMetricsCollector,
        rng: random.Random,
        async_completion_latencies_ms: Optional[List[float]] = None,
    ):
        """Background async consumer draining message queue to persistent storage."""
        while True:
            item = yield queue_store.get()
            rem_path = item.get("remaining_path", [])

            # Account for queue dequeue overhead if source edge came from a queue node
            src_id = queue_key.split("->", 1)[0] if "->" in queue_key else ""
            if src_id and src_id in service_demands and "dequeue_ms" in service_demands[src_id]:
                dq_s = max(0.0001, service_demands[src_id]["dequeue_ms"] / 1000.0)
                yield env.timeout(dq_s)
                collector.record_busy_time(src_id, dq_s)

            # Execute remaining writes down to DB / storage
            for n_id in rem_path:
                if n_id not in resources:
                    continue
                with resources[n_id].request() as comp_req:
                    yield comp_req
                    if n_id == target_node.id and target_node.category == ComponentCategory.COMPUTE:
                        worker_ms = service_demands.get(n_id, {}).get("process_ms", 1.2)
                        w_s = max(0.0003, (worker_ms * rng.uniform(0.85, 1.25)) / 1000.0)
                    else:
                        db_write_ms = service_demands.get(n_id, {}).get("write_ms", 6.0)
                        w_s = max(0.001, rng.expovariate(1.0 / (db_write_ms / 1000.0)))

                    if n_id in cpu_resources:
                        with cpu_resources[n_id].request() as cpu_req:
                            yield cpu_req
                            yield env.timeout(w_s)
                            collector.record_busy_time(f"{n_id}_cpu", w_s)
                    else:
                        yield env.timeout(w_s)
                    collector.record_busy_time(n_id, w_s)
            if async_completion_latencies_ms is not None and "arrival_s" in item:
                async_completion_latencies_ms.append((env.now - item["arrival_s"]) * 1000.0)

    def _calculate_topology_cost(self, topology: TopologyGraph, offered_rps: float = 0.0) -> float:
        """Computes aggregate monthly infrastructure cost from ComponentProfile catalog."""
        from orbit.catalog.component_profiles import estimate_component_monthly_cost
        from orbit.core.schemas import ComponentType

        cat_to_type = {
            ComponentCategory.INGRESS: ComponentType.API,
            ComponentCategory.CACHE: ComponentType.CACHE,
            ComponentCategory.DATABASE: ComponentType.DATABASE,
            ComponentCategory.QUEUE: ComponentType.QUEUE,
            ComponentCategory.COMPUTE: ComponentType.WORKER,
            ComponentCategory.STORAGE: ComponentType.STORAGE,
            ComponentCategory.EDGE: ComponentType.EDGE,
        }
        total = 0.0
        for node in topology.components:
            if node.monthly_cost_override_usd is not None:
                total += node.monthly_cost_override_usd
                continue
            total += estimate_component_monthly_cost(
                name_or_alias=node.model_name,
                cpu_cores=node.cpu_cores,
                memory_mb=node.memory_mb,
                offered_rps=offered_rps,
                component_type=cat_to_type.get(node.category),
            )
        return round(total, 2)

    def _identify_bottleneck(self, utilizations: Dict[str, float], topology: TopologyGraph) -> str:
        """Identifies primary bottleneck component from utilization metrics."""
        if not utilizations:
            return "network"
        max_id, max_util = max(utilizations.items(), key=lambda kv: kv[1])
        if max_util > 0.65:
            # Map back to human name
            clean_id = max_id.replace("_cpu", "")
            return clean_id.upper()
        return "NETWORK"
