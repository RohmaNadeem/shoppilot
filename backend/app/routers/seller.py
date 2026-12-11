"""Seller Center API: open a shop, manage products (with photos), orders, vouchers,
knowledge-base documents and support tickets.

The shop always comes from get_my_shop (the shop owned by the signed-in user), so a seller
can never read or change another shop's data.
"""
import re
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import rag, storage
from ..config import settings
from ..database import get_db
from ..deps import get_current_user, get_my_shop
from ..models import (CATEGORIES, DiscountCode, Document, Order, Product, ProductImage, Profile,
                      Review, Shop, Ticket)
from ..services import commerce
from ..services.commerce import CommerceError
from ..services.views import order_view, product_full, shop_public, ticket_view

router = APIRouter(prefix="/api/seller", tags=["seller"])

RESERVED_SLUGS = {"admin", "api", "app", "seller", "account", "cart", "checkout", "login", "signup"}


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:60]


# --------------------------------------------------------------------------------- shop
class ShopIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    slug: str = Field("", max_length=60)
    tagline: str = Field("", max_length=160)
    description: str = Field("", max_length=4000)
    city: str = Field("", max_length=80)
    contact_email: str = Field("", max_length=200)
    contact_phone: str = Field("", max_length=30)
    shipping_fee: float = Field(0, ge=0, le=100000)
    free_shipping_over: float = Field(0, ge=0, le=10000000)
    logo_url: str = Field("", max_length=500)
    banner_url: str = Field("", max_length=500)
    is_open: bool = True


def _check_media_url(url: str, shop_id: int | None) -> None:
    """Logo and banner must be images this shop uploaded through /uploads."""
    if not url:
        return
    marker = "/uploads/" if not settings.storage_enabled else f"/{settings.STORAGE_BUCKET}/"
    path = url.split(marker, 1)[-1] if marker in url else ""
    if shop_id is None or not storage.path_belongs_to_shop(path, shop_id):
        raise HTTPException(400, "Upload the image first, then save")


@router.get("/shop")
def my_shop(shop: Shop = Depends(get_my_shop)):
    return shop_public(shop)


@router.post("/shop")
def open_shop(body: ShopIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    if db.query(Shop).filter(Shop.owner_id == user.id).first():
        raise HTTPException(400, "You already have a shop")
    slug = slugify(body.slug or body.name)
    if len(slug) < 3 or slug in RESERVED_SLUGS:
        raise HTTPException(400, "Choose a longer shop link (at least 3 letters)")
    if db.query(Shop).filter(Shop.slug == slug).first():
        raise HTTPException(400, f"The link '{slug}' is taken. Try another one.")
    data = body.model_dump(exclude={"slug", "logo_url", "banner_url"})
    shop = Shop(owner_id=user.id, slug=slug, **data)
    shop.contact_email = shop.contact_email or user.email
    db.add(shop)
    db.commit()
    return shop_public(shop)


@router.patch("/shop")
def update_shop(body: ShopIn, shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    _check_media_url(body.logo_url, shop.id)
    _check_media_url(body.banner_url, shop.id)
    for key, value in body.model_dump(exclude={"slug"}).items():
        setattr(shop, key, value)
    db.commit()
    return shop_public(shop)


# ------------------------------------------------------------------------------ uploads
@router.post("/uploads")
async def upload(file: UploadFile = File(...), shop: Shop = Depends(get_my_shop)):
    """Upload one image into this shop's folder. Returns its public URL and storage path."""
    data = await file.read()
    try:
        return storage.upload_image(data, folder=f"shops/{shop.id}")
    except storage.UploadError as exc:
        raise HTTPException(400, str(exc))


# ------------------------------------------------------------------------------- stats
@router.get("/stats")
def stats(days: int = 30, shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    days = max(1, min(days, 365))
    since = datetime.now(timezone.utc) - timedelta(days=days)
    orders = (db.query(Order).filter(Order.shop_id == shop.id, Order.created_at >= since).all())
    live = [o for o in orders if o.status != "cancelled"]
    by_day: dict[str, dict] = {}
    for i in range(days):
        day = (datetime.now(timezone.utc) - timedelta(days=days - 1 - i)).strftime("%Y-%m-%d")
        by_day[day] = {"date": day, "revenue": 0.0, "orders": 0}
    for o in live:
        day = o.created_at.strftime("%Y-%m-%d")
        if day in by_day:
            by_day[day]["revenue"] = round(by_day[day]["revenue"] + o.total, 2)
            by_day[day]["orders"] += 1
    status_counts = dict(db.query(Order.status, func.count(Order.id)).filter(Order.shop_id == shop.id)
                         .group_by(Order.status).all())
    top: dict[str, dict] = {}
    for o in live:
        for item in o.items:
            t = top.setdefault(item.name, {"name": item.name, "quantity": 0, "revenue": 0.0})
            t["quantity"] += item.quantity
            t["revenue"] = round(t["revenue"] + item.quantity * item.unit_price, 2)
    return {
        "days": days,
        "revenue": round(sum(o.total for o in live), 2),
        "orders": len(live),
        "cancelled": len(orders) - len(live),
        "avg_order_value": round(sum(o.total for o in live) / len(live), 2) if live else 0,
        "ai_orders": sum(1 for o in live if o.source == "ai_agent"),
        "series": list(by_day.values()),
        "status_counts": status_counts,
        "top_products": sorted(top.values(), key=lambda t: t["revenue"], reverse=True)[:5],
        "low_stock": [{"id": p.id, "name": p.name, "variant": p.variant, "stock": p.stock}
                      for p in db.query(Product).filter(Product.shop_id == shop.id, Product.is_active.is_(True),
                                                        Product.stock <= 5).order_by(Product.stock).limit(10)],
        "open_tickets": db.query(Ticket).filter(Ticket.shop_id == shop.id, Ticket.status == "open").count(),
        "product_count": db.query(Product).filter(Product.shop_id == shop.id).count(),
    }


# ----------------------------------------------------------------------------- products
class ImageIn(BaseModel):
    url: str = Field(..., max_length=500)
    path: str = Field(..., max_length=300)


class ProductIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    variant: str = Field("", max_length=120)
    brand: str = Field("", max_length=80)
    category: str
    description: str = Field("", max_length=8000)
    tags: str = Field("", max_length=300)
    sku: str = Field("", max_length=60)
    price: float = Field(..., gt=0, le=10000000)
    compare_at_price: float = Field(0, ge=0, le=10000000)
    stock: int = Field(0, ge=0, le=1000000)
    is_active: bool = True
    images: list[ImageIn] = Field(default_factory=list, max_length=8)


def _my_product(db: Session, shop: Shop, product_id: int) -> Product:
    p = db.query(Product).filter(Product.id == product_id, Product.shop_id == shop.id).first()
    if p is None:
        raise HTTPException(404, "Product not found")
    return p


def _apply_product(p: Product, body: ProductIn, shop: Shop) -> list[str]:
    """Copy the form into the product. Returns storage paths of photos that were removed."""
    if body.category not in CATEGORIES:
        raise HTTPException(400, "Pick a category from the list")
    if body.compare_at_price and body.compare_at_price <= body.price:
        raise HTTPException(400, "The old price must be higher than the selling price")
    if body.is_active and not body.images:
        raise HTTPException(400, "Add at least one photo before publishing")
    for img in body.images:
        if not storage.path_belongs_to_shop(img.path, shop.id):
            raise HTTPException(400, "One of the photos does not belong to your shop")
    for key, value in body.model_dump(exclude={"images"}).items():
        setattr(p, key, value.strip() if isinstance(value, str) else value)
    old_paths = {i.path for i in p.images}
    new_paths = {img.path for img in body.images}
    p.images = [ProductImage(url=img.url, path=img.path, position=i) for i, img in enumerate(body.images)]
    return list(old_paths - new_paths)


@router.get("/products")
def list_products(q: str = "", shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    query = db.query(Product).filter(Product.shop_id == shop.id)
    if q:
        query = query.filter(func.lower(Product.name).contains(q.lower()))
    return [product_full(p) for p in query.order_by(Product.created_at.desc()).all()]


@router.get("/products/{product_id}")
def get_product(product_id: int, shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    return product_full(_my_product(db, shop, product_id))


@router.post("/products")
def create_product(body: ProductIn, shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    p = Product(shop_id=shop.id, price=body.price, category=body.category, name=body.name)
    _apply_product(p, body, shop)
    db.add(p)
    db.commit()
    return product_full(p)


@router.put("/products/{product_id}")
def update_product(product_id: int, body: ProductIn, shop: Shop = Depends(get_my_shop),
                   db: Session = Depends(get_db)):
    p = _my_product(db, shop, product_id)
    removed = _apply_product(p, body, shop)
    db.commit()
    storage.delete_images(removed)
    return product_full(p)


@router.delete("/products/{product_id}")
def delete_product(product_id: int, shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    """Products that were ordered are archived (orders keep their history); others are deleted."""
    p = _my_product(db, shop, product_id)
    from ..models import CartItem, OrderItem, WishlistItem
    ordered = db.query(OrderItem.id).filter(OrderItem.product_id == p.id).first()
    db.query(CartItem).filter(CartItem.product_id == p.id).delete()
    db.query(WishlistItem).filter(WishlistItem.product_id == p.id).delete()
    if ordered:
        p.is_active = False
        db.commit()
        return {"archived": True}
    paths = [i.path for i in p.images]
    db.query(Review).filter(Review.product_id == p.id).delete()
    db.delete(p)
    db.commit()
    storage.delete_images(paths)
    return {"deleted": True}


# ------------------------------------------------------------------------------- orders
class StatusIn(BaseModel):
    status: str
    tracking_number: str = Field("", max_length=80)
    note: str = Field("", max_length=200)


def _shop_order(db: Session, shop: Shop, number: str) -> Order:
    o = db.query(Order).filter(Order.number == number.upper(), Order.shop_id == shop.id).first()
    if o is None:
        raise HTTPException(404, "Order not found")
    return o


@router.get("/orders")
def list_orders(status: str = "", q: str = "", shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    query = db.query(Order).filter(Order.shop_id == shop.id)
    if status:
        query = query.filter(Order.status == status)
    if q:
        like = f"%{q.lower()}%"
        query = query.filter(func.lower(Order.number).like(like) | func.lower(Order.customer_name).like(like))
    return [order_view(o, for_seller=True) for o in query.order_by(Order.created_at.desc()).limit(200)]


@router.get("/orders/{number}")
def get_order(number: str, shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    return order_view(_shop_order(db, shop, number), for_seller=True)


@router.patch("/orders/{number}")
def set_status(number: str, body: StatusIn, shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    try:
        o = commerce.change_status(db, _shop_order(db, shop, number), body.status, body.tracking_number, body.note)
    except CommerceError as exc:
        raise HTTPException(400, str(exc))
    return order_view(o, for_seller=True)


# ----------------------------------------------------------------------------- vouchers
class VoucherIn(BaseModel):
    code: str = Field(..., min_length=3, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")
    percent: float = Field(..., gt=0, le=90)
    min_order: float = Field(0, ge=0)
    max_uses: int = Field(0, ge=0)
    is_public: bool = True
    is_active: bool = True


def _voucher_view(d: DiscountCode) -> dict:
    return {"id": d.id, "code": d.code, "percent": d.percent, "min_order": d.min_order,
            "max_uses": d.max_uses, "used_count": d.used_count, "is_public": d.is_public,
            "is_active": d.is_active}


@router.get("/vouchers")
def list_vouchers(shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    rows = db.query(DiscountCode).filter(DiscountCode.shop_id == shop.id).order_by(DiscountCode.id.desc())
    return [_voucher_view(d) for d in rows]


@router.post("/vouchers")
def create_voucher(body: VoucherIn, shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    code = body.code.upper()
    if db.query(DiscountCode).filter_by(shop_id=shop.id, code=code).first():
        raise HTTPException(400, "You already have a voucher with this code")
    d = DiscountCode(shop_id=shop.id, **{**body.model_dump(), "code": code})
    db.add(d)
    db.commit()
    return _voucher_view(d)


@router.put("/vouchers/{voucher_id}")
def update_voucher(voucher_id: int, body: VoucherIn, shop: Shop = Depends(get_my_shop),
                   db: Session = Depends(get_db)):
    d = db.query(DiscountCode).filter_by(id=voucher_id, shop_id=shop.id).first()
    if d is None:
        raise HTTPException(404, "Voucher not found")
    for key, value in body.model_dump().items():
        setattr(d, key, value.upper() if key == "code" else value)
    db.commit()
    return _voucher_view(d)


# ---------------------------------------------------------------------- knowledge base
@router.get("/documents")
def list_documents(shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    rows = db.query(Document).filter(Document.shop_id == shop.id).order_by(Document.created_at.desc())
    return [{"id": d.id, "filename": d.filename, "chunk_count": d.chunk_count, "characters": len(d.content),
             "created_at": d.created_at.isoformat()} for d in rows]


@router.post("/documents")
async def upload_document(file: UploadFile = File(...), shop: Shop = Depends(get_my_shop),
                          db: Session = Depends(get_db)):
    name = (file.filename or "document").split("/")[-1].split("\\")[-1][:200]
    if not any(name.lower().endswith(ext) for ext in rag.SUPPORTED_EXTENSIONS):
        raise HTTPException(400, "Upload a PDF, TXT, MD or CSV file")
    data = await file.read()
    if len(data) > settings.MAX_DOC_MB * 1024 * 1024:
        raise HTTPException(400, f"File is larger than {settings.MAX_DOC_MB} MB")
    try:
        text = rag.extract_text(name, data)
    except Exception as exc:
        raise HTTPException(400, f"Could not read this file: {exc}")
    if len(text) < 20:
        raise HTTPException(400, "No text found in this file. Scanned PDFs (images) are not supported.")
    doc = db.query(Document).filter_by(shop_id=shop.id, filename=name).first()
    if doc is None:
        doc = Document(shop_id=shop.id, filename=name, content=text)
        db.add(doc)
        db.flush()
    else:
        doc.content = text  # same file name uploaded again = replace it
    chunks = rag.index_document(db, doc)
    db.commit()
    return {"id": doc.id, "filename": doc.filename, "chunk_count": chunks}


@router.delete("/documents/{doc_id}")
def delete_document(doc_id: int, shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    doc = db.query(Document).filter_by(id=doc_id, shop_id=shop.id).first()
    if doc is None:
        raise HTTPException(404, "Document not found")
    rag.delete_document(db, doc)
    db.commit()
    return {"ok": True}


class AskDocsIn(BaseModel):
    question: str = Field(..., min_length=2, max_length=500)


@router.post("/documents/test")
def test_retrieval(body: AskDocsIn, shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    """Show which passages the assistant would read for a question (no LLM involved)."""
    hits = rag.retrieve(db, body.question, shop_ids=[shop.id], include_platform=False)
    return {"threshold": rag.min_similarity(), "embedding": rag.get_embedder().name,
            "passages": [{"source": h.source, "score": h.score, "text": h.text} for h in hits]}


# ------------------------------------------------------------------------------ tickets
class ResolveIn(BaseModel):
    resolution_note: str = Field(..., min_length=2, max_length=2000)


@router.get("/tickets")
def list_tickets(status: str = "", shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    q = db.query(Ticket).filter(Ticket.shop_id == shop.id)
    if status:
        q = q.filter(Ticket.status == status)
    return [ticket_view(t) for t in q.order_by(Ticket.created_at.desc()).limit(200)]


@router.patch("/tickets/{ticket_id}")
def resolve_ticket(ticket_id: int, body: ResolveIn, shop: Shop = Depends(get_my_shop),
                   db: Session = Depends(get_db)):
    t = db.query(Ticket).filter_by(id=ticket_id, shop_id=shop.id).first()
    if t is None:
        raise HTTPException(404, "Ticket not found")
    t.status = "resolved"
    t.resolution_note = body.resolution_note.strip()
    db.commit()
    return ticket_view(t)


# ------------------------------------------------------------------------------ reviews
@router.get("/reviews")
def list_reviews(shop: Shop = Depends(get_my_shop), db: Session = Depends(get_db)):
    rows = (db.query(Review, Product.name).join(Product, Product.id == Review.product_id)
            .filter(Review.shop_id == shop.id).order_by(Review.created_at.desc()).limit(100).all())
    return [{"id": r.id, "product_id": r.product_id, "product_name": name, "rating": r.rating,
             "comment": r.comment, "author_name": r.author_name, "created_at": r.created_at.isoformat()}
            for r, name in rows]
