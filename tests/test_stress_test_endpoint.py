from fastapi.testclient import TestClient
from orbit.api.app import app

client = TestClient(app)

def test_stress_test_endpoint_baseline():
    payload = {
        "base_workload": {
            "request_rate_rps": 500,
            "p95_latency_target_ms": 100,
            "max_monthly_budget_usd": 250,
            "read_ratio": 0.85,
            "write_ratio": 0.15,
        },
        "scale_multiplier": 2.0,
        "include_multi_step_curve": True,
    }
    response = client.post("/api/simulation/stress-test", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["stressed_workload"]["effective_qps"] == 1000
    assert len(data["candidates"]) >= 3
    assert len(data["curve"]) >= 5
    assert "breaking_points" in data
    assert "verdict" in data
    assert "arch_a_simple" in data["breaking_points"]

def test_stress_test_high_concurrency():
    payload = {
        "qps": 2000,
        "p95_sla_ms": 50,
        "scale_multiplier": 1.0,
        "include_multi_step_curve": False,
    }
    response = client.post("/api/simulation/stress-test", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["stressed_workload"]["effective_qps"] == 2000
    assert "winner" in data
