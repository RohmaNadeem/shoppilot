"""Test setup: a fresh SQLite database per test, fake Supabase login tokens, keyword embeddings
and a scripted fake LLM. The tests need no internet and no API keys."""
import json
import os
import tempfile
import time

TMP = tempfile.mkdtemp(prefix="shoppilot-test-")
os.environ.update({
    "DATA_DIR": TMP,
    "DATABASE_URL": "",
    "SUPABASE_URL": "",
    "SUPABASE_SECRET_KEY": "",
    "SUPABASE_JWT_SECRET": "test-secret-for-hs256-tokens-only-0123456789",
    "EMBEDDING_BACKEND": "hash",
    "GROQ_API_KEY": "test-key",
    "CHAT_RATE_LIMIT_PER_MIN": "1000",
})

import jwt  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import rag  # noqa: E402
from app.database import Base, SessionLocal, engine  # noqa: E402
from app.llm import set_llm  # noqa: E402
from app.main import app  # noqa: E402

PNG = (b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f"
       b"\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82")


def make_token(user_id: str, email: str, name: str = "", expired: bool = False) -> str:
    now = int(time.time())
    claims = {"sub": user_id, "email": email, "aud": "authenticated", "role": "authenticated",
              "iat": now, "exp": now - 10 if expired else now + 3600, "user_metadata": {"full_name": name}}
    return jwt.encode(claims, os.environ["SUPABASE_JWT_SECRET"], algorithm="HS256")


def auth(user_id: str, email: str | None = None, name: str = "") -> dict:
    return {"Authorization": f"Bearer {make_token(user_id, email or f'{user_id}@test.pk', name)}"}


@pytest.fixture()
def client():
    Base.metadata.drop_all(bind=engine)
    rag.set_embedder(rag.HashingEmbedder())
    with TestClient(app) as c:  # runs startup: creates tables, indexes platform docs
        yield c


@pytest.fixture()
def db():
    s = SessionLocal()
    yield s
    s.close()


class FakeLLM:
    """Returns scripted replies in order, and records what it was sent."""

    def __init__(self, replies):
        self.replies = list(replies)
        self.calls = []

    def chat(self, messages, tools=None, temperature=0.2, model=None):
        self.calls.append({"messages": messages, "tools": [t["function"]["name"] for t in tools or []]})
        if not self.replies:
            return {"role": "assistant", "content": "done", "tool_calls": None}
        return self.replies.pop(0)


def say(text):
    return {"role": "assistant", "content": text, "tool_calls": None}


def call(name, **args):
    return {"role": "assistant", "content": "", "tool_calls": [
        {"id": f"call_{name}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}


@pytest.fixture()
def fake_llm():
    def install(replies):
        llm = FakeLLM(replies)
        set_llm(llm)
        return llm
    return install


# ------------------------------------------------------------------ shared data builders
def open_shop(client, owner: str, name: str, **extra) -> dict:
    body = {"name": name, "city": "Karachi", "shipping_fee": 200, "free_shipping_over": 5000, **extra}
    r = client.post("/api/seller/shop", json=body, headers=auth(owner))
    assert r.status_code == 200, r.text
    return r.json()


def add_product(client, owner: str, name: str, price: float, stock: int = 10, category: str = "Fashion",
                **extra) -> dict:
    up = client.post("/api/seller/uploads", files={"file": ("p.png", PNG, "image/png")}, headers=auth(owner))
    assert up.status_code == 200, up.text
    body = {"name": name, "category": category, "price": price, "stock": stock, "images": [up.json()], **extra}
    r = client.post("/api/seller/products", json=body, headers=auth(owner))
    assert r.status_code == 200, r.text
    return r.json()


def add_address(client, user: str) -> dict:
    r = client.post("/api/me/addresses", headers=auth(user), json={
        "full_name": "Ayesha Khan", "phone": "03001234567", "line1": "House 12, Block 5, Gulshan",
        "city": "Karachi", "province": "Sindh"})
    assert r.status_code == 200, r.text
    return r.json()
