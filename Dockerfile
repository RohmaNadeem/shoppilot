# Stage 1: build the React app
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Python API that also serves the built app
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 FASTEMBED_CACHE_PATH=/opt/fastembed_cache
WORKDIR /app/backend

COPY backend/requirements.txt .
RUN pip install -r requirements.txt

# Download the embedding model during the build, so the first request is not slow.
RUN python -c "from fastembed import TextEmbedding; TextEmbedding('BAAI/bge-small-en-v1.5')"

COPY backend /app/backend
COPY --from=web /web/dist /app/frontend/dist
RUN mkdir -p /app/backend/data && chmod -R a+rwX /app/backend/data /opt/fastembed_cache

ENV DATA_DIR=/app/backend/data
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
