"""Cart, vouchers, checkout and order rules.

The website API and the AI agent tools both call these functions, so an order placed by the
assistant follows exactly the same rules (stock, vouchers, shipping) as one placed by clicking.
Every function receives the user or shop from the server, never from the request body.
"""
from __future__ import annotations

import secrets
import string
from datetime import datetime, timezone

from sqlalchemy import update
from sqlalchemy.orm import Session

from ..models import (Address, CartItem, CartVoucher, DiscountCode, Order, OrderEvent, OrderItem,
                      Product, Profile, Shop)

MAX_QTY_PER_ITEM = 10
MAX_CART_LINES = 30

# Which status an order may move to next. Cancelling is allowed until it ships.
NEXT_STATUS = {
    "pending": {"confirmed", "cancelled"},
    "confirmed": {"shipped", "cancelled"},
    "shipped": {"delivered"},
    "delivered": set(),
    "cancelled": set(),
}
CUSTOMER_CAN_CANCEL = {"pending", "confirmed"}

STATUS_NOTES = {
    "pending": "Order placed. Waiting for the shop to confirm.",
    "confirmed": "The shop confirmed your order and is packing it.",
    "shipped": "Your order is on the way.",
    "delivered": "Delivered. Cash on delivery collected.",
    "cancelled": "Order cancelled.",
}


class CommerceError(Exception):
    """A rule was broken (out of stock, bad voucher ...). The message is shown to the user."""


def _r(x: float) -> float:
    return round(x + 1e-9, 2)


# ------------------------------------------------------------------------------- cart
def add_to_cart(db: Session, user: Profile, product_id: int, quantity: int = 1) -> CartItem:
    if quantity < 1 or quantity > MAX_QTY_PER_ITEM:
        raise CommerceError(f"Quantity must be between 1 and {MAX_QTY_PER_ITEM}")
    product = db.get(Product, product_id)
    if product is None or not product.is_active or not product.shop.is_open:
        raise CommerceError("This product is not available")
    if product.shop.owner_id == user.id:
        raise CommerceError("You cannot buy from your own shop")

    item = db.query(CartItem).filter_by(user_id=user.id, product_id=product_id).first()
    new_qty = (item.quantity if item else 0) + quantity
    if new_qty > MAX_QTY_PER_ITEM:
        raise CommerceError(f"You can buy at most {MAX_QTY_PER_ITEM} of one item")
    if new_qty > product.stock:
        raise CommerceError(f"Only {product.stock} left in stock")
    if item is None:
        if db.query(CartItem).filter_by(user_id=user.id).count() >= MAX_CART_LINES:
            raise CommerceError("Your cart is full")
        item = CartItem(user_id=user.id, product_id=product_id, quantity=new_qty)
        db.add(item)
    else:
        item.quantity = new_qty
    db.commit()
    return item


def set_cart_quantity(db: Session, user: Profile, product_id: int, quantity: int) -> None:
    item = db.query(CartItem).filter_by(user_id=user.id, product_id=product_id).first()
    if item is None:
        raise CommerceError("That item is not in your cart")
    if quantity <= 0:
        db.delete(item)
    else:
        if quantity > MAX_QTY_PER_ITEM:
            raise CommerceError(f"You can buy at most {MAX_QTY_PER_ITEM} of one item")
        if quantity > item.product.stock:
            raise CommerceError(f"Only {item.product.stock} left in stock")
        item.quantity = quantity
    db.commit()
    _drop_vouchers_for_empty_shops(db, user)


def _drop_vouchers_for_empty_shops(db: Session, user: Profile) -> None:
    shop_ids = {i.product.shop_id for i in db.query(CartItem).filter_by(user_id=user.id)}
    for v in db.query(CartVoucher).filter_by(user_id=user.id):
        if v.shop_id not in shop_ids:
            db.delete(v)
    db.commit()


def _check_code(code: DiscountCode | None, subtotal: float) -> str | None:
    """Return a reason why the code cannot be used, or None if it is fine."""
    if code is None or not code.is_active:
        return "This voucher is not valid"
    if code.max_uses and code.used_count >= code.max_uses:
        return "This voucher has been fully used"
    if subtotal < code.min_order:
        return f"This voucher needs a minimum order of {code.min_order:,.0f}"
    return None


def apply_voucher(db: Session, user: Profile, raw_code: str) -> list[dict]:
    """Apply a code to every shop in the cart that has it. Returns what was applied."""
    code_text = (raw_code or "").strip().upper()
    if not code_text:
        raise CommerceError("Enter a voucher code")
    cart = get_cart(db, user)
    applied, reasons = [], []
    for group in cart["shops"]:
        code = (db.query(DiscountCode)
                .filter(DiscountCode.shop_id == group["shop"]["id"], DiscountCode.code == code_text).first())
        if code is None:
            continue
        reason = _check_code(code, group["subtotal"])
        if reason:
            reasons.append(f"{group['shop']['name']}: {reason}")
            continue
        existing = db.query(CartVoucher).filter_by(user_id=user.id, shop_id=code.shop_id).first()
        if existing:
            existing.code = code_text
        else:
            db.add(CartVoucher(user_id=user.id, shop_id=code.shop_id, code=code_text))
        applied.append({"shop": group["shop"]["name"], "code": code_text, "percent": code.percent})
    db.commit()
    if not applied:
        raise CommerceError(reasons[0] if reasons else "This voucher does not belong to any shop in your cart")
    return applied


def remove_voucher(db: Session, user: Profile, shop_id: int) -> None:
    db.query(CartVoucher).filter_by(user_id=user.id, shop_id=shop_id).delete()
    db.commit()


def shipping_for(shop: Shop, amount_after_discount: float) -> float:
    if shop.free_shipping_over and amount_after_discount >= shop.free_shipping_over:
        return 0.0
    return _r(shop.shipping_fee or 0)


def get_cart(db: Session, user: Profile, shop_id: int | None = None) -> dict:
    """The cart grouped by shop, with voucher discount, shipping and totals worked out."""
    items = (db.query(CartItem).filter(CartItem.user_id == user.id).order_by(CartItem.id).all())
    vouchers = {v.shop_id: v.code for v in db.query(CartVoucher).filter_by(user_id=user.id)}
    groups: dict[int, dict] = {}
    for item in items:
        p = item.product
        if shop_id and p.shop_id != shop_id:
            continue
        g = groups.setdefault(p.shop_id, {"shop": {"id": p.shop.id, "name": p.shop.name,
                                                   "slug": p.shop.slug, "logo_url": p.shop.logo_url},
                                          "items": [], "subtotal": 0.0, "_shop": p.shop})
        available = p.is_active and p.shop.is_open and p.stock >= item.quantity
        g["items"].append({
            "product_id": p.id, "name": p.name, "variant": p.variant, "image": p.main_image,
            "unit_price": p.price, "quantity": item.quantity, "line_total": _r(p.price * item.quantity),
            "stock": p.stock, "available": available,
        })
        g["subtotal"] = _r(g["subtotal"] + p.price * item.quantity)

    out, grand = [], {"subtotal": 0.0, "discount": 0.0, "shipping": 0.0, "total": 0.0, "count": 0}
    for sid, g in groups.items():
        shop = g.pop("_shop")
        discount, voucher = 0.0, None
        if sid in vouchers:
            code = db.query(DiscountCode).filter_by(shop_id=sid, code=vouchers[sid]).first()
            if _check_code(code, g["subtotal"]) is None:
                discount = _r(g["subtotal"] * code.percent / 100)
                voucher = {"code": code.code, "percent": code.percent, "amount": discount}
            else:
                voucher = {"code": vouchers[sid], "invalid": True, "amount": 0}
        shipping = shipping_for(shop, g["subtotal"] - discount)
        g.update({"voucher": voucher, "discount": discount, "shipping": shipping,
                  "total": _r(g["subtotal"] - discount + shipping),
                  "free_shipping_over": shop.free_shipping_over})
        out.append(g)
        grand["subtotal"] += g["subtotal"]
        grand["discount"] += discount
        grand["shipping"] += shipping
        grand["total"] += g["total"]
        grand["count"] += sum(i["quantity"] for i in g["items"])
    return {"shops": out, **{k: _r(v) if isinstance(v, float) else v for k, v in grand.items()}}


# --------------------------------------------------------------------------- checkout
def _new_order_number(db: Session) -> str:
    alphabet = string.ascii_uppercase.replace("O", "").replace("I", "") + "23456789"
    for _ in range(10):
        number = f"SP{datetime.now(timezone.utc):%y%m}-" + "".join(secrets.choice(alphabet) for _ in range(6))
        if not db.query(Order.id).filter(Order.number == number).first():
            return number
    raise CommerceError("Could not create an order number, please try again")


def _reserve_stock(db: Session, product_id: int, qty: int) -> bool:
    """Take stock away only if enough is left. Safe when two people buy at the same moment,
    because the check and the change happen in one database statement."""
    result = db.execute(
        update(Product).where(Product.id == product_id, Product.stock >= qty)
        .values(stock=Product.stock - qty, sold_count=Product.sold_count + qty)
    )
    return result.rowcount == 1


def checkout(db: Session, user: Profile, address: Address, note: str = "", source: str = "web",
             shop_id: int | None = None) -> list[Order]:
    """Turn the cart into orders (one per shop), paid by cash on delivery."""
    if address.user_id != user.id:
        raise CommerceError("Address not found")
    cart = get_cart(db, user, shop_id=shop_id)
    if not cart["shops"]:
        raise CommerceError("Your cart is empty")
    for group in cart["shops"]:
        for item in group["items"]:
            if not item["available"]:
                raise CommerceError(f"'{item['name']}' does not have enough stock. Update your cart.")
        if group["voucher"] and group["voucher"].get("invalid"):
            raise CommerceError(f"Voucher {group['voucher']['code']} no longer works for "
                                f"{group['shop']['name']}. Remove it to continue.")

    checkout_id = secrets.token_hex(8)
    orders: list[Order] = []
    try:
        for group in cart["shops"]:
            for item in group["items"]:
                if not _reserve_stock(db, item["product_id"], item["quantity"]):
                    raise CommerceError(f"'{item['name']}' just sold out. Update your cart.")
            code_text = group["voucher"]["code"] if group["voucher"] else ""
            if code_text:
                code = db.query(DiscountCode).filter_by(shop_id=group["shop"]["id"], code=code_text).first()
                code.used_count += 1
            order = Order(
                number=_new_order_number(db), checkout_id=checkout_id, shop_id=group["shop"]["id"],
                customer_id=user.id, customer_name=address.full_name,
                customer_email=user.email, customer_phone=address.phone,
                shipping_address=address.one_line(), note=(note or "")[:500],
                status="pending", payment_method="cod", payment_status="unpaid",
                subtotal=group["subtotal"], discount_code=code_text,
                discount_amount=group["discount"], shipping_fee=group["shipping"],
                total=group["total"], source=source,
            )
            order.items = [OrderItem(product_id=i["product_id"],
                                     name=f"{i['name']} ({i['variant']})" if i["variant"] else i["name"],
                                     image_url=i["image"], quantity=i["quantity"], unit_price=i["unit_price"])
                           for i in group["items"]]
            order.events = [OrderEvent(status="pending", note=STATUS_NOTES["pending"])]
            db.add(order)
            orders.append(order)

            bought = [i["product_id"] for i in group["items"]]
            db.query(CartItem).filter(CartItem.user_id == user.id,
                                      CartItem.product_id.in_(bought)).delete(synchronize_session=False)
            db.query(CartVoucher).filter_by(user_id=user.id, shop_id=group["shop"]["id"]).delete()
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.expire_all()  # reload stock numbers changed by the direct UPDATE statements
    return orders


# ----------------------------------------------------------------------- order changes
def _restore_stock(db: Session, order: Order) -> None:
    for item in order.items:
        db.execute(update(Product).where(Product.id == item.product_id)
                   .values(stock=Product.stock + item.quantity,
                           sold_count=Product.sold_count - item.quantity))


def change_status(db: Session, order: Order, new_status: str, tracking: str = "", note: str = "") -> Order:
    """Move an order to its next status. Used by sellers (and the seller's AI agent)."""
    new_status = (new_status or "").lower().strip()
    if new_status not in NEXT_STATUS.get(order.status, set()):
        allowed = ", ".join(sorted(NEXT_STATUS.get(order.status, set()))) or "nothing (final status)"
        raise CommerceError(f"Order {order.number} is {order.status}. It can move to: {allowed}")
    if new_status == "cancelled":
        _restore_stock(db, order)
    if new_status == "delivered":
        order.payment_status = "paid"  # cash collected by the courier
    if tracking:
        order.tracking_number = tracking.strip()[:80]
    order.status = new_status
    text = STATUS_NOTES[new_status]
    if new_status == "shipped" and order.tracking_number:
        text += f" Tracking number: {order.tracking_number}."
    if note:
        text += f" Note from the shop: {note.strip()[:200]}"
    order.events.append(OrderEvent(status=new_status, note=text))
    db.commit()
    db.expire_all()
    return order


def cancel_by_customer(db: Session, user: Profile, order: Order, reason: str = "") -> Order:
    if order.customer_id != user.id:
        raise CommerceError("Order not found")
    if order.status not in CUSTOMER_CAN_CANCEL:
        raise CommerceError(f"Order {order.number} is already {order.status} and can no longer be cancelled. "
                            "You can open a support ticket instead.")
    _restore_stock(db, order)
    order.status = "cancelled"
    order.events.append(OrderEvent(status="cancelled",
                                   note="Cancelled by the customer." + (f" Reason: {reason[:200]}" if reason else "")))
    db.commit()
    db.expire_all()
    return order


def default_address(db: Session, user: Profile) -> Address | None:
    return (db.query(Address).filter(Address.user_id == user.id)
            .order_by(Address.is_default.desc(), Address.id.desc()).first())
