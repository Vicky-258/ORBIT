"""
Cloud Provider & Hardware Instance Tier Catalog (AWS / GCP).
Maps abstract vCPU / RAM / concurrency specs to real-world cloud SKUs and monthly pricing.
"""
from typing import Dict, Any, List


CLOUD_TIERS: Dict[str, Dict[str, Any]] = {
    "aws_starter": {
        "id": "aws_starter",
        "provider": "AWS",
        "label": "AWS Starter",
        "api_sku": "ECS Fargate (1 vCPU, 2GB)",
        "cache_sku": "ElastiCache cache.t4g.micro",
        "db_sku": "RDS db.t4g.small (2 vCPU, 2GB)",
        "api_vcpu": 1.0,
        "db_vcpu": 2.0,
        "db_ram_gb": 2.0,
        "db_max_connections": 45,
        "monthly_api_usd": 36.0,
        "monthly_cache_usd": 14.0,
        "monthly_db_usd": 32.0,
        "monthly_queue_usd": 12.0,
        "notes": "Cost-optimized burstable Graviton3 tier for < 250 RPS workloads.",
    },
    "aws_production": {
        "id": "aws_production",
        "provider": "AWS",
        "label": "AWS Production",
        "api_sku": "ECS Fargate (2 vCPU, 4GB)",
        "cache_sku": "ElastiCache cache.t4g.small",
        "db_sku": "RDS db.t4g.medium (2 vCPU, 4GB)",
        "api_vcpu": 2.0,
        "db_vcpu": 2.0,
        "db_ram_gb": 4.0,
        "db_max_connections": 90,
        "monthly_api_usd": 72.0,
        "monthly_cache_usd": 29.0,
        "monthly_db_usd": 75.0,
        "monthly_queue_usd": 24.0,
        "notes": "Balanced production tier calibrated for 250–1,000 RPS workloads.",
    },
    "aws_scale": {
        "id": "aws_scale",
        "provider": "AWS",
        "label": "AWS High-Memory",
        "api_sku": "ECS Fargate (4 vCPU, 8GB)",
        "cache_sku": "ElastiCache cache.r6g.large",
        "db_sku": "RDS db.r6g.large (2 vCPU, 16GB)",
        "api_vcpu": 4.0,
        "db_vcpu": 2.0,
        "db_ram_gb": 16.0,
        "db_max_connections": 250,
        "monthly_api_usd": 144.0,
        "monthly_cache_usd": 118.0,
        "monthly_db_usd": 195.0,
        "monthly_queue_usd": 45.0,
        "notes": "Memory-optimized Graviton2 tier for > 1,000 RPS or large working sets.",
    },
    "gcp_production": {
        "id": "gcp_production",
        "provider": "GCP",
        "label": "GCP Cloud Run + SQL",
        "api_sku": "Cloud Run (2 vCPU, 2GB)",
        "cache_sku": "Memorystore Basic (1GB)",
        "db_sku": "Cloud SQL db-custom-2-4096",
        "api_vcpu": 2.0,
        "db_vcpu": 2.0,
        "db_ram_gb": 4.0,
        "db_max_connections": 100,
        "monthly_api_usd": 64.0,
        "monthly_cache_usd": 35.0,
        "monthly_db_usd": 82.0,
        "monthly_queue_usd": 20.0,
        "notes": "Serverless auto-scaling ingress with managed Cloud SQL Postgres.",
    },
}


def list_cloud_tiers() -> List[Dict[str, Any]]:
    """Return all available cloud provider hardware tiers."""
    return list(CLOUD_TIERS.values())


def calibrate_architecture_for_tier(
    tier_id: str,
    architecture_id: str,
    offered_rps: float = 500.0,
    read_ratio: float = 0.85,
) -> Dict[str, Any]:
    """Compute grounded monthly cost, DB connection utilization, and vCPU headroom for a tier."""
    tier = CLOUD_TIERS.get(tier_id) or CLOUD_TIERS["aws_production"]
    arch_lower = (architecture_id or "").lower()

    has_cache = "cached" in arch_lower or "async" in arch_lower or "cdn" in arch_lower
    has_queue = "async" in arch_lower
    has_replica = "replica" in arch_lower

    total_cost = tier["monthly_api_usd"] + tier["monthly_db_usd"]
    if has_cache:
        total_cost += tier["monthly_cache_usd"]
    if has_queue:
        total_cost += tier["monthly_queue_usd"]
    if has_replica:
        total_cost += round(tier["monthly_db_usd"] * 0.85, 2)

    # Estimate effective DB RPS after cache/CDN offload
    if "cdn" in arch_lower:
        db_rps = offered_rps * (1.0 - read_ratio * 0.92)
    elif has_cache:
        db_rps = offered_rps * (1.0 - read_ratio * 0.85)
    elif has_replica:
        db_rps = offered_rps * (1.0 - read_ratio * 0.45)
    else:
        db_rps = offered_rps

    # Little's Law estimate: L = lambda * W (avg DB query ~6ms = 0.006s)
    est_active_conns = max(1, round(db_rps * 0.008))
    max_conns = tier["db_max_connections"]
    conn_util_pct = min(100.0, round((est_active_conns / max_conns) * 100.0, 1))
    cpu_util_pct = min(100.0, round((db_rps / (tier["db_vcpu"] * 220.0)) * 100.0, 1))

    return {
        "tier": tier,
        "architecture_id": architecture_id,
        "has_cache": has_cache,
        "has_queue": has_queue,
        "queue_sku": "Managed Kafka / SQS" if tier["provider"] == "AWS" else "Cloud Pub/Sub" if has_queue else None,
        "calibrated_monthly_cost_usd": round(total_cost, 2),
        "estimated_db_rps": round(db_rps, 1),
        "estimated_active_connections": est_active_conns,
        "max_connections": max_conns,
        "connection_pool_utilization_pct": conn_util_pct,
        "estimated_db_cpu_pct": cpu_util_pct,
        "headroom_status": "Healthy" if conn_util_pct < 70 and cpu_util_pct < 75 else "Near Saturation",
    }
