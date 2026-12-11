"""Public marketplace API: anyone can browse shops and products without signing in."""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import CATEGORIES, DiscountCode, Document, Product, Review, Shop
from ..services import catalog
from ..services.views import product_card, product_full, shop_public

router = APIRouter(prefix="/api", tags=["marketplace"])


@router.get("/config")
def public_config():
    """Settings the browser needs. The publishable key is public by design (Supabase docs)."""
    return {
        "supabase_url": settings.SUPABASE_URL,
        "supabase_anon_key": settings.SUPABASE_PUBLISHABLE_KEY,
        "currency": settings.CURRENCY,
        "categories": CATEGORIES,
        "ai_enabled": bool(settings.GROQ_API_KEY),
    }


@router.get("/categories")
def categories(db: Session = Depends(get_db)):
    """Each category with how many products it has and one real product photo for its tile."""
    counts = dict(catalog.visible_products(db).with_entities(Product.category, func.count(Product.id))
                  .group_by(Product.category).all())
    out = []
    for name in CATEGORIES:
        sample = (catalog.visible_products(db).filter(Product.category == name)
                  .order_by(Product.sold_count.desc(), Product.id.desc()).limit(5).all())
        image = next((p.main_image for p in sample if p.main_image), "")
        out.append({"name": name, "count": counts.get(name, 0), "image": image})
    return out


@router.get("/home")
def home(db: Session = Depends(get_db)):
    """Sections of the home page, all built from real shop data."""
    base = catalog.visible_products(db)
    deals = (base.filter(Product.compare_at_price > Product.price, Product.stock > 0)
             .order_by(((Product.compare_at_price - Product.price) / Product.compare_at_price).desc())
             .limit(12).all())  # biggest discount first
    new = base.order_by(Product.created_at.desc()).limit(12).all()
    best = base.filter(Product.sold_count > 0).order_by(Product.sold_count.desc()).limit(8).all()
    top_rated = (base.filter(Product.rating_count > 0)
                 .order_by(Product.rating_avg.desc(), Product.rating_count.desc()).limit(8).all())
    shops = db.query(Shop).filter(Shop.is_open.is_(True)).all()
    product_counts = dict(base.with_entities(Product.shop_id, func.count(Product.id))
                          .group_by(Product.shop_id).all())
    shop_list = sorted(
        [{**shop_public(s), "product_count": product_counts.get(s.id, 0)} for s in shops],
        key=lambda s: s["product_count"], reverse=True)
    return {
        "deals": [product_card(p) for p in deals],
        "new_arrivals": [product_card(p) for p in new],
        "best_sellers": [product_card(p) for p in best],
        "top_rated": [product_card(p) for p in top_rated],
        "shops": [s for s in shop_list if s["product_count"] > 0][:12],
        "stats": {"shops": len(shops), "products": base.count()},
    }


@router.get("/products")
def list_products(
    q: str = "", category: str = "", shop: str = "", sort: str = "",
    min_price: float | None = None, max_price: float | None = None,
    in_stock: bool = False, min_rating: float | None = None,
    page: int = Query(1, ge=1), page_size: int = Query(24, ge=1, le=60),
    db: Session = Depends(get_db),
):
    shop_id = None
    if shop:
        s = db.query(Shop).filter(Shop.slug == shop).first()
        if s is None:
            raise HTTPException(404, "Shop not found")
        shop_id = s.id
    items, total = catalog.search_products(
        db, query=q, category=category, shop_id=shop_id, min_price=min_price, max_price=max_price,
        in_stock=in_stock, min_rating=min_rating, sort=sort, page=page, page_size=page_size)
    return {"items": [product_card(p) for p in items], "total": total, "page": page, "page_size": page_size}


@router.get("/products/{product_id}")
def product_detail(product_id: int, db: Session = Depends(get_db)):
    p = db.get(Product, product_id)
    if p is None or not p.is_active or not p.shop.is_open:
        raise HTTPException(404, "Product not found")
    reviews = (db.query(Review).filter(Review.product_id == p.id)
               .order_by(Review.created_at.desc()).limit(30).all())
    related = (catalog.visible_products(db)
               .filter(Product.category == p.category, Product.id != p.id, Product.stock > 0)
               .order_by(Product.sold_count.desc()).limit(8).all())
    from_shop = (catalog.visible_products(db).filter(Product.shop_id == p.shop_id, Product.id != p.id)
                 .order_by(Product.sold_count.desc()).limit(8).all())
    counts = dict(db.query(Review.rating, func.count(Review.id)).filter(Review.product_id == p.id)
                  .group_by(Review.rating).all())
    return {
        **product_full(p),
        "rating_breakdown": {str(star): counts.get(star, 0) for star in range(5, 0, -1)},
        "shop": shop_public(p.shop),
        "reviews": [{"id": r.id, "author_name": r.author_name or "Customer", "rating": r.rating,
                     "comment": r.comment, "created_at": r.created_at.isoformat()} for r in reviews],
        "related": [product_card(x) for x in related],
        "more_from_shop": [product_card(x) for x in from_shop],
    }


@router.get("/shops")
def list_shops(db: Session = Depends(get_db)):
    counts = dict(catalog.visible_products(db).with_entities(Product.shop_id, func.count(Product.id))
                  .group_by(Product.shop_id).all())
    shops = db.query(Shop).filter(Shop.is_open.is_(True)).order_by(Shop.name).all()
    return [{**shop_public(s), "product_count": counts.get(s.id, 0)} for s in shops]


@router.get("/shops/{slug}")
def shop_detail(slug: str, db: Session = Depends(get_db)):
    s = db.query(Shop).filter(Shop.slug == slug).first()
    if s is None or not s.is_open:
        raise HTTPException(404, "Shop not found")
    products = catalog.visible_products(db).filter(Product.shop_id == s.id)
    rating = (db.query(func.avg(Review.rating), func.count(Review.id))
              .filter(Review.shop_id == s.id).first())
    vouchers = (db.query(DiscountCode)
                .filter(DiscountCode.shop_id == s.id, DiscountCode.is_active.is_(True),
                        DiscountCode.is_public.is_(True)).all())
    docs = db.query(Document.filename).filter(Document.shop_id == s.id).all()
    return {
        **shop_public(s),
        "product_count": products.count(),
        "categories": sorted({c for (c,) in products.with_entities(Product.category).distinct()}),
        "rating_avg": round(float(rating[0] or 0), 1),
        "rating_count": rating[1] or 0,
        "vouchers": [{"code": v.code, "percent": v.percent, "min_order": v.min_order}
                     for v in vouchers if not v.max_uses or v.used_count < v.max_uses],
        "policies": [d for (d,) in docs],
    }
