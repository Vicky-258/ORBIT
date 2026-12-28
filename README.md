# ORBIT — Orchestrated Reasoning and Benchmarking for Infrastructure Testing

[![Python 3.12](https://img.shields.io/badge/python-3.12+-blue.svg)](https://www.python.org/downloads/)
[![React 18](https://img.shields.io/badge/UI-React%2018%20%2B%20Vite-61DAFB.svg)](frontend/)
[![FastAPI](https://img.shields.io/badge/API-FastAPI-009688.svg)](https://fastapi.tiangolo.com/)
[![SimPy](https://img.shields.io/badge/simulation-SimPy%204.1-orange.svg)](https://simpy.readthedocs.io/)
[![Tests](https://img.shields.io/badge/tests-230%2B%20passed-brightgreen.svg)](tests/)
[![Orchestrator](https://img.shields.io/badge/orchestrator-LangGraph-purple.svg)](orbit/agent/orchestrator.py)

**ORBIT** is an architecture reasoning and discrete-event simulation workbench. It takes natural-language system requirements, evaluates candidate backend topologies using **SimPy request-level queueing simulations**, enforces **epistemic provenance** across a declarative component catalog, and synthesizes evidence-backed architectural recommendations inside a **Telemetry Workbench** UI.

---

## Core Capabilities

| Capability | Implementation | What It Does |
| :--- | :--- | :--- |
| **LangGraph Orchestrator** | [`orbit/agent/orchestrator.py`](orbit/agent/orchestrator.py) | Manages workload parsing, bounded clarification, candidate generation, registry compatibility checks, SimPy simulation, policy-gated investigation, and grounded synthesis. |
| **3-Agent Consultant** | [`orbit/agent/consult_agents.py`](orbit/agent/consult_agents.py) | Separates intent tracking (`ContextIntentAgent`), deterministic execution (`SimulationEvidenceAgent`, **0 LLM tokens**), and grounded synthesis (`ArchitectResponderAgent`). |
| **Live Custom Topology Swaps** | [`orbit/agent/consultant_tools.py`](orbit/agent/consultant_tools.py) | Lets users challenge ORBIT mid-conversation (e.g., *"What if we add a CDN in front of our API?"*) and runs `DynamicSimPyEngine` live without mutating baseline candidates. |
| **Declarative `ComponentProfile` Catalog** | [`orbit/catalog/component_profiles.py`](orbit/catalog/component_profiles.py) | Single source of truth for **12 infrastructure components**, latency/saturation priors, cost models (`instance`, `per_million_requests`, `per_gb_egress`, `hybrid`), aliases, and provenance tags. |
| **Discrete-Event Simulation** | [`orbit/simulation/`](orbit/simulation/) | `SimPyEngine` (canonical A–C) and `DynamicSimPyEngine` (arbitrary `TopologyGraph` DAGs, extended D/E, `EDGE` short-circuits, `STORAGE`, async queue drain backlog physics). |
| **Evaluation Engine V2** | [`orbit/evaluation/`](orbit/evaluation/) | Stage 1 hard SLA feasibility filter + Stage 2 Pareto dominance, graph-derived complexity weights, and optimization profiles (`BALANCED`, `COST_OPTIMIZED`, `PERFORMANCE_OPTIMIZED`, `RELIABILITY_OPTIMIZED`). |
| **Simulation SDK (13 Tools)** | [`orbit/sdk/`](orbit/sdk/) | Isolated workspaces, branchable experiments, declarative plans, governance gatekeeper, and capability introspection. |
| **Multi-Provider LLM Routing** | [`orbit/agent/provider.py`](orbit/agent/provider.py) | Per-role routing and failover across Gemini, Groq, Cloudflare Workers AI, OpenAI, and deterministic fallback — with sliding-window RPM/TPM pacing and per-model cooldowns. |
| **Telemetry Workbench UI** | [`frontend/`](frontend/) | Monochrome zinc chrome with semantic telemetry colors, Geist + Geist Mono (`tabular-nums`), 4-tier luminance hierarchy, single `740px` chat spine, 2×2 clarification grid, and Living Topology Visualizer. |

---

## System Architecture

```mermaid
flowchart TD
    User(["User Prompt / Follow-up"]) --> Followup["Bounded Clarification Engine\n(Max 1 domain + infra budget question)"]
    Followup --> Orch["LangGraph Orchestrator"]
    Orch --> Gen["Candidate Topology Generator\n(A Simple · B Cached · C Async · D Replicas · E CDN)"]
    Gen --> Catalog["Declarative ComponentProfile Catalog\n(12 components + provenance)"]
    Catalog --> Reg[("SQLite ComponentRegistry\n& BlueprintStore")]
    Reg --> SimPy["SimPy / DynamicSimPyEngine\n(Queue contention, Ack p95 & Bg p95)"]
    SimPy --> Eval["Evaluation Engine V2\n(SLA Filter + Pareto Dominance)"]
    Eval --> Synth["Grounded Recommendation\n(Engineer / Builder modes)"]
    Synth --> UI["React 18 Telemetry Workbench\n(Blueprint · Compare · Technical Proof)"]

    UI -. "Mid-chat challenge\n(e.g. add CDN / swap DB)" .-> C1["ContextIntentAgent"]
    C1 --> C2["SimulationEvidenceAgent\n(0 LLM tokens · DynamicSimPyEngine)"]
    C2 --> C3["ArchitectResponderAgent\n(Telemetry table + provenance)"]
```

---

## Component Catalog & Provenance

Every simulated component is served dynamically via `GET /api/catalog/components` and merged with active SQLite calibrations in `GET /api/registry/models`. ORBIT strictly labels epistemic provenance:

- **`MEASURED_BENCHMARK`** (solid green dot) — Calibrated from real container benchmarks (`pgbench` / `redis-benchmark`).
- **`SYNTHETIC_FIXTURE`** (hollow amber ring) — Controlled, reproducible synthetic benchmark fixtures (`is_synthetic_fixture=True`).
- **`ANALYTICAL_ESTIMATE`** (hollow blue ring) — Engineering priors and queueing estimates when no local benchmark runner is active.

**Registered Profiles (12):** `api_service`, `async_worker`, `postgres_db`, `postgres_replica`, `redis_cache`, `memcached_cache`, `mongodb_cluster`, `kafka_broker`, `rabbitmq_broker`, `cdn_edge`, `elasticsearch_cluster`, `s3_storage`.

---

## Candidate Topologies

| Architecture | Topology | Highlights |
| :--- | :--- | :--- |
| **Arch A — Simple** | `API → PostgreSQL 16` | Lowest cost and operational complexity; DB CPU saturates under high load. |
| **Arch B — Cached Reads** | `API → Redis 7.2 → PostgreSQL 16` | High read cache hit rate shields Postgres and keeps p95 latency low. |
| **Arch C — Async Processing** | `API → Queue → Worker → PostgreSQL 16` | Immediate client ack (`Ack p95`); honestly exposes background write queue lag (`Bg p95`) when write arrival exceeds DB drain capacity. |
| **Arch D — Read Replicas** | `API → Primary + Read Replica` | Extended topology scaling read throughput without cache invalidation. |
| **Arch E — Edge CDN + Cache** | `CDN → API → Redis → PostgreSQL` | Extended topology offloading public/cacheable reads to edge PoPs. |

---

## Telemetry Workbench UI

The React 18 + Vite workspace is built around a **monochrome chrome, chromatic telemetry** design language:

- **Pure Neutral Zinc Surfaces** with `1px` hairline borders, flat surfaces, and zero card drop shadows (Dark & Light modes).
- **Geist / Inter + Geist Mono** with strict `tabular-nums` alignment across every KPI, table cell, and simulation timer.
- **4-Tier Dark-Mode Luminance Hierarchy** reserving pure focal white (`#fafafa`) strictly for the Blueprint H1 and 3 Hero KPI figures.
- **One Solid White CTA Rule** — `Export Spec` is the sole solid white primary button.
- **Single `740px` Chat Spine** with docked composer, borderless user bubbles, hover timestamps, compact 2×2 clarification grid, and unified recommendation + rationale turns.
- **Living Topology Visualizer** with `CALIBRATED @ <RPS> RPS` baseline lock, `Load` slider, `+1k Spike` burst trigger, flattened node cards, and a single-row diagnostic footer distinguishing `Ack p95` from `Bg p95`.
- **Cold-Start UX** — flat inline status bar (`WAKING SIMULATION ENGINE · COLD START`) shown automatically when free-tier hosting takes `>1.5s` to respond.

---

## Quick Start (Local Development)

### 1. Install Dependencies

```bash
# Python backend + dev tools (using uv)
uv sync --dev

# React frontend
cd frontend && npm install && cd ..
```

### 2. Run Single-Origin Production Mode (Matches Render)

```bash
# Build frontend assets
npm --prefix frontend run build

# Start FastAPI serving both /api/* and frontend/dist
ORBIT_SERVE_FRONTEND=true ORBIT_REQUIRE_AUTH=false ORBIT_DEMO_MODE=true \
  .venv/bin/python -m uvicorn orbit.api.app:app --host 127.0.0.1 --port 8000
```

- **App:** http://127.0.0.1:8000
- **API Docs:** http://127.0.0.1:8000/docs

### 3. Run Tests & Frontend Build

```bash
# Run full non-live test suite
.venv/bin/pytest -q

# Verify frontend production build
npm --prefix frontend run build
```

---

## Deploying to Render

This repository ships ready for single-origin Docker deployment via [`render.yaml`](render.yaml) and [`Dockerfile`](Dockerfile).

1. Push your branch to GitHub (or merge into `main`).
2. In Render, select **New → Blueprint** and point to this repository — Render automatically reads [`render.yaml`](render.yaml).
3. Configure optional LLM API keys in the Render dashboard (`sync: false` in `render.yaml`):
   - `GEMINI_API_KEY`
   - `GROQ_API_KEY`
   - `CF_API_KEY` + `CF_ACCOUNT_ID`
   - `ORBIT_CORS_ORIGINS` (your Render service URL)
4. Deploy! Render runs the multi-stage Docker build (Node 20 builds `frontend/dist`, Python 3.12-slim serves API + SPA) and monitors `/api/health`.

### Render Free-Tier Defaults (`render.yaml`)
- `ORBIT_REQUIRE_AUTH="false"` — stateless demo mode (visitors land straight in the workbench with 4 one-click starter blueprints).
- `ORBIT_DEMO_MODE="true"` — forces safe synthetic benchmarking and bounded simulation durations.
- `ORBIT_SERVE_FRONTEND="true"` — serves built React SPA and REST API from a single origin.
- `ORBIT_USER_RPM="15"` — per-user/IP 60-second sliding-window rate limiter.
- **Note on free-tier disk:** SQLite files under `/app/data` are ephemeral across redeploys on Render's free plan. Docker-in-Docker live benchmarks are unavailable on Render free tier — ORBIT transparently labels synthetic/analytical provenance instead.

### Environment Variables

See [`.env.example`](.env.example) for the complete template. Without any LLM API key configured, ORBIT runs cleanly in **offline deterministic fallback mode** with full SimPy simulation, Pareto evaluation, and custom topology swaps.

---

## REST API Reference

| Endpoint | Method | Description |
| :--- | :---: | :--- |
| `/api/demo/run` | `POST` | Primary workflow endpoint returning standardized Sections A–E (`DemoWorkflowResponse`). |
| `/api/agent/run` | `POST` | Full LangGraph orchestrator run with configurable investigation budgets. |
| `/api/agent/explain` | `POST` | Recommendation rationale honoring `audience_mode` (`engineer` / `builder`). |
| `/api/agent/consult` | `POST` | 3-agent interactive consultation with live stress-test & custom topology swaps. |
| `/api/catalog/components` | `GET` | Live declarative `ComponentProfile` catalog with provenance & cost metadata. |
| `/api/registry/models` | `GET` | Active fitted performance models registered in SQLite. |
| `/api/simulation/stress-test` | `POST` | Multi-step SimPy What-If concurrency & traffic stress test with dynamic breaking points. |
| `/api/cloud/calibrate` | `POST` | AWS/GCP SKU tier pricing and Little's Law DB pool headroom calibration. |
| `/api/llm/usage-band` | `GET`/`PUT` | Inspect or switch active LLM usage band (`free_guard`, `standard`, `unlimited`). |
| `/api/blueprints` | `GET`/`POST` | Save and list shareable architecture blueprint snapshots. |
| `/api/sessions` | `GET`/`PUT`/`DELETE` | User-scoped consultation session persistence. |
| `/api/sdk/capabilities` | `GET` | Discover Simulation SDK components, models, and operating envelopes. |
| `/api/health` | `GET` | Health check used by Render. |

---

## Repository Structure

```text
ORBIT/
├── Dockerfile                         # Multi-stage build (Vite dist + FastAPI)
├── render.yaml                        # Render blueprint (stateless demo defaults)
├── pyproject.toml                     # Python package & pytest dev dependencies
├── .env.example                       # Environment variable template
├── orbit/
│   ├── agent/                         # LangGraph orchestrator, 3-agent consultant, LLM router
│   ├── api/                           # FastAPI app, routes, auth & rate limiting
│   ├── benchmark/                     # Synthetic profile runner & Docker pgbench/redis runner
│   ├── catalog/                       # ComponentProfile catalog, primitives, archetypes
│   ├── core/                          # Pydantic schemas, config, cloud tiers, response builder
│   ├── evaluation/                    # Evaluation Engine V2 (feasibility, complexity, Pareto)
│   ├── followup/                      # Bounded deterministic clarification engine
│   ├── generator/                     # Candidate topology generator (A–E + MongoDB demo)
│   ├── modeling/                      # Group-based held-out ModelTrainer (Ridge / lookup)
│   ├── registry/                      # SQLite ComponentRegistry
│   ├── sdk/                           # Simulation SDK (13 tools, governance, workspaces)
│   ├── simulation/                    # SimPyEngine & DynamicSimPyEngine
│   └── storage/                       # SQLite BlueprintStore (sessions, blueprints, auth, cache)
├── frontend/
│   └── src/
│       ├── api/                       # REST client & normalizer
│       ├── context/                   # AppContext (layout, audience mode, active topology)
│       ├── components/                # Blueprint, Chat, Comparison, Evidence, Stress, Workload
│       ├── features/                  # Extension feature registry
│       └── hooks/                     # Shared hooks (e.g., useDialogFocus)
└── tests/                             # Unit, integration, SDK, routing & catalog tests
```

---

## License

ORBIT is open-source software licensed under the **Apache 2.0 License**.
