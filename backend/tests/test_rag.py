"""RAG: chunking, upload, retrieval threshold, shop isolation and platform documents."""
import io

from app import rag
from conftest import auth, open_shop

RETURNS = """Alpha Store Return Policy

You can return any item within 30 days of delivery. Items must be unworn with tags attached.

Refunds are sent to your JazzCash or Easypaisa wallet within 5 working days after we receive the item.

Sale items marked final sale cannot be returned."""


def test_chunking_keeps_overlap():
    text = "\n\n".join(f"Paragraph {i}. " + "word " * 60 for i in range(6))
    chunks = rag.chunk_text(text, size=400, overlap=80)
    assert len(chunks) > 1
    assert all(len(c) <= 400 + 82 for c in chunks)
    assert chunks[0][-80:].strip()[:20] in chunks[1]


def _upload(client, owner, name, content):
    r = client.post("/api/seller/documents", headers=auth(owner),
                    files={"file": (name, io.BytesIO(content.encode()), "text/markdown")})
    assert r.status_code == 200, r.text
    return r.json()


def test_retrieval_is_isolated_per_shop(client, db):
    a = open_shop(client, "s-a", "Alpha Store")
    b = open_shop(client, "s-b", "Beta Store")
    _upload(client, "s-a", "Returns.md", RETURNS)

    hits = rag.retrieve(db, "how many days do I have to return an item", shop_ids=[a["id"]], include_platform=False)
    assert hits and "30 days" in hits[0].text and hits[0].source == "Alpha Store / Returns.md"

    other = rag.retrieve(db, "how many days do I have to return an item", shop_ids=[b["id"]], include_platform=False)
    assert all("Alpha" not in h.source for h in other)


def test_platform_docs_are_indexed(client, db):
    hits = rag.retrieve(db, "cash on delivery payment", shop_ids=[], include_platform=True)
    assert hits and hits[0].source.startswith("ShopPilot Help /")


def test_unrelated_question_finds_nothing(client, db):
    a = open_shop(client, "s-a", "Alpha Store")
    _upload(client, "s-a", "Returns.md", RETURNS)
    assert rag.retrieve(db, "kayak paddle carbon", shop_ids=[a["id"]], include_platform=False) == []


def test_reupload_replaces_and_delete_removes(client, db):
    a = open_shop(client, "s-a", "Alpha Store")
    _upload(client, "s-a", "Returns.md", RETURNS)
    doc = _upload(client, "s-a", "Returns.md", RETURNS.replace("30 days", "14 days"))
    docs = client.get("/api/seller/documents", headers=auth("s-a")).json()
    assert len(docs) == 1
    hits = rag.retrieve(db, "return within days of delivery", shop_ids=[a["id"]], include_platform=False)
    assert "14 days" in hits[0].text
    assert client.delete(f"/api/seller/documents/{doc['id']}", headers=auth("s-b")).status_code == 404
    assert client.delete(f"/api/seller/documents/{doc['id']}", headers=auth("s-a")).status_code == 200
    assert rag.retrieve(db, "return within days", shop_ids=[a["id"]], include_platform=False) == []


def test_pdf_upload(client):
    from reportlab.pdfgen import canvas

    open_shop(client, "s-a", "Alpha Store")
    buf = io.BytesIO()
    pdf = canvas.Canvas(buf)
    pdf.drawString(72, 720, "Warranty: all electronics have a 6 month warranty against factory defects.")
    pdf.save()
    r = client.post("/api/seller/documents", headers=auth("s-a"),
                    files={"file": ("Warranty.pdf", buf.getvalue(), "application/pdf")})
    assert r.status_code == 200 and r.json()["chunk_count"] == 1
    test = client.post("/api/seller/documents/test", json={"question": "warranty months electronics"},
                       headers=auth("s-a")).json()
    assert "6 month" in test["passages"][0]["text"]


def test_rejects_bad_files(client):
    open_shop(client, "s-a", "Alpha Store")
    r = client.post("/api/seller/documents", headers=auth("s-a"), files={"file": ("x.exe", b"MZ....", "x")})
    assert r.status_code == 400
