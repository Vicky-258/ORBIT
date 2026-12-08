# Multi-stage Dockerfile for single-origin ORBIT POC deployment
FROM node:20-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund --fetch-retries=5 --fetch-timeout=60000
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ORBIT_REQUIRE_AUTH=true \
    ORBIT_DEMO_MODE=true \
    ORBIT_SERVE_FRONTEND=true \
    ORBIT_USER_RPM=15

COPY pyproject.toml ./
COPY orbit/ ./orbit/
RUN pip install --no-cache-dir -e .

COPY --from=frontend-builder /app/frontend/dist ./frontend/dist
RUN mkdir -p /app/data

EXPOSE 8000
CMD ["sh", "-c", "uvicorn orbit.api.app:app --host 0.0.0.0 --port ${PORT:-8000}"]
