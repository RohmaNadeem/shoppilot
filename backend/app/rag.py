"""RAG pipeline: read file -> split into chunks -> embed -> store vectors -> retrieve.

Vector store:
- On Supabase Postgres, chunks and their vectors live in the doc_chunks table (pgvector column),
  and the database itself finds the closest vectors with the cosine distance operator (<=>).
- On SQLite (tests), the same table stores vectors as JSON and Python computes the similarity.

Isolation: a search only looks at chunks of the shops it is given, plus the marketplace help
documents (shop_id = NULL). A shop's documents can never answer questions for another shop.
"""
from __future__ import annotations

import hashlib
import io
import logging
import math
import re
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import or_
from sqlalchemy.orm import Session

from .config import settings

log = logging.getLogger("shoppilot.rag")

PLATFORM_DOCS_DIR = Path(__file__).resolve().parent.parent / "platform_docs"
SUPPORTED_EXTENSIONS = {".pdf", ".txt", ".md", ".csv"}


# ------------------------------------------------------------------------------ embeddings
class HashingEmbedder:
    """Keyword-based embedder with no download. Used in tests and as an offline fallback.
    It matches shared words, not meaning, so production should use FastEmbedder."""

    name = "hash-4096"
    default_min_similarity = 0.10
    dim = 4096
    _stop = {
        "the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "is", "are", "it", "do",
        "i", "my", "me", "can", "you", "your", "we", "our", "be", "if", "at", "with", "this",
        "that", "what", "how", "does", "will", "have", "has", "by", "as", "from", "about",
    }

    def _tokens(self, text: str) -> list[str]:
        words = re.findall(r"[a-z0-9]+", text.lower())
        return [self._stem(w) for w in words if w not in self._stop]

    @staticmethod
    def _stem(word: str) -> str:
        for suffix in ("ing", "ed", "es", "s"):
            if len(word) > len(suffix) + 2 and word.endswith(suffix):
                return word[: -len(suffix)]
        return word

    def embed(self, texts: list[str]) -> list[list[float]]:
        out = []
        for text in texts:
            vec = [0.0] * self.dim
            for tok in self._tokens(text):
                h = int(hashlib.md5(tok.encode()).hexdigest(), 16)
                vec[h % self.dim] += 1.0 if (h >> 64) % 2 == 0 else -1.0
            norm = math.sqrt(sum(v * v for v in vec)) or 1.0
            out.append([v / norm for v in vec])
        return out


class FastEmbedder:
    """Real semantic embeddings with fastembed (small ONNX model, no GPU needed)."""

    default_min_similarity = 0.45

    def __init__(self, model_name: str):
        from fastembed import TextEmbedding

        self._model = TextEmbedding(model_name=model_name)
        self.name = model_name

    def embed(self, texts: list[str]) -> list[list[float]]:
        return [vec.tolist() for vec in self._model.embed(texts)]


_embedder = None


def get_embedder():
    global _embedder
    if _embedder is None:
        if settings.EMBEDDING_BACKEND == "hash":
            _embedder = HashingEmbedder()
        else:
            try:
                _embedder = FastEmbedder(settings.FASTEMBED_MODEL)
            except Exception as exc:
                if settings.EMBEDDING_BACKEND == "fastembed":
                    raise
                log.warning("fastembed unavailable (%s). Using keyword embeddings instead.", exc)
                _embedder = HashingEmbedder()
        log.info("Embedding backend: %s", _embedder.name)
    return _embedder


def set_embedder(embedder) -> None:  # used by tests
    global _embedder
    _embedder = embedder


def min_similarity() -> float:
    if settings.RAG_MIN_SIMILARITY:
        return float(settings.RAG_MIN_SIMILARITY)
    return get_embedder().default_min_similarity


# ------------------------------------------------------------------------ parse + chunk
def extract_text(filename: str, data: bytes) -> str:
    name = filename.lower()
    if name.endswith(".pdf"):
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(data))
        return "\n\n".join((page.extract_text() or "") for page in reader.pages).strip()
    if name.endswith((".txt", ".md", ".csv")):
        return data.decode("utf-8", errors="ignore").strip()
    raise ValueError("Unsupported file type. Upload PDF, TXT, MD or CSV.")


def clean_text(text: str) -> str:
    """Tidy text before chunking, so passages read like normal sentences.

    - Removes Markdown heading marks (# and ##) but keeps the heading words.
    - Joins lines that a PDF broke in the middle of a sentence.
    - Keeps bullet points and numbered lines on their own lines.
    """
    text = re.sub(r"\r\n?", "\n", text)
    text = re.sub(r"^[ \t]*#{1,6}[ \t]*", "", text, flags=re.MULTILINE)
    paragraphs = []
    for para in re.split(r"\n\s*\n", text):
        lines = [ln.strip() for ln in para.split("\n") if ln.strip()]
        joined, previous = "", ""
        for ln in lines:
            starts_item = re.match(r"^([-*\u2022]|\d+[.)])\s", ln)
            ends_sentence = previous.endswith((".", ":", "?", "!"))
            short_heading = len(previous) < 50  # PDF headings are short lines; wrapped text lines are long
            if not joined:
                joined = ln
            elif starts_item or ends_sentence or short_heading:
                joined += "\n" + ln
            else:
                joined += " " + ln
            previous = ln
        if joined:
            paragraphs.append(re.sub(r"[ \t]+", " ", joined))
    return "\n\n".join(paragraphs)


def _overlap_tail(chunk: str, overlap: int) -> str:
    """The end of a chunk to repeat at the start of the next one,
    starting at a sentence (or at least a whole word), never in the middle of a word."""
    if not overlap or len(chunk) <= overlap:
        return ""
    tail = chunk[-overlap:]
    sentence = re.search(r"[.!?:]\s+", tail)
    if sentence:
        return tail[sentence.end():].strip()
    space = tail.find(" ")
    return tail[space + 1:].strip() if space != -1 else ""


def chunk_text(text: str, size: int | None = None, overlap: int | None = None) -> list[str]:
    """Split text into chunks of about `size` characters, keeping paragraphs together.

    Long paragraphs are split at sentence ends. The last sentence (up to `overlap` characters)
    of each chunk is repeated at the start of the next one, so a fact cut in half is still found.
    """
    size = size or settings.CHUNK_SIZE
    overlap = overlap if overlap is not None else settings.CHUNK_OVERLAP
    text = clean_text(text)
    if not text:
        return []

    pieces: list[str] = []
    for para in text.split("\n\n"):
        if len(para) <= size:
            pieces.append(para)
            continue
        current = ""
        for line in para.split("\n"):
            for n, sentence in enumerate(re.split(r"(?<=[.!?])\s+", line)):
                glue = "\n" if n == 0 else " "  # keep the line breaks the text already had
                if current and len(current) + len(sentence) + 1 > size:
                    pieces.append(current)
                    current = sentence
                else:
                    current = f"{current}{glue}{sentence}" if current else sentence
        if current:
            pieces.append(current)

    chunks: list[str] = []
    current = ""
    for piece in pieces:
        if current and len(current) + len(piece) + 2 > size:
            chunks.append(current)
            tail = _overlap_tail(current, overlap)
            current = f"{tail}\n\n{piece}".strip() if tail else piece
        else:
            current = f"{current}\n\n{piece}".strip()
    if current:
        chunks.append(current)
    return chunks


# ------------------------------------------------------------------------- index + delete
def index_document(db: Session, doc) -> int:
    """(Re)build the chunks and vectors of one Document. Returns how many chunks were stored."""
    from .models import DocChunk

    db.query(DocChunk).filter(DocChunk.document_id == doc.id).delete(synchronize_session=False)
    chunks = chunk_text(doc.content)
    if chunks:
        embedder = get_embedder()
        vectors = embedder.embed(chunks)
        for i, (text, vec) in enumerate(zip(chunks, vectors)):
            db.add(DocChunk(document_id=doc.id, shop_id=doc.shop_id, chunk_index=i, text=text,
                            embedding_model=embedder.name, embedding=vec))
    doc.chunk_count = len(chunks)
    db.flush()
    return len(chunks)


def delete_document(db: Session, doc) -> None:
    from .models import DocChunk

    db.query(DocChunk).filter(DocChunk.document_id == doc.id).delete(synchronize_session=False)
    db.delete(doc)


# ------------------------------------------------------------------------------ retrieve
@dataclass
class Hit:
    text: str
    source: str  # "Shop name / file.pdf" or "ShopPilot Help / file.md"
    score: float  # cosine similarity, 1.0 = identical meaning


def _cosine(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))  # vectors are already normalised


def retrieve(db: Session, query: str, shop_ids: list[int], include_platform: bool = True,
             top_k: int | None = None) -> list[Hit]:
    """Find the chunks closest in meaning to `query`, limited to the given shops.

    Chunks below the similarity threshold are dropped. An empty list means
    "the knowledge base does not answer this", and the agent must not guess.
    """
    from .models import DocChunk, Document, Shop

    top_k = top_k or settings.RAG_TOP_K
    if not query.strip():
        return []
    embedder = get_embedder()
    q_vec = embedder.embed([query])[0]

    scope = []
    if shop_ids:
        scope.append(DocChunk.shop_id.in_(shop_ids))
    if include_platform:
        scope.append(DocChunk.shop_id.is_(None))
    if not scope:
        return []

    base = (db.query(DocChunk, Document.filename, Shop.name)
            .join(Document, Document.id == DocChunk.document_id)
            .outerjoin(Shop, Shop.id == DocChunk.shop_id)
            .filter(or_(*scope), DocChunk.embedding_model == embedder.name))

    if settings.is_postgres:
        # pgvector does the nearest-neighbour search inside Supabase.
        distance = DocChunk.embedding.cosine_distance(q_vec)
        rows = base.add_columns(distance.label("dist")).order_by(distance).limit(top_k).all()
        scored = [(chunk, fname, sname, 1.0 - float(dist)) for chunk, fname, sname, dist in rows]
    else:
        scored = [(chunk, fname, sname, _cosine(q_vec, chunk.embedding)) for chunk, fname, sname in base.all()]
        scored.sort(key=lambda row: row[3], reverse=True)
        scored = scored[:top_k]

    threshold = min_similarity()
    hits = []
    for chunk, fname, sname, score in scored:
        if score >= threshold:
            owner = sname or "ShopPilot Help"
            hits.append(Hit(text=chunk.text, source=f"{owner} / {fname}", score=round(score, 3)))
    return hits


# --------------------------------------------------------------------- startup maintenance
def sync_platform_docs(db: Session) -> None:
    """Load the marketplace help files from backend/platform_docs into the knowledge base."""
    from .models import Document

    for path in sorted(PLATFORM_DOCS_DIR.glob("*")):
        if path.suffix.lower() not in SUPPORTED_EXTENSIONS:
            continue
        content = extract_text(path.name, path.read_bytes())
        doc = db.query(Document).filter(Document.shop_id.is_(None), Document.filename == path.name).first()
        if doc and doc.content == content:
            continue
        if doc is None:
            doc = Document(shop_id=None, filename=path.name, content=content)
            db.add(doc)
            db.flush()
        else:
            doc.content = content
        index_document(db, doc)
        log.info("Indexed platform document %s", path.name)
    db.commit()


def reindex_stale(db: Session) -> None:
    """Re-embed documents whose vectors were made by a different embedding model."""
    from .models import DocChunk, Document

    name = get_embedder().name
    current = {d for (d,) in db.query(DocChunk.document_id).filter(DocChunk.embedding_model == name).distinct()}
    for doc in db.query(Document).all():
        if doc.id not in current and doc.content.strip():
            log.info("Re-indexing document %s with %s", doc.filename, name)
            index_document(db, doc)
    db.commit()
