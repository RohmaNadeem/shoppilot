"""Image uploads (product photos, shop logos and banners).

With Supabase configured, files go to a public Supabase Storage bucket.
Without it (local tests), files are saved in DATA_DIR/uploads and served at /uploads.
"""
from __future__ import annotations

import logging
import uuid

import httpx

from .config import settings

log = logging.getLogger("shoppilot.storage")

# File type is detected from the first bytes of the file, not trusted from the browser.
_SIGNATURES = {
    b"\xff\xd8\xff": ("jpg", "image/jpeg"),
    b"\x89PNG\r\n\x1a\n": ("png", "image/png"),
    b"GIF87a": ("gif", "image/gif"),
    b"GIF89a": ("gif", "image/gif"),
}


class UploadError(Exception):
    pass


def detect_image(data: bytes) -> tuple[str, str]:
    """Return (extension, mime type) or raise UploadError if the bytes are not an image."""
    for sig, kind in _SIGNATURES.items():
        if data.startswith(sig):
            return kind
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp", "image/webp"
    raise UploadError("Please upload a JPG, PNG, WEBP or GIF image")


def _headers(extra: dict | None = None) -> dict:
    """New secret keys (sb_secret_...) go only in the apikey header. Old service_role keys are
    JWTs and are also sent as a Bearer token, which is what older projects expect."""
    key = settings.SUPABASE_SECRET_KEY
    headers = {"apikey": key, **(extra or {})}
    if key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {key}"
    return headers


def ensure_bucket() -> None:
    """Create the public storage bucket on first start if it does not exist."""
    if not settings.storage_enabled:
        log.warning("Supabase Storage not configured: images are saved on the local disk")
        return
    base = f"{settings.SUPABASE_URL}/storage/v1/bucket"
    try:
        got = httpx.get(f"{base}/{settings.STORAGE_BUCKET}", headers=_headers(), timeout=15)
        if got.status_code == 200:
            return
        made = httpx.post(base, headers=_headers(), timeout=15, json={
            "id": settings.STORAGE_BUCKET, "name": settings.STORAGE_BUCKET, "public": True,
            "file_size_limit": settings.MAX_IMAGE_MB * 1024 * 1024,
            "allowed_mime_types": ["image/jpeg", "image/png", "image/webp", "image/gif"],
        })
        if made.status_code not in (200, 201):
            log.error("Could not create storage bucket: %s %s", made.status_code, made.text[:200])
    except httpx.HTTPError as exc:
        log.error("Supabase Storage unreachable: %s", exc)


def public_url(path: str) -> str:
    """The public web link of a stored file."""
    if not settings.storage_enabled:
        return f"/uploads/{path}"
    return f"{settings.SUPABASE_URL}/storage/v1/object/public/{settings.STORAGE_BUCKET}/{path}"


def upload_image(data: bytes, folder: str) -> dict:
    """Save one image and return {"url": public url, "path": path inside the bucket}."""
    if len(data) > settings.MAX_IMAGE_MB * 1024 * 1024:
        raise UploadError(f"Image is larger than {settings.MAX_IMAGE_MB} MB")
    ext, mime = detect_image(data)
    path = f"{folder}/{uuid.uuid4().hex}.{ext}"

    if not settings.storage_enabled:
        target = settings.upload_dir / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        return {"url": public_url(path), "path": path}

    resp = httpx.post(
        f"{settings.SUPABASE_URL}/storage/v1/object/{settings.STORAGE_BUCKET}/{path}",
        headers=_headers({"Content-Type": mime, "x-upsert": "false", "cache-control": "31536000"}),
        content=data, timeout=60,
    )
    if resp.status_code not in (200, 201):
        raise UploadError(f"Storage upload failed ({resp.status_code})")
    return {"url": public_url(path), "path": path}


def delete_images(paths: list[str]) -> None:
    """Remove files that are no longer used. Failures are logged, not raised."""
    paths = [p for p in paths if p]
    if not paths:
        return
    if not settings.storage_enabled:
        for p in paths:
            (settings.upload_dir / p).unlink(missing_ok=True)
        return
    try:
        httpx.request("DELETE", f"{settings.SUPABASE_URL}/storage/v1/object/{settings.STORAGE_BUCKET}",
                      headers=_headers(), json={"prefixes": paths}, timeout=30)
    except httpx.HTTPError as exc:
        log.warning("Could not delete images %s: %s", paths, exc)


def path_belongs_to_shop(path: str, shop_id: int) -> bool:
    """Shops may only attach images from their own folder."""
    return path.startswith(f"shops/{shop_id}/") and ".." not in path
