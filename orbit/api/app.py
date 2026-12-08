"""
FastAPI Application Entrypoint for ORBIT.
"""
import os
from pathlib import Path
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from orbit.api.routes import router

app = FastAPI(
    title="ORBIT — Orchestrated Reasoning and Benchmarking for Infrastructure Testing API",
    description="AI Agent platform for architecture reasoning, empirical benchmarking, and discrete-event simulation.",
    version="0.1.0",
)

cors_origins_raw = os.getenv("ORBIT_CORS_ORIGINS", "*").strip()
cors_origins = [o.strip() for o in cors_origins_raw.split(",") if o.strip()] or ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=(cors_origins != ["*"]),
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)


@app.get("/api/health")
def api_health():
    return {"status": "ok", "service": "ORBIT API"}


FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if (FRONTEND_DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="frontend-assets")


@app.get("/")
def root(request: Request):
    index_file = FRONTEND_DIST / "index.html"
    serve_ui = os.getenv("ORBIT_SERVE_FRONTEND", "").lower() in ("true", "1") or "text/html" in request.headers.get("accept", "")
    if serve_ui and index_file.is_file():
        return FileResponse(str(index_file))
    return {
        "service": "ORBIT API",
        "status": "healthy",
        "docs_url": "/docs",
        "endpoints": [
            "/api/workload/validate",
            "/api/candidates",
            "/api/registry/models",
            "/api/registry/experiments",
            "/api/registry/check-compatibility",
            "/api/benchmark/run",
            "/api/simulate",
            "/api/evaluate",
            "/api/workflow/run",
            "/api/agent/run",
            "/api/demo/run",
        ],
    }


@app.get("/{full_path:path}")
def spa_fallback(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found")
    candidate = FRONTEND_DIST / full_path
    if candidate.is_file():
        return FileResponse(str(candidate))
    index_file = FRONTEND_DIST / "index.html"
    if index_file.is_file():
        return FileResponse(str(index_file))
    raise HTTPException(status_code=404, detail="Not found")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("orbit.api.app:app", host="0.0.0.0", port=8000, reload=True)
