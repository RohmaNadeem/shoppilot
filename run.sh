#!/usr/bin/env sh
# Local development: API on :8000 and the React dev server on :5173 (open http://localhost:5173).
set -e
cd "$(dirname "$0")"
[ -f backend/.env ] || { echo "Create backend/.env first (copy backend/.env.example)"; exit 1; }
(cd backend && [ -d .venv ] || python3 -m venv .venv)
(cd backend && . .venv/bin/activate && pip install -q -r requirements.txt && uvicorn app.main:app --reload --port 8000) &
(cd frontend && npm install && npm run dev)
