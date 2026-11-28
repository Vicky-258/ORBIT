"""Tests for P1 features: extended topologies (Read Replicas, Edge CDN) and Cloud Tier Calibrator."""
from fastapi.testclient import TestClient

from orbit.api.app import app
from orbit.core.cloud_tiers import calibrate_architecture_for_tier, list_cloud_tiers
from orbit.generator.candidate_generator import ArchitectureGenerator


def test_extended_topologies_generation():
    gen = ArchitectureGenerator()
    # Default remains backward compatible (3 core + optional unsupported)
    default_cands = gen.generate_candidates()
    assert len(default_cands) == 3

    # Extended includes Read Replicas (D) and Edge CDN (E)
    ext_cands = gen.generate_candidates(include_extended=True)
    ids = {c.id for c in ext_cands}
    assert "arch_d_replicas" in ids
    assert "arch_e_cdn" in ids
    assert len(ext_cands) == 5


def test_cloud_tier_calibrator_logic_and_endpoints():
    tiers = list_cloud_tiers()
    assert len(tiers) >= 4

    aws_prod = calibrate_architecture_for_tier(
        tier_id="aws_production",
        architecture_id="arch_b_cached",
        offered_rps=500.0,
        read_ratio=0.9,
    )
    assert aws_prod["calibrated_monthly_cost_usd"] == 176.0
    assert aws_prod["max_connections"] == 90
    assert aws_prod["headroom_status"] == "Healthy"

    client = TestClient(app)
    res_tiers = client.get("/api/cloud/tiers")
    assert res_tiers.status_code == 200
    assert len(res_tiers.json()["tiers"]) >= 4

    res_cal = client.post(
        "/api/cloud/calibrate",
        json={
            "tier_id": "gcp_production",
            "architecture_id": "arch_e_cdn",
            "offered_rps": 1200.0,
            "read_ratio": 0.9,
        },
    )
    assert res_cal.status_code == 200
    body = res_cal.json()
    assert body["tier"]["provider"] == "GCP"
    assert body["estimated_db_rps"] < 300.0
