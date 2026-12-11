"""Every tool the agents can call (function calling).

Rules every tool follows:
1. The user and shop come from ToolContext (set by the server), never from the LLM.
2. Arguments from the LLM are untrusted, so each tool checks them.
3. Tools reuse services/commerce.py, so the AI follows the same rules as the website.
4. Each result has a short "summary" that the chat shows as a receipt.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import func

from .. import rag
from ..models import (CATEGORIES, Address, DiscountCode, Document, Order, Product, ProductImage,
                      Review, Shop, Ticket)
from ..storage import public_url
from ..services import catalog, commerce
from ..services.commerce import CommerceError
from ..services.views import product_card
from .base import Tool, ToolContext


# ------------------------------------------------------------------------------ helpers
def _int(value, default=None):
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default


def _float(value, default=None):
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _money(ctx: ToolContext, amount: float) -> str:
    return f"{ctx.currency} {amount:,.0f}"


def _login_needed() -> dict:
    return {"error": "The customer is not signed in. Ask them to sign in (top right) to use the cart "
                     "and place orders, then try again."}


def _find_shop(ctx: ToolContext, name_or_slug: str | None) -> Shop | None:
    if not name_or_slug:
        return ctx.shop
    text = str(name_or_slug).strip().lower()
    return (ctx.db.query(Shop).filter(Shop.is_open.is_(True))
            .filter((Shop.slug == text) | (func.lower(Shop.name) == text)).first()
            or ctx.db.query(Shop).filter(Shop.is_open.is_(True), func.lower(Shop.name).contains(text)).first())


def _compact(ctx: ToolContext, p: Product) -> dict:
    return {"product_id": p.id, "name": p.name, "variant": p.variant, "brand": p.brand,
            "shop": p.shop.name, "category": p.category, "price": p.price,
            "old_price": p.compare_at_price or None, "stock": p.stock,
            "rating": round(p.rating_avg, 1) if p.rating_count else None, "reviews": p.rating_count}


def _show(ctx: ToolContext, products: list[Product]) -> None:
    """Remember products so the chat window can show them as clickable cards."""
    seen = {c["id"] for c in ctx.products}
    for p in products:
        if p.id not in seen and len(ctx.products) < 8:
            ctx.products.append(product_card(p))
            seen.add(p.id)


def _cart_view(ctx: ToolContext) -> dict:
    cart = commerce.get_cart(ctx.db, ctx.user)
    return {
        "shops": [{
            "shop": g["shop"]["name"],
            "items": [{"product_id": i["product_id"], "name": i["name"], "variant": i["variant"],
                       "quantity": i["quantity"], "unit_price": i["unit_price"],
                       "enough_stock": i["available"]} for i in g["items"]],
            "subtotal": g["subtotal"], "voucher": g["voucher"], "discount": g["discount"],
            "shipping": g["shipping"], "total": g["total"],
        } for g in cart["shops"]],
        "grand_total": cart["total"], "item_count": cart["count"],
        "summary": f"{cart['count']} item(s), total {_money(ctx, cart['total'])}",
    }


def _order_brief(ctx: ToolContext, o: Order) -> dict:
    return {"order_number": o.number, "shop": o.shop.name, "status": o.status,
            "payment": f"cash on delivery ({o.payment_status})",
            "items": [f"{i.quantity} x {i.name}" for i in o.items], "total": _money(ctx, o.total),
            "tracking_number": o.tracking_number or None,
            "placed_on": o.created_at.strftime("%d %b %Y"),
            "timeline": [f"{e.created_at:%d %b %H:%M} {e.status}: {e.note}" for e in o.events]}


def _kb_search(ctx: ToolContext, query: str, shop_ids: list[int], include_platform: bool = True) -> dict:
    query = str(query or "").strip()
    if not query:
        return {"error": "query is required"}
    hits = rag.retrieve(ctx.db, query, shop_ids=shop_ids, include_platform=include_platform)
    if not hits:
        return {"found": False, "summary": "nothing relevant in the knowledge base",
                "instruction": "The documents do not answer this. Do NOT answer from general knowledge. "
                               "Say you don't have that information and offer a support ticket."}
    sources = sorted({h.source for h in hits})
    return {"found": True, "summary": f"{len(hits)} passage(s) from {', '.join(sources)}",
            "passages": [{"source": h.source, "similarity": h.score, "text": h.text} for h in hits]}


# =========================================================================== CUSTOMER
def search_products(ctx: ToolContext, args: dict) -> dict:
    query = str(args.get("query") or "")
    category = args.get("category") or ""
    if category and category not in CATEGORIES:
        category = ""
    shop = None
    if args.get("shop"):
        shop = _find_shop(ctx, args["shop"])
    elif ctx.shop and not args.get("all_shops"):
        shop = ctx.shop
    found = catalog.loose_search(
        ctx.db, query, limit=8, category=category, shop_id=shop.id if shop else None,
        min_price=_float(args.get("min_price")), max_price=_float(args.get("max_price")),
        in_stock=bool(args.get("in_stock_only", True)), sort=args.get("sort") or "")
    _show(ctx, found)
    where = f" in {shop.name}" if shop else " across all shops"
    return {"count": len(found), "searched": where.strip(), "products": [_compact(ctx, p) for p in found],
            "summary": f"{len(found)} product(s) found{where}"}


def get_product_details(ctx: ToolContext, args: dict) -> dict:
    p = ctx.db.get(Product, _int(args.get("product_id"), -1))
    if p is None or not p.is_active:
        return {"error": "No product with that id. Use search_products first."}
    _show(ctx, [p])
    reviews = (ctx.db.query(Review).filter(Review.product_id == p.id)
               .order_by(Review.created_at.desc()).limit(5).all())
    return {**_compact(ctx, p), "description": p.description[:1500], "tags": p.tags,
            "shop_shipping_fee": p.shop.shipping_fee, "shop_free_shipping_over": p.shop.free_shipping_over or None,
            "recent_reviews": [{"rating": r.rating, "comment": r.comment[:300]} for r in reviews],
            "summary": f"details of {p.name}"}


def get_shop_info(ctx: ToolContext, args: dict) -> dict:
    shop = _find_shop(ctx, args.get("shop"))
    if shop is None:
        names = [s.name for s in ctx.db.query(Shop).filter(Shop.is_open.is_(True)).limit(30)]
        return {"error": "Shop not found.", "open_shops": names}
    vouchers = ctx.db.query(DiscountCode).filter_by(shop_id=shop.id, is_active=True, is_public=True).all()
    docs = [d for (d,) in ctx.db.query(Document.filename).filter(Document.shop_id == shop.id)]
    return {"name": shop.name, "tagline": shop.tagline, "about": shop.description[:800], "city": shop.city,
            "shipping_fee": shop.shipping_fee, "free_shipping_over": shop.free_shipping_over or None,
            "contact_email": shop.contact_email, "public_vouchers":
                [{"code": v.code, "percent": v.percent, "min_order": v.min_order} for v in vouchers],
            "policy_documents": docs, "payment": "Cash on delivery",
            "summary": f"info for {shop.name}"}


def add_to_cart(ctx: ToolContext, args: dict) -> dict:
    if ctx.user is None:
        return _login_needed()
    try:
        commerce.add_to_cart(ctx.db, ctx.user, _int(args.get("product_id"), -1), _int(args.get("quantity"), 1))
    except CommerceError as exc:
        return {"error": str(exc)}
    ctx.cart_changed = True
    view = _cart_view(ctx)
    view["summary"] = "added to cart; " + view["summary"]
    return view


def view_cart(ctx: ToolContext, args: dict) -> dict:
    if ctx.user is None:
        return _login_needed()
    return _cart_view(ctx)


def update_cart_item(ctx: ToolContext, args: dict) -> dict:
    if ctx.user is None:
        return _login_needed()
    try:
        commerce.set_cart_quantity(ctx.db, ctx.user, _int(args.get("product_id"), -1),
                                   _int(args.get("quantity"), 0))
    except CommerceError as exc:
        return {"error": str(exc)}
    ctx.cart_changed = True
    return _cart_view(ctx)


def apply_voucher(ctx: ToolContext, args: dict) -> dict:
    if ctx.user is None:
        return _login_needed()
    try:
        applied = commerce.apply_voucher(ctx.db, ctx.user, str(args.get("code") or ""))
    except CommerceError as exc:
        return {"error": str(exc)}
    ctx.cart_changed = True
    view = _cart_view(ctx)
    view["applied"] = applied
    view["summary"] = f"voucher applied ({', '.join(a['shop'] for a in applied)}); " + view["summary"]
    return view


def list_my_addresses(ctx: ToolContext, args: dict) -> dict:
    if ctx.user is None:
        return _login_needed()
    rows = (ctx.db.query(Address).filter(Address.user_id == ctx.user.id)
            .order_by(Address.is_default.desc(), Address.id.desc()).all())
    if not rows:
        return {"addresses": [], "summary": "no saved addresses",
                "instruction": "Ask the customer to add an address in Account > Addresses "
                               "(or at checkout), then continue."}
    return {"addresses": [{"address_id": a.id, "label": a.label, "name": a.full_name, "phone": a.phone,
                           "address": a.one_line(), "default": a.is_default} for a in rows],
            "summary": f"{len(rows)} saved address(es)"}


def place_order(ctx: ToolContext, args: dict) -> dict:
    """Two-step on purpose: confirm=false shows a preview; confirm=true places the order."""
    if ctx.user is None:
        return _login_needed()
    address_id = _int(args.get("address_id"))
    address = (ctx.db.query(Address).filter_by(id=address_id, user_id=ctx.user.id).first()
               if address_id else commerce.default_address(ctx.db, ctx.user))
    if address is None:
        return {"error": "No delivery address. Ask the customer to add one in Account > Addresses."}
    view = _cart_view(ctx)
    if not view["shops"]:
        return {"error": "The cart is empty. Add products first."}
    if not args.get("confirm"):
        return {"preview": view, "deliver_to": f"{address.full_name}, {address.phone}, {address.one_line()}",
                "payment": "Cash on delivery", "summary": f"preview: {view['summary']}",
                "instruction": "Show this summary and ask the customer to confirm before placing the order."}
    try:
        orders = commerce.checkout(ctx.db, ctx.user, address, note=str(args.get("note") or ""), source="ai_agent")
    except CommerceError as exc:
        return {"error": str(exc)}
    ctx.cart_changed = True
    ctx.orders.extend(o.number for o in orders)
    return {"placed": [_order_brief(ctx, o) for o in orders], "payment": "Cash on delivery",
            "summary": f"placed {len(orders)} order(s): {', '.join(o.number for o in orders)}"}


def ask_support_agent(ctx: ToolContext, args: dict) -> dict:
    question = str(args.get("question") or "").strip()
    if not question:
        return {"error": "question is required"}
    if ctx.delegate is None:
        return {"error": "Support agent is not available here"}
    return {"support_agent_answer": ctx.delegate("support", question), "summary": "support agent answered"}


# -------------------------------------------------------------------------- support
def search_knowledge_base(ctx: ToolContext, args: dict) -> dict:
    shop_ids = []
    if args.get("shop"):
        shop = _find_shop(ctx, args["shop"])
        if shop:
            shop_ids.append(shop.id)
    elif ctx.shop:
        shop_ids.append(ctx.shop.id)
    elif ctx.user:
        # On marketplace pages, also look at policies of shops the customer bought from.
        recent = (ctx.db.query(Order.shop_id).filter(Order.customer_id == ctx.user.id)
                  .order_by(Order.created_at.desc()).limit(10).all())
        shop_ids = list(dict.fromkeys(sid for (sid,) in recent))
    return _kb_search(ctx, args.get("query"), shop_ids)


def _find_order(ctx: ToolContext, number: str, email: str = "") -> Order | None:
    number = str(number or "").strip().upper()
    order = ctx.db.query(Order).filter(Order.number == number).first()
    if order is None:
        return None
    if ctx.user is not None:
        return order if order.customer_id == ctx.user.id else None
    # Guests must give the email used for the order (same answer for "wrong email" and "no order").
    return order if email and order.customer_email == str(email).strip().lower() else None


def my_orders(ctx: ToolContext, args: dict) -> dict:
    if ctx.user is None:
        return _login_needed()
    q = ctx.db.query(Order).filter(Order.customer_id == ctx.user.id)
    if args.get("status"):
        q = q.filter(Order.status == str(args["status"]).lower())
    rows = q.order_by(Order.created_at.desc()).limit(min(_int(args.get("limit"), 5) or 5, 10)).all()
    return {"orders": [_order_brief(ctx, o) for o in rows], "summary": f"{len(rows)} order(s)"}


def get_order_status(ctx: ToolContext, args: dict) -> dict:
    order = _find_order(ctx, args.get("order_number"), args.get("email", ""))
    if order is None:
        hint = "" if ctx.user else " Guests must give the email used for the order."
        return {"error": "No order found with that number for this customer." + hint}
    return {**_order_brief(ctx, order), "summary": f"order {order.number}: {order.status}"}


def cancel_order(ctx: ToolContext, args: dict) -> dict:
    if ctx.user is None:
        return _login_needed()
    order = _find_order(ctx, args.get("order_number"))
    if order is None:
        return {"error": "No order found with that number for this customer."}
    if not args.get("confirm"):
        return {"order": _order_brief(ctx, order), "can_cancel": order.status in commerce.CUSTOMER_CAN_CANCEL,
                "summary": f"checked {order.number} before cancelling",
                "instruction": "Ask the customer to confirm the cancellation, then call again with confirm=true."}
    try:
        commerce.cancel_by_customer(ctx.db, ctx.user, order, str(args.get("reason") or ""))
    except CommerceError as exc:
        return {"error": str(exc)}
    return {"order_number": order.number, "status": "cancelled", "summary": f"order {order.number} cancelled"}


def create_support_ticket(ctx: ToolContext, args: dict) -> dict:
    subject = str(args.get("subject") or "").strip()[:200]
    if len(subject) < 3:
        return {"error": "A short subject is required"}
    order, shop = None, None
    if args.get("order_number"):
        order = _find_order(ctx, args["order_number"], args.get("email", ""))
        if order is None:
            return {"error": "Order not found for this customer"}
        shop = order.shop
    else:
        shop = _find_shop(ctx, args.get("shop"))
    if shop is None:
        return {"error": "Which shop or order is this about? Ask the customer."}
    name = (ctx.user.full_name if ctx.user else "") or str(args.get("name") or "").strip()
    email = (ctx.user.email if ctx.user else "") or str(args.get("email") or "").strip().lower()
    if "@" not in email:
        return {"error": "Ask the customer for their email so the shop can reply"}
    t = Ticket(shop_id=shop.id, customer_id=ctx.user.id if ctx.user else None, customer_name=name[:120],
               customer_email=email[:200], order_number=order.number if order else "",
               subject=subject, details=str(args.get("details") or "")[:3000], source="ai_agent")
    ctx.db.add(t)
    ctx.db.commit()
    return {"ticket_id": t.id, "shop": shop.name, "status": "open",
            "summary": f"ticket #{t.id} opened with {shop.name}"}


# ============================================================================= SELLER
def _seller_product(ctx: ToolContext, args: dict) -> Product | None:
    pid = _int(args.get("product_id"))
    if pid is not None:
        return ctx.db.query(Product).filter_by(id=pid, shop_id=ctx.shop.id).first()
    return None


def get_sales_summary(ctx: ToolContext, args: dict) -> dict:
    days = max(1, min(_int(args.get("days"), 7) or 7, 365))
    since = datetime.now(timezone.utc) - timedelta(days=days)
    orders = ctx.db.query(Order).filter(Order.shop_id == ctx.shop.id, Order.created_at >= since).all()
    live = [o for o in orders if o.status != "cancelled"]
    counts: dict[str, int] = {}
    for o in orders:
        counts[o.status] = counts.get(o.status, 0) + 1
    best: dict[str, int] = {}
    for o in live:
        for i in o.items:
            best[i.name] = best.get(i.name, 0) + i.quantity
    revenue = sum(o.total for o in live)
    return {"period_days": days, "orders": len(live), "revenue": round(revenue, 2),
            "cancelled": counts.get("cancelled", 0), "by_status": counts,
            "placed_by_ai_agent": sum(1 for o in live if o.source == "ai_agent"),
            "best_sellers": sorted(best.items(), key=lambda kv: kv[1], reverse=True)[:5],
            "waiting_to_confirm": ctx.db.query(Order).filter_by(shop_id=ctx.shop.id, status="pending").count(),
            "summary": f"{len(live)} orders, {_money(ctx, revenue)} in {days} days"}


def get_low_stock(ctx: ToolContext, args: dict) -> dict:
    threshold = max(0, _int(args.get("threshold"), 5) or 5)
    rows = (ctx.db.query(Product).filter(Product.shop_id == ctx.shop.id, Product.is_active.is_(True),
                                          Product.stock <= threshold).order_by(Product.stock).all())
    return {"threshold": threshold, "products": [{"product_id": p.id, "name": p.name, "variant": p.variant,
                                                  "stock": p.stock} for p in rows],
            "summary": f"{len(rows)} product(s) at or below {threshold}"}


def find_my_products(ctx: ToolContext, args: dict) -> dict:
    q = ctx.db.query(Product).filter(Product.shop_id == ctx.shop.id)
    for w in catalog.search_words(str(args.get("query") or "")):
        q = q.filter(func.lower(Product.name + " " + Product.variant + " " + Product.tags).contains(w))
    rows = q.order_by(Product.created_at.desc()).limit(15).all()
    return {"products": [{"product_id": p.id, "name": p.name, "variant": p.variant, "price": p.price,
                          "old_price": p.compare_at_price or None, "stock": p.stock,
                          "published": p.is_active, "photos": len(p.images), "sold": p.sold_count} for p in rows],
            "summary": f"{len(rows)} product(s)"}


def search_shop_orders(ctx: ToolContext, args: dict) -> dict:
    q = ctx.db.query(Order).filter(Order.shop_id == ctx.shop.id)
    if args.get("status"):
        q = q.filter(Order.status == str(args["status"]).lower())
    if args.get("query"):
        like = f"%{str(args['query']).lower()}%"
        q = q.filter(func.lower(Order.number).like(like) | func.lower(Order.customer_name).like(like))
    rows = q.order_by(Order.created_at.desc()).limit(min(_int(args.get("limit"), 10) or 10, 25)).all()
    return {"orders": [{**_order_brief(ctx, o), "customer": o.customer_name, "phone": o.customer_phone,
                        "address": o.shipping_address} for o in rows],
            "summary": f"{len(rows)} order(s) found"}


def update_order_status(ctx: ToolContext, args: dict) -> dict:
    number = str(args.get("order_number") or "").strip().upper()
    order = ctx.db.query(Order).filter_by(number=number, shop_id=ctx.shop.id).first()
    if order is None:
        return {"error": f"No order {number} in your shop"}
    try:
        commerce.change_status(ctx.db, order, str(args.get("status") or ""),
                               str(args.get("tracking_number") or ""), str(args.get("note") or ""))
    except CommerceError as exc:
        return {"error": str(exc)}
    return {"order_number": order.number, "status": order.status, "tracking_number": order.tracking_number,
            "summary": f"order {order.number} is now {order.status}"}


def list_tickets(ctx: ToolContext, args: dict) -> dict:
    status = str(args.get("status") or "open").lower()
    q = ctx.db.query(Ticket).filter(Ticket.shop_id == ctx.shop.id)
    if status != "all":
        q = q.filter(Ticket.status == status)
    rows = q.order_by(Ticket.created_at.desc()).limit(20).all()
    return {"tickets": [{"ticket_id": t.id, "subject": t.subject, "details": t.details[:400],
                         "customer": t.customer_name, "order_number": t.order_number, "status": t.status,
                         "opened": t.created_at.strftime("%d %b")} for t in rows],
            "summary": f"{len(rows)} {status} ticket(s)"}


def resolve_ticket(ctx: ToolContext, args: dict) -> dict:
    t = ctx.db.query(Ticket).filter_by(id=_int(args.get("ticket_id"), -1), shop_id=ctx.shop.id).first()
    if t is None:
        return {"error": "Ticket not found"}
    note = str(args.get("resolution_note") or "").strip()
    if len(note) < 2:
        return {"error": "Write a short resolution note for the customer"}
    t.status, t.resolution_note = "resolved", note[:2000]
    ctx.db.commit()
    return {"ticket_id": t.id, "status": "resolved", "summary": f"ticket #{t.id} resolved"}


def update_stock(ctx: ToolContext, args: dict) -> dict:
    p = _seller_product(ctx, args)
    new = _int(args.get("new_stock"))
    if p is None:
        return {"error": "Product not found in your shop. Use find_my_products to get the id."}
    if new is None or new < 0 or new > 1000000:
        return {"error": "new_stock must be a number between 0 and 1,000,000"}
    old, p.stock = p.stock, new
    ctx.db.commit()
    return {"product": p.name, "old_stock": old, "new_stock": new, "summary": f"{p.name}: stock {old} to {new}"}


def update_price(ctx: ToolContext, args: dict) -> dict:
    p = _seller_product(ctx, args)
    price = _float(args.get("price"))
    if p is None:
        return {"error": "Product not found in your shop. Use find_my_products to get the id."}
    if price is None or price <= 0:
        return {"error": "price must be above 0"}
    old_price = _float(args.get("old_price"), 0) or 0
    if old_price and old_price <= price:
        return {"error": "old_price (the crossed-out price) must be higher than the new price"}
    before = p.price
    p.price, p.compare_at_price = price, old_price
    ctx.db.commit()
    return {"product": p.name, "old": before, "new": price, "crossed_out_price": old_price or None,
            "summary": f"{p.name}: price {_money(ctx, before)} to {_money(ctx, price)}"}


def create_voucher(ctx: ToolContext, args: dict) -> dict:
    code = str(args.get("code") or "").strip().upper()
    percent = _float(args.get("percent"))
    if not code.replace("-", "").replace("_", "").isalnum() or not 3 <= len(code) <= 40:
        return {"error": "Code must be 3-40 letters or numbers"}
    if percent is None or not 0 < percent <= 90:
        return {"error": "percent must be between 1 and 90"}
    if ctx.db.query(DiscountCode).filter_by(shop_id=ctx.shop.id, code=code).first():
        return {"error": f"Voucher {code} already exists"}
    d = DiscountCode(shop_id=ctx.shop.id, code=code, percent=percent,
                     min_order=max(0, _float(args.get("min_order"), 0) or 0),
                     max_uses=max(0, _int(args.get("max_uses"), 0) or 0),
                     is_public=bool(args.get("is_public", True)))
    ctx.db.add(d)
    ctx.db.commit()
    return {"code": code, "percent": percent, "min_order": d.min_order, "max_uses": d.max_uses or "unlimited",
            "summary": f"voucher {code} created ({percent:g}% off)"}


def deactivate_voucher(ctx: ToolContext, args: dict) -> dict:
    code = str(args.get("code") or "").strip().upper()
    d = ctx.db.query(DiscountCode).filter_by(shop_id=ctx.shop.id, code=code).first()
    if d is None:
        return {"error": f"No voucher {code}"}
    d.is_active = False
    ctx.db.commit()
    return {"code": code, "active": False, "summary": f"voucher {code} turned off"}


def _attached(ctx: ToolContext, paths) -> tuple[list[str], list[str]]:
    """Split the paths the LLM gave into photos the owner really attached in this chat, and unknown ones."""
    if isinstance(paths, str):
        paths = [paths]
    good, bad = [], []
    for p in paths or []:
        p = str(p).strip()
        (good if p in ctx.photos else bad).append(p)
    return list(dict.fromkeys(good)), bad


def _no_photo_error(bad: list[str]) -> dict:
    return {"error": f"These photos were not attached in this chat: {bad}. Use only the paths shown in "
                     "[Photos attached: ...], or ask the owner to attach photos with the photo button."}


def create_product(ctx: ToolContext, args: dict) -> dict:
    name = str(args.get("name") or "").strip()[:160]
    category = args.get("category")
    price = _float(args.get("price"))
    old_price = _float(args.get("old_price"), 0) or 0
    if len(name) < 2:
        return {"error": "name is required"}
    if category not in CATEGORIES:
        return {"error": f"category must be one of: {', '.join(CATEGORIES)}"}
    if price is None or price <= 0:
        return {"error": "price must be above 0"}
    if old_price and old_price <= price:
        return {"error": "old_price (the crossed-out price) must be higher than price"}
    photos, bad = _attached(ctx, args.get("photo_paths"))
    if bad:
        return _no_photo_error(bad)
    publish = bool(args.get("publish", True))
    if publish and not photos:
        return {"error": "A live product needs at least one photo. Ask the owner to attach photos with the "
                         "photo button, or create it with publish=false as a draft."}
    p = Product(shop_id=ctx.shop.id, name=name, category=category, price=price, compare_at_price=old_price,
                stock=max(0, _int(args.get("stock"), 0) or 0), variant=str(args.get("variant") or "")[:120],
                brand=str(args.get("brand") or "")[:80], tags=str(args.get("tags") or "")[:300],
                description=str(args.get("description") or "")[:8000], is_active=publish)
    p.images = [ProductImage(url=public_url(path), path=path, position=i) for i, path in enumerate(photos[:8])]
    ctx.db.add(p)
    ctx.db.commit()
    if publish:
        _show(ctx, [p])
    return {"product_id": p.id, "name": p.name, "published": publish, "photos": len(p.images),
            "link": f"/p/{p.id}" if publish else f"/seller/products/{p.id}",
            "summary": f"{'added' if publish else 'saved draft'} '{p.name}' with {len(p.images)} photo(s)"}


def add_product_photos(ctx: ToolContext, args: dict) -> dict:
    p = _seller_product(ctx, args)
    if p is None:
        return {"error": "Product not found in your shop. Use find_my_products to get the id."}
    photos, bad = _attached(ctx, args.get("photo_paths"))
    if bad:
        return _no_photo_error(bad)
    if not photos:
        return {"error": "No photos given. Ask the owner to attach them with the photo button."}
    existing = [img.path for img in p.images]
    new = [ph for ph in photos if ph not in existing]
    if len(existing) + len(new) > 8:
        return {"error": f"A product can have at most 8 photos; it already has {len(existing)}"}
    ordered = (new + existing) if args.get("make_main") else (existing + new)
    old = {img.path: img for img in p.images}
    p.images = [old.get(path) or ProductImage(url=public_url(path), path=path) for path in ordered]
    for i, img in enumerate(p.images):
        img.position = i
    ctx.db.commit()
    return {"product": p.name, "photos": len(p.images), "summary": f"added {len(new)} photo(s) to {p.name}"}


SHOP_TEXT_FIELDS = {"name": 120, "tagline": 160, "description": 4000, "city": 80,
                    "contact_email": 200, "contact_phone": 30}


def get_shop_profile(ctx: ToolContext, args: dict) -> dict:
    s = ctx.shop
    return {"name": s.name, "link": f"/s/{s.slug}", "tagline": s.tagline, "description": s.description,
            "city": s.city, "contact_email": s.contact_email, "contact_phone": s.contact_phone,
            "shipping_fee": s.shipping_fee, "free_shipping_over": s.free_shipping_over,
            "is_open": s.is_open, "has_logo": bool(s.logo_url), "has_banner": bool(s.banner_url),
            "summary": "current shop profile"}


def update_shop_profile(ctx: ToolContext, args: dict) -> dict:
    s, changed = ctx.shop, []
    for field, limit in SHOP_TEXT_FIELDS.items():
        if args.get(field) is not None:
            value = str(args[field]).strip()[:limit]
            if field == "name" and len(value) < 2:
                return {"error": "The shop name must be at least 2 characters"}
            if field == "contact_email" and value and "@" not in value:
                return {"error": "That email address does not look right"}
            setattr(s, field, value)
            changed.append(field)
    for field in ("shipping_fee", "free_shipping_over"):
        if args.get(field) is not None:
            value = _float(args[field])
            if value is None or value < 0:
                return {"error": f"{field} must be 0 or more"}
            setattr(s, field, value)
            changed.append(field)
    if args.get("is_open") is not None:
        s.is_open = bool(args["is_open"])
        changed.append("is_open")
    for field, column in (("logo_photo", "logo_url"), ("banner_photo", "banner_url")):
        if args.get(field):
            photos, bad = _attached(ctx, [args[field]])
            if bad:
                return _no_photo_error(bad)
            setattr(s, column, public_url(photos[0]))
            changed.append(column)
    if not changed:
        return {"error": "Nothing to change. Pass only the fields the owner wants to update."}
    ctx.db.commit()
    return {"changed": changed, "summary": f"shop profile updated: {', '.join(changed)}"}


def ask_copywriter(ctx: ToolContext, args: dict) -> dict:
    """Works for an existing product (product_id) or for a new one (name + details from the owner)."""
    if ctx.delegate is None:
        return {"error": "Copywriter is not available"}
    p = _seller_product(ctx, args)
    if p is not None:
        brief = (f"Product: {p.name}\nVariant: {p.variant}\nBrand: {p.brand}\nCategory: {p.category}\n"
                 f"Price: {_money(ctx, p.price)}\nTags: {p.tags}\nCurrent description: {p.description or '(none)'}\n")
        label = p.name
    elif args.get("name"):
        brief = (f"Product: {args['name']}\nCategory: {args.get('category') or ''}\n"
                 f"Facts from the owner: {args.get('details') or 'none'}\n")
        label = str(args["name"])
    else:
        return {"error": "Give a product_id, or the name and details of the new product."}
    brief += f"Shop: {ctx.shop.name}\nOwner's instructions: {args.get('instructions') or 'none'}"
    return {"product_id": p.id if p else None, "draft_description": ctx.delegate("copywriter", brief),
            "summary": f"copywriter drafted a description for {label}"}


def update_product_description(ctx: ToolContext, args: dict) -> dict:
    p = _seller_product(ctx, args)
    text = str(args.get("description") or "").strip()
    if p is None:
        return {"error": "Product not found in your shop"}
    if len(text) < 10:
        return {"error": "description is too short"}
    p.description = text[:8000]
    ctx.db.commit()
    return {"product": p.name, "summary": f"description of {p.name} updated"}


def search_my_documents(ctx: ToolContext, args: dict) -> dict:
    return _kb_search(ctx, args.get("query"), [ctx.shop.id], include_platform=True)


def get_recent_reviews(ctx: ToolContext, args: dict) -> dict:
    q = (ctx.db.query(Review, Product.name).join(Product, Product.id == Review.product_id)
         .filter(Review.shop_id == ctx.shop.id))
    if args.get("max_rating"):
        q = q.filter(Review.rating <= _int(args["max_rating"], 5))
    rows = q.order_by(Review.created_at.desc()).limit(15).all()
    return {"reviews": [{"product": n, "rating": r.rating, "comment": r.comment[:300]} for r, n in rows],
            "summary": f"{len(rows)} review(s)"}


# ======================================================================= tool registry
def _t(name, description, properties=None, required=None, func=None) -> Tool:
    return Tool(name=name, description=description,
                parameters={"type": "object", "properties": properties or {}, "required": required or []},
                func=func)


STR, NUM, INT, BOOL = {"type": "string"}, {"type": "number"}, {"type": "integer"}, {"type": "boolean"}

T_SEARCH = _t("search_products",
              "Search products. On a shop page it searches that shop unless all_shops=true.",
              {"query": {**STR, "description": "what the customer wants, e.g. 'black hoodie'"},
               "category": {"type": "string", "enum": CATEGORIES},
               "min_price": NUM, "max_price": NUM,
               "shop": {**STR, "description": "shop name or slug, only if the customer named one"},
               "all_shops": {**BOOL, "description": "search the whole marketplace"},
               "in_stock_only": {**BOOL, "description": "default true"},
               "sort": {"type": "string", "enum": ["price_asc", "price_desc", "popular", "rating", "new"]}},
              [], search_products)
T_DETAILS = _t("get_product_details", "Full details, shipping and recent reviews of one product.",
               {"product_id": INT}, ["product_id"], get_product_details)
T_SHOP = _t("get_shop_info", "Info about a shop: about, city, shipping fee, public vouchers, policy files.",
            {"shop": {**STR, "description": "name or slug; empty = the current shop"}}, [], get_shop_info)
T_ADD = _t("add_to_cart", "Add a product to the signed-in customer's cart.",
           {"product_id": INT, "quantity": INT}, ["product_id"], add_to_cart)
T_CART = _t("view_cart", "Show the cart grouped by shop with vouchers, shipping and totals.", {}, [], view_cart)
T_CART_QTY = _t("update_cart_item", "Change the quantity of a cart item (0 removes it).",
                {"product_id": INT, "quantity": INT}, ["product_id", "quantity"], update_cart_item)
T_VOUCHER = _t("apply_voucher", "Apply a voucher code to the cart.", {"code": STR}, ["code"], apply_voucher)
T_ADDR = _t("list_my_addresses", "The customer's saved delivery addresses.", {}, [], list_my_addresses)
T_PLACE = _t("place_order",
             "Check out the whole cart with cash on delivery. Call with confirm=false first to get a "
             "preview, show it, and only call with confirm=true after the customer clearly says yes.",
             {"address_id": {**INT, "description": "empty = default address"},
              "confirm": BOOL, "note": {**STR, "description": "optional note for the shop"}},
             ["confirm"], place_order)
T_ASK_SUPPORT = _t("ask_support_agent",
                   "Ask the Support agent a policy question (returns, shipping times, warranty, sizes). "
                   "Write a complete question.", {"question": STR}, ["question"], ask_support_agent)
T_KB = _t("search_knowledge_base",
          "Search the shop's policy documents and the marketplace help centre. Use for every policy question.",
          {"query": STR, "shop": {**STR, "description": "shop name if the question is about a specific shop"}},
          ["query"], search_knowledge_base)
T_MY_ORDERS = _t("my_orders", "The signed-in customer's recent orders.",
                 {"status": {"type": "string", "enum": ["pending", "confirmed", "shipped", "delivered", "cancelled"]},
                  "limit": INT}, [], my_orders)
T_ORDER = _t("get_order_status", "Status and timeline of one order. Guests must also give their email.",
             {"order_number": STR, "email": STR}, ["order_number"], get_order_status)
T_CANCEL = _t("cancel_order",
              "Cancel the customer's order. confirm=false checks it first; confirm=true cancels.",
              {"order_number": STR, "reason": STR, "confirm": BOOL}, ["order_number", "confirm"], cancel_order)
T_TICKET = _t("create_support_ticket", "Open a ticket for the shop's human team.",
              {"subject": STR, "details": STR, "order_number": STR, "shop": STR, "name": STR, "email": STR},
              ["subject", "details"], create_support_ticket)

SHOPPING_TOOLS = [T_SEARCH, T_DETAILS, T_SHOP, T_ADD, T_CART, T_CART_QTY, T_VOUCHER, T_ADDR, T_PLACE,
                  T_ASK_SUPPORT]
SUPPORT_TOOLS = [T_KB, T_MY_ORDERS, T_ORDER, T_CANCEL, T_TICKET, T_SHOP]

OPS_TOOLS = [
    _t("get_sales_summary", "Orders, revenue, best sellers and status counts for the last N days.",
       {"days": INT}, [], get_sales_summary),
    _t("get_low_stock", "Published products with stock at or below a threshold.", {"threshold": INT}, [],
       get_low_stock),
    _t("find_my_products", "Find products in my shop (also drafts) to get their product_id.",
       {"query": STR}, [], find_my_products),
    _t("search_orders", "Find my shop's orders by status or by order number / customer name.",
       {"status": {"type": "string", "enum": ["pending", "confirmed", "shipped", "delivered", "cancelled"]},
        "query": STR, "limit": INT}, [], search_shop_orders),
    _t("update_order_status", "Move an order: pending->confirmed->shipped->delivered, or cancel before shipping.",
       {"order_number": STR, "status": {"type": "string", "enum": ["confirmed", "shipped", "delivered", "cancelled"]},
        "tracking_number": STR, "note": STR}, ["order_number", "status"], update_order_status),
    _t("list_tickets", "Support tickets of my shop.", {"status": {"type": "string", "enum": ["open", "resolved", "all"]}},
       [], list_tickets),
    _t("resolve_ticket", "Mark a ticket resolved with a note the customer will read.",
       {"ticket_id": INT, "resolution_note": STR}, ["ticket_id", "resolution_note"], resolve_ticket),
    _t("update_stock", "Set a product's stock.", {"product_id": INT, "new_stock": INT},
       ["product_id", "new_stock"], update_stock),
    _t("update_price", "Change a product's price; optional old_price shows a crossed-out sale price.",
       {"product_id": INT, "price": NUM, "old_price": NUM}, ["product_id", "price"], update_price),
    _t("create_voucher", "Create a percentage voucher code for my shop.",
       {"code": STR, "percent": NUM, "min_order": NUM, "max_uses": INT, "is_public": BOOL},
       ["code", "percent"], create_voucher),
    _t("deactivate_voucher", "Turn off a voucher code.", {"code": STR}, ["code"], deactivate_voucher),
    _t("create_product",
       "Add a product to my shop. Live products need at least one photo the owner attached in this chat "
       "(paths from [Photos attached: ...]). publish=false saves a draft without photos.",
       {"name": STR, "category": {"type": "string", "enum": CATEGORIES}, "price": NUM, "stock": INT,
        "old_price": {**NUM, "description": "optional crossed-out price, higher than price"},
        "variant": {**STR, "description": "e.g. size or colour"}, "brand": STR, "tags": STR, "description": STR,
        "photo_paths": {"type": "array", "items": STR}, "publish": BOOL},
       ["name", "category", "price", "stock"], create_product),
    _t("add_product_photos", "Add photos the owner attached in this chat to an existing product.",
       {"product_id": INT, "photo_paths": {"type": "array", "items": STR},
        "make_main": {**BOOL, "description": "put the new photos first"}},
       ["product_id", "photo_paths"], add_product_photos),
    _t("get_shop_profile", "Current shop profile: name, tagline, about, city, contacts, delivery fees, open or closed.",
       {}, [], get_shop_profile),
    _t("update_shop_profile",
       "Change the shop profile. Pass only the fields to change. Logo and banner must be photos attached in this chat.",
       {"name": STR, "tagline": STR, "description": STR, "city": STR, "contact_email": STR, "contact_phone": STR,
        "shipping_fee": NUM, "free_shipping_over": {**NUM, "description": "0 = never free"},
        "is_open": BOOL, "logo_photo": STR, "banner_photo": STR},
       [], update_shop_profile),
    _t("ask_copywriter",
       "Ask the Copywriter agent to draft a product description, for an existing product (product_id) "
       "or a new one (name, category, details).",
       {"product_id": INT, "name": STR, "category": STR, "details": STR, "instructions": STR}, [], ask_copywriter),
    _t("update_product_description", "Save a new description on a product.",
       {"product_id": INT, "description": STR}, ["product_id", "description"], update_product_description),
    _t("search_my_documents", "Search my shop's uploaded documents and the seller help centre.",
       {"query": STR}, ["query"], search_my_documents),
    _t("get_recent_reviews", "Recent customer reviews of my products.", {"max_rating": INT}, [],
       get_recent_reviews),
]
