"""All settings come from environment variables (a .env file also works).

Nothing secret is written in the code. Copy backend/.env.example to backend/.env and fill it in.
"""
import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


class Settings:
    # --- Supabase (database, login and file storage) ----------------------------------
    SUPABASE_URL: str = os.getenv("SUPABASE_URL", "").rstrip("/")
    # Publishable key (sb_publishable_...): public by design, the browser uses it to sign users in.
    # The old "anon" key also works (Supabase retires it at the end of 2026).
    SUPABASE_PUBLISHABLE_KEY: str = os.getenv("SUPABASE_PUBLISHABLE_KEY") or os.getenv("SUPABASE_ANON_KEY", "")
    # Secret key (sb_secret_...): only the server uses it, to upload images. Never put it in the frontend.
    # The old "service_role" key also works.
    SUPABASE_SECRET_KEY: str = os.getenv("SUPABASE_SECRET_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    # Only needed if your Supabase project still signs logins with the old shared secret.
    SUPABASE_JWT_SECRET: str = os.getenv("SUPABASE_JWT_SECRET", "")
    STORAGE_BUCKET: str = os.getenv("STORAGE_BUCKET", "shoppilot-media")

    # --- Database -------------------------------------------------------------------
    # Supabase Postgres connection string. Empty = local SQLite file (for tests and quick tries).
    DATABASE_URL: str = os.getenv("DATABASE_URL", "")
    DATA_DIR: Path = Path(os.getenv("DATA_DIR", str(BASE_DIR / "data")))

    # --- LLM (Groq, OpenAI-compatible API) ----------------------------------------------
    GROQ_API_KEY: str = os.getenv("GROQ_API_KEY", "")
    # llama-3.3-70b-versatile was shut down on Groq's free tier in August 2026.
    GROQ_MODEL: str = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
    # A smaller, faster model is enough for the router (it only picks an agent).
    GROQ_ROUTER_MODEL: str = os.getenv("GROQ_ROUTER_MODEL", "openai/gpt-oss-20b")
    GROQ_BASE_URL: str = os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1")
    LLM_REASONING_EFFORT: str = os.getenv("LLM_REASONING_EFFORT", "low")
    LLM_TIMEOUT: float = float(os.getenv("LLM_TIMEOUT", "60"))
    AGENT_MAX_STEPS: int = int(os.getenv("AGENT_MAX_STEPS", "8"))

    # --- RAG ------------------------------------------------------------------------
    # auto = real embeddings (fastembed), falling back to keyword hashing if the model is missing
    EMBEDDING_BACKEND: str = os.getenv("EMBEDDING_BACKEND", "auto").lower()
    FASTEMBED_MODEL: str = os.getenv("FASTEMBED_MODEL", "BAAI/bge-small-en-v1.5")
    RAG_TOP_K: int = int(os.getenv("RAG_TOP_K", "5"))
    RAG_MIN_SIMILARITY: str = os.getenv("RAG_MIN_SIMILARITY", "")  # empty = pick per embedder
    CHUNK_SIZE: int = int(os.getenv("CHUNK_SIZE", "700"))
    CHUNK_OVERLAP: int = int(os.getenv("CHUNK_OVERLAP", "120"))
    MAX_DOC_MB: int = int(os.getenv("MAX_DOC_MB", "10"))

    # --- Marketplace ----------------------------------------------------------------
    CURRENCY: str = os.getenv("CURRENCY", "PKR")
    MAX_IMAGE_MB: int = int(os.getenv("MAX_IMAGE_MB", "5"))
    CHAT_RATE_LIMIT_PER_MIN: int = int(os.getenv("CHAT_RATE_LIMIT_PER_MIN", "20"))
    CORS_ORIGINS: list = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]
    SYNC_PLATFORM_DOCS: bool = _bool("SYNC_PLATFORM_DOCS", True)

    @property
    def database_url(self) -> str:
        url = self.DATABASE_URL
        if not url:
            self.DATA_DIR.mkdir(parents=True, exist_ok=True)
            return f"sqlite:///{self.DATA_DIR / 'shoppilot.db'}"
        # Use the psycopg (version 3) driver for any Postgres URL Supabase gives us.
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                url = "postgresql+psycopg://" + url[len(prefix):]
        return url

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")

    @property
    def storage_enabled(self) -> bool:
        return bool(self.SUPABASE_URL and self.SUPABASE_SECRET_KEY)

    @property
    def upload_dir(self) -> Path:
        path = self.DATA_DIR / "uploads"
        path.mkdir(parents=True, exist_ok=True)
        return path


settings = Settings()
