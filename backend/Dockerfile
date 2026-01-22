# backend/Dockerfile
FROM python:3.12-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# System deps (psycopg binary works without build-essential; keep minimal)
WORKDIR /app

# Install Python dependencies first (better layer caching)
COPY backend/requirements.txt /tmp/requirements.txt
RUN pip install --upgrade pip && \
    pip install -r /tmp/requirements.txt

# Copy backend code only (no venv, no caches)
COPY backend /app/backend

# Default internal port for uvicorn
EXPOSE 8080

# Start FastAPI app
CMD ["uvicorn", "backend.api:app", "--host", "0.0.0.0", "--port", "8080"]
