"""Product search, used by the search page and by the shopping agent."""
from __future__ import annotations

import re

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..models import Product, Shop

_STOP = {"a", "an", "the", "i", "want", "need", "looking", "for", "do", "you", "have", "any", "in",
         "of", "to", "me", "show", "find", "with", "and", "please", "some", "is", "there", "under",
         "below", "above", "over", "rs", "pkr", "cheap", "best", "good", "buy", "get", "can", "one",
         "something", "items", "item", "products", "product"}

SORTS = {
    "new": Product.created_at.desc(),
    "price_asc": Product.price.asc(),
    "price_desc": Product.price.desc(),
    "popular": Product.sold_count.desc(),
    "rating": Product.rating_avg.desc(),
}


def search_words(query: str) -> list[str]:
    words = []
    for w in re.findall(r"[a-z0-9]+", (query or "").lower()):
        if w in _STOP or len(w) < 2:
            continue
        if len(w) > 3 and w.endswith("s"):
            w = w[:-1]  # "hoodies" also finds "hoodie"
        words.append(w)
    return words


def visible_products(db: Session):
    """Products a shopper may see: published and from an open shop."""
    return db.query(Product).join(Shop, Shop.id == Product.shop_id).filter(
        Product.is_active.is_(True), Shop.is_open.is_(True))


def search_products(db: Session, query: str = "", category: str = "", shop_id: int | None = None,
                    min_price: float | None = None, max_price: float | None = None,
                    in_stock: bool = False, min_rating: float | None = None, sort: str = "",
                    page: int = 1, page_size: int = 24) -> tuple[list[Product], int]:
    q = visible_products(db)
    words = search_words(query)
    if words:
        # Every word must appear somewhere in the product's text (name, brand, tags ...).
        haystack = func.lower(Product.name + " " + Product.variant + " " + Product.brand + " " +
                              Product.category + " " + Product.tags + " " + Product.description +
                              " " + Shop.name)
        for w in words:
            q = q.filter(haystack.contains(w))
    if category:
        q = q.filter(Product.category == category)
    if shop_id:
        q = q.filter(Product.shop_id == shop_id)
    if min_price is not None:
        q = q.filter(Product.price >= min_price)
    if max_price is not None:
        q = q.filter(Product.price <= max_price)
    if in_stock:
        q = q.filter(Product.stock > 0)
    if min_rating:
        q = q.filter(Product.rating_avg >= min_rating)

    total = q.count()
    order = SORTS.get(sort)
    if order is None:  # default: in-stock first, then best sellers, then newest
        q = q.order_by((Product.stock > 0).desc(), Product.sold_count.desc(), Product.created_at.desc())
    else:
        q = q.order_by(order, Product.id.desc())
    page = max(page, 1)
    page_size = max(1, min(page_size, 60))
    return q.offset((page - 1) * page_size).limit(page_size).all(), total


def loose_search(db: Session, query: str, limit: int = 8, **filters) -> list[Product]:
    """Agent-friendly search: try all words first; if nothing matches, accept any word."""
    found, _ = search_products(db, query=query, page_size=limit, **filters)
    if found or not search_words(query):
        return found
    seen, results = set(), []
    for word in search_words(query):
        part, _ = search_products(db, query=word, page_size=limit, **filters)
        for p in part:
            if p.id not in seen:
                seen.add(p.id)
                results.append(p)
    return results[:limit]
