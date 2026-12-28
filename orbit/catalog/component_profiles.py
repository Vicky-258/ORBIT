"""
Declarative ComponentProfile Catalog for ORBIT.

Single source of truth for infrastructure component performance priors,
resource defaults, cost models, aliases, governance lookup names, and
epistemic provenance labels (MEASURED_BENCHMARK, SYNTHETIC_FIXTURE,
ANALYTICAL_ESTIMATE).
"""
from enum import Enum
from typing import Dict, List, Optional, Set

from pydantic import BaseModel, Field

from orbit.core.schemas import ComponentType


class ModelProvenance(str, Enum):
    """Epistemic provenance label for a component performance profile."""
    MEASURED_BENCHMARK = "MEASURED_BENCHMARK"
    SYNTHETIC_FIXTURE = "SYNTHETIC_FIXTURE"
    ANALYTICAL_ESTIMATE = "ANALYTICAL_ESTIMATE"


class CostModelType(str, Enum):
    """Pricing model classification for a component."""
    INSTANCE = "instance"
    PER_MILLION_REQUESTS = "per_million_requests"
    PER_GB_EGRESS = "per_gb_egress"
    HYBRID = "hybrid"


class ComponentProfile(BaseModel):
    """Declarative specification for a simulatable infrastructure component."""
    profile_id: str
    display_name: str
    category: ComponentType
    aliases: List[str] = Field(default_factory=list)
    default_version: str = "latest"
    env_fingerprint: str = "fixture:simulated-default"

    # Synthetic / analytical performance priors
    base_read_ms: float = Field(gt=0.0)
    base_write_ms: float = Field(gt=0.0)
    saturation_rps: float = Field(gt=0.0)
    default_hit_rate: Optional[float] = Field(default=None, ge=0.0, le=1.0)

    # Default sizing
    default_cpu_cores: float = Field(default=2.0, gt=0.0)
    default_memory_mb: int = Field(default=2048, gt=0)
    default_concurrency: int = Field(default=25, ge=1)

    # Cost model
    cost_model: CostModelType = CostModelType.INSTANCE
    base_monthly_usd: float = Field(default=0.0, ge=0.0)
    cost_per_million_requests_usd: float = Field(default=0.0, ge=0.0)

    # Governance & provenance
    allow_benchmark: bool = True
    builtin_without_registry_model: bool = False
    provenance: ModelProvenance = ModelProvenance.SYNTHETIC_FIXTURE
    description: str = ""
    failure_mode: str = "Resource saturation & queuing buildup"


COMPONENT_PROFILE_CATALOG: Dict[str, ComponentProfile] = {
    "api_service": ComponentProfile(
        profile_id="api_service",
        display_name="API Service (FastAPI)",
        category=ComponentType.API,
        aliases=["api", "fastapi", "api_gateway", "fastapi_api", "ingress"],
        default_version="fastapi:0.110",
        env_fingerprint="fixture:simulated-api-2cpu-1024mb",
        base_read_ms=0.35,
        base_write_ms=0.45,
        saturation_rps=4000.0,
        default_cpu_cores=2.0,
        default_memory_mb=1024,
        default_concurrency=32,
        cost_model=CostModelType.INSTANCE,
        base_monthly_usd=0.0,
        allow_benchmark=False,
        builtin_without_registry_model=True,
        provenance=ModelProvenance.ANALYTICAL_ESTIMATE,
        description="Stateless HTTP/gRPC API tier handling routing and serialization.",
        failure_mode="Worker thread pool exhaustion & CPU saturation",
    ),
    "async_worker": ComponentProfile(
        profile_id="async_worker",
        display_name="Background Worker (Celery)",
        category=ComponentType.WORKER,
        aliases=["worker", "celery", "background_worker"],
        default_version="celery:5.3",
        env_fingerprint="fixture:simulated-worker-1cpu-512mb",
        base_read_ms=1.2,
        base_write_ms=2.0,
        saturation_rps=1500.0,
        default_cpu_cores=1.0,
        default_memory_mb=512,
        default_concurrency=8,
        cost_model=CostModelType.INSTANCE,
        base_monthly_usd=0.0,
        allow_benchmark=False,
        builtin_without_registry_model=True,
        provenance=ModelProvenance.ANALYTICAL_ESTIMATE,
        description="Asynchronous consumer draining background jobs from a queue or stream.",
        failure_mode="Worker starvation & rising consumer lag",
    ),
    "postgres_db": ComponentProfile(
        profile_id="postgres_db",
        display_name="PostgreSQL 16",
        category=ComponentType.DATABASE,
        aliases=["postgres", "postgresql", "pg", "rdbms"],
        default_version="postgres:16-alpine",
        env_fingerprint="fixture:simulated-2cpu-2048mb",
        base_read_ms=2.6,
        base_write_ms=6.2,
        saturation_rps=600.0,
        default_cpu_cores=2.0,
        default_memory_mb=2048,
        default_concurrency=25,
        cost_model=CostModelType.INSTANCE,
        base_monthly_usd=25.0,
        allow_benchmark=True,
        provenance=ModelProvenance.SYNTHETIC_FIXTURE,
        description="ACID-compliant relational database (supports live Docker pgbench when available).",
        failure_mode="PostgreSQL connection pool starvation & lock contention",
    ),
    "postgres_replica": ComponentProfile(
        profile_id="postgres_replica",
        display_name="PostgreSQL Read Replica",
        category=ComponentType.DATABASE,
        aliases=["replica", "read_replica", "pg_replica"],
        default_version="postgres:16-replica",
        env_fingerprint="fixture:simulated-replica-4cpu-4096mb",
        base_read_ms=2.9,
        base_write_ms=6.5,
        saturation_rps=1100.0,
        default_cpu_cores=4.0,
        default_memory_mb=4096,
        default_concurrency=50,
        cost_model=CostModelType.INSTANCE,
        base_monthly_usd=35.0,
        allow_benchmark=True,
        provenance=ModelProvenance.SYNTHETIC_FIXTURE,
        description="Dedicated read replica scaling read throughput with eventual read-after-write lag.",
        failure_mode="Replica lag & primary write bottleneck",
    ),
    "redis_cache": ComponentProfile(
        profile_id="redis_cache",
        display_name="Redis 7.2 Cache",
        category=ComponentType.CACHE,
        aliases=["redis", "cache", "elasticache"],
        default_version="redis:7.2-alpine",
        env_fingerprint="fixture:simulated-1cpu-1024mb",
        base_read_ms=0.5,
        base_write_ms=0.8,
        saturation_rps=7500.0,
        default_hit_rate=0.85,
        default_cpu_cores=1.0,
        default_memory_mb=1024,
        default_concurrency=100,
        cost_model=CostModelType.INSTANCE,
        base_monthly_usd=15.0,
        allow_benchmark=True,
        provenance=ModelProvenance.SYNTHETIC_FIXTURE,
        description="In-memory key-value cache shielding databases from read-heavy bursts.",
        failure_mode="Cache invalidation overhead, eviction churn & stampede",
    ),
    "memcached_cache": ComponentProfile(
        profile_id="memcached_cache",
        display_name="Memcached",
        category=ComponentType.CACHE,
        aliases=["memcached", "memcache"],
        default_version="memcached:1.6-alpine",
        env_fingerprint="fixture:simulated-memcache-1cpu-1024mb",
        base_read_ms=0.45,
        base_write_ms=0.65,
        saturation_rps=8200.0,
        default_hit_rate=0.82,
        default_cpu_cores=1.0,
        default_memory_mb=1024,
        default_concurrency=120,
        cost_model=CostModelType.INSTANCE,
        base_monthly_usd=12.0,
        allow_benchmark=True,
        provenance=ModelProvenance.ANALYTICAL_ESTIMATE,
        description="Multi-threaded ephemeral in-memory cache for simple string/object lookups.",
        failure_mode="Slab eviction pressure & cold-start miss storms",
    ),
    "mongodb_cluster": ComponentProfile(
        profile_id="mongodb_cluster",
        display_name="MongoDB 7.0",
        category=ComponentType.DATABASE,
        aliases=["mongo", "mongodb", "document_db"],
        default_version="mongodb:7.0-cluster",
        env_fingerprint="fixture:simulated-2cpu-2048mb",
        base_read_ms=3.2,
        base_write_ms=4.8,
        saturation_rps=520.0,
        default_cpu_cores=2.0,
        default_memory_mb=2048,
        default_concurrency=25,
        cost_model=CostModelType.INSTANCE,
        base_monthly_usd=30.0,
        allow_benchmark=True,
        provenance=ModelProvenance.SYNTHETIC_FIXTURE,
        description="Document-oriented NoSQL store optimized for flexible schemas and write bursts.",
        failure_mode="Working-set eviction & replica-set write concern latency",
    ),
    "kafka_broker": ComponentProfile(
        profile_id="kafka_broker",
        display_name="Apache Kafka",
        category=ComponentType.QUEUE,
        aliases=["kafka", "kafka_queue", "event_stream"],
        default_version="kafka:3.7",
        env_fingerprint="fixture:simulated-kafka-2cpu-4096mb",
        base_read_ms=1.2,
        base_write_ms=1.8,
        saturation_rps=6000.0,
        default_cpu_cores=2.0,
        default_memory_mb=4096,
        default_concurrency=200,
        cost_model=CostModelType.INSTANCE,
        base_monthly_usd=25.0,
        allow_benchmark=True,
        builtin_without_registry_model=True,
        provenance=ModelProvenance.SYNTHETIC_FIXTURE,
        description="Distributed partitioned append-only log for high-throughput async streaming.",
        failure_mode="Partition skew & rising consumer group lag",
    ),
    "rabbitmq_broker": ComponentProfile(
        profile_id="rabbitmq_broker",
        display_name="RabbitMQ",
        category=ComponentType.QUEUE,
        aliases=["rabbitmq", "rabbit", "amqp", "redis_queue"],
        default_version="rabbitmq:3.13-alpine",
        env_fingerprint="fixture:simulated-rabbitmq-1cpu-1024mb",
        base_read_ms=0.8,
        base_write_ms=1.1,
        saturation_rps=3200.0,
        default_cpu_cores=1.0,
        default_memory_mb=1024,
        default_concurrency=150,
        cost_model=CostModelType.INSTANCE,
        base_monthly_usd=18.0,
        allow_benchmark=True,
        builtin_without_registry_model=True,
        provenance=ModelProvenance.ANALYTICAL_ESTIMATE,
        description="AMQP work-queue broker for task routing, retries, and dead-letter queues.",
        failure_mode="Unacked message backlog & broker memory alarms",
    ),
    "cdn_edge": ComponentProfile(
        profile_id="cdn_edge",
        display_name="Edge CDN",
        category=ComponentType.EDGE,
        aliases=["cdn", "edge", "cloudflare", "cloudfront"],
        default_version="edge:v1",
        env_fingerprint="fixture:simulated-edge-pop",
        base_read_ms=12.0,
        base_write_ms=18.0,
        saturation_rps=15000.0,
        default_hit_rate=0.70,
        default_cpu_cores=1.0,
        default_memory_mb=512,
        default_concurrency=500,
        cost_model=CostModelType.PER_GB_EGRESS,
        base_monthly_usd=20.0,
        cost_per_million_requests_usd=0.75,
        allow_benchmark=True,
        provenance=ModelProvenance.ANALYTICAL_ESTIMATE,
        description="Global edge PoP cache offloading static and cacheable read traffic before origin.",
        failure_mode="Cache purge storms & origin shield saturation",
    ),
    "elasticsearch_cluster": ComponentProfile(
        profile_id="elasticsearch_cluster",
        display_name="Elasticsearch / OpenSearch",
        category=ComponentType.SEARCH,
        aliases=["elasticsearch", "elastic", "opensearch", "search"],
        default_version="opensearch:2.13",
        env_fingerprint="fixture:simulated-search-4cpu-8192mb",
        base_read_ms=8.5,
        base_write_ms=14.0,
        saturation_rps=900.0,
        default_cpu_cores=4.0,
        default_memory_mb=8192,
        default_concurrency=64,
        cost_model=CostModelType.INSTANCE,
        base_monthly_usd=65.0,
        allow_benchmark=True,
        provenance=ModelProvenance.ANALYTICAL_ESTIMATE,
        description="Full-text inverted index engine for complex filtering, facets, and fuzzy search.",
        failure_mode="JVM GC pauses & segment merge I/O saturation",
    ),
    "s3_storage": ComponentProfile(
        profile_id="s3_storage",
        display_name="Object Storage (S3 / GCS)",
        category=ComponentType.STORAGE,
        aliases=["s3", "gcs", "blob", "object_storage", "storage"],
        default_version="s3:v1",
        env_fingerprint="fixture:simulated-object-storage",
        base_read_ms=22.0,
        base_write_ms=38.0,
        saturation_rps=1200.0,
        default_cpu_cores=1.0,
        default_memory_mb=512,
        default_concurrency=200,
        cost_model=CostModelType.HYBRID,
        base_monthly_usd=10.0,
        cost_per_million_requests_usd=0.40,
        allow_benchmark=True,
        provenance=ModelProvenance.ANALYTICAL_ESTIMATE,
        description="Durable blob storage for media assets, user uploads, backups, and cold archives.",
        failure_mode="High tail latency on cold reads & egress bandwidth throttling",
    ),
}


def resolve_component_profile(name_or_alias: str) -> Optional[ComponentProfile]:
    """Resolve a component profile by exact ID, alias, or substring fallback."""
    key = (name_or_alias or "").strip().lower()
    if not key:
        return None
    if key in COMPONENT_PROFILE_CATALOG:
        return COMPONENT_PROFILE_CATALOG[key]
    for profile in COMPONENT_PROFILE_CATALOG.values():
        if key in profile.aliases:
            return profile
    for profile in COMPONENT_PROFILE_CATALOG.values():
        if any(alias in key for alias in profile.aliases):
            return profile
    return None


def list_component_profiles(category: Optional[ComponentType] = None) -> List[ComponentProfile]:
    """Return all registered ComponentProfiles, optionally filtered by ComponentType."""
    profiles = list(COMPONENT_PROFILE_CATALOG.values())
    if category is not None:
        return [p for p in profiles if p.category == category]
    return profiles


def get_allowed_benchmark_components() -> Set[str]:
    """Return canonical profile IDs authorized for synthetic/live benchmark campaigns."""
    return {p.profile_id for p in COMPONENT_PROFILE_CATALOG.values() if p.allow_benchmark}


def estimate_component_monthly_cost(
    name_or_alias: str,
    cpu_cores: float,
    memory_mb: int,
    vcpu_monthly_usd: float = 24.0,
    memory_gb_monthly_usd: float = 4.0,
    offered_rps: float = 0.0,
    component_type: Optional[ComponentType] = None,
) -> float:
    """Compute monthly infrastructure cost from the ComponentProfile catalog."""
    profile = resolve_component_profile(name_or_alias)
    compute_cost = (cpu_cores * vcpu_monthly_usd) + ((memory_mb / 1024.0) * memory_gb_monthly_usd)

    if profile is not None:
        req_cost = 0.0
        if profile.cost_per_million_requests_usd > 0.0 and offered_rps > 0.0:
            monthly_requests_m = (offered_rps * 2_592_000.0) / 1_000_000.0
            req_cost = monthly_requests_m * profile.cost_per_million_requests_usd
        return round(compute_cost + profile.base_monthly_usd + req_cost, 2)

    # Category fallback for unknown custom components
    base = 0.0
    if component_type == ComponentType.CACHE:
        base = 15.0
    elif component_type == ComponentType.DATABASE:
        base = 25.0
    elif component_type == ComponentType.QUEUE:
        base = 25.0
    elif component_type == ComponentType.STORAGE:
        base = 10.0
    elif component_type == ComponentType.EDGE:
        base = 20.0
    elif component_type == ComponentType.SEARCH:
        base = 65.0
    return round(compute_cost + base, 2)
