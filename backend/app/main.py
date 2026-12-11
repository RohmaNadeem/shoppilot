"""FastAPI entry point. Serves the JSON API under /api and the built React app for every other path."""
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import rag, storage
from .config import settings
from .database import SessionLocal, init_db
from .routers import chat, customer, public, seller

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("shoppilot")

# The React app is built into frontend/dist (see Dockerfile).
ROOT = Path(__file__).resolve().parent.parent.parent
DIST = ROOT / "frontend" / "dist"


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    storage.ensure_bucket()
    db = SessionLocal()
    try:
        if settings.SYNC_PLATFORM_DOCS:
            rag.sync_platform_docs(db)  # marketplace help centre documents
        rag.reindex_stale(db)  # re-embed if the embedding model changed
    finally:
        db.close()
    if not settings.GROQ_API_KEY:
        log.warning("GROQ_API_KEY is not set: the AI assistants will not answer")
    if not settings.SUPABASE_URL:
        log.warning("SUPABASE_URL is not set: sign in will not work")
    yield


app = FastAPI(title="ShopPilot", version="2.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])

app.include_router(public.router)
app.include_router(customer.router)
app.include_router(seller.router)
app.include_router(chat.router)


@app.get("/api/health")
def health():
    return {"status": "ok", "database": "postgres" if settings.is_postgres else "sqlite",
            "llm_configured": bool(settings.GROQ_API_KEY), "model": settings.GROQ_MODEL,
            "embedding_backend": rag.get_embedder().name, "storage": "supabase" if settings.storage_enabled else "local"}


@app.api_route("/api/{rest:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
def api_not_found(rest: str):
    return JSONResponse({"detail": "Not found"}, status_code=404)


# Local image uploads (only used when Supabase Storage is not configured).
app.mount("/uploads", StaticFiles(directory=settings.upload_dir), name="uploads")

if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        """Send real files (icons, manifest) as they are; every other path gets the React app."""
        file = (DIST / full_path).resolve()
        if full_path and file.is_file() and DIST in file.parents:
            return FileResponse(file)
        return FileResponse(DIST / "index.html")
