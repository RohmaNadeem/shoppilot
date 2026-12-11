"""Customer API: profile, addresses, cart, checkout, orders, wishlist, reviews, tickets.

Every route needs a signed-in user, and every query is filtered by that user's id.
"""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import (Address, Order, OrderItem, Product, Profile, Review, Shop, Ticket,
                      WishlistItem)
from ..services import commerce
from ..services.commerce import CommerceError
from ..services.views import order_view, product_card, ticket_view

router = APIRouter(prefix="/api/me", tags=["customer"])


def _fail(exc: CommerceError):
    raise HTTPException(400, str(exc))


# ------------------------------------------------------------------------------ profile
class ProfileIn(BaseModel):
    full_name: str = Field("", max_length=120)
    phone: str = Field("", max_length=30)


@router.get("")
def me(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    shop = db.query(Shop).filter(Shop.owner_id == user.id).first()
    return {"id": user.id, "email": user.email, "full_name": user.full_name, "phone": user.phone,
            "shop": {"id": shop.id, "name": shop.name, "slug": shop.slug} if shop else None}


@router.patch("")
def update_me(body: ProfileIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    user.full_name = body.full_name.strip()
    user.phone = body.phone.strip()
    db.commit()
    return {"ok": True}


# ---------------------------------------------------------------------------- addresses
class AddressIn(BaseModel):
    label: str = Field("Home", max_length=40)
    full_name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=7, max_length=30)
    line1: str = Field(..., min_length=5, max_length=250)
    city: str = Field(..., min_length=2, max_length=80)
    province: str = Field("", max_length=80)
    postal_code: str = Field("", max_length=20)
    is_default: bool = False


def _address_view(a: Address) -> dict:
    return {"id": a.id, "label": a.label, "full_name": a.full_name, "phone": a.phone, "line1": a.line1,
            "city": a.city, "province": a.province, "postal_code": a.postal_code,
            "is_default": a.is_default, "one_line": a.one_line()}


def _my_address(db: Session, user: Profile, address_id: int) -> Address:
    a = db.query(Address).filter(Address.id == address_id, Address.user_id == user.id).first()
    if a is None:
        raise HTTPException(404, "Address not found")
    return a


@router.get("/addresses")
def list_addresses(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (db.query(Address).filter(Address.user_id == user.id)
            .order_by(Address.is_default.desc(), Address.id.desc()).all())
    return [_address_view(a) for a in rows]


@router.post("/addresses")
def add_address(body: AddressIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    first = db.query(Address).filter(Address.user_id == user.id).count() == 0
    if body.is_default or first:
        db.query(Address).filter(Address.user_id == user.id).update({"is_default": False})
    a = Address(user_id=user.id, **body.model_dump(exclude={"is_default"}), is_default=body.is_default or first)
    db.add(a)
    db.commit()
    return _address_view(a)


@router.put("/addresses/{address_id}")
def edit_address(address_id: int, body: AddressIn, user: Profile = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    a = _my_address(db, user, address_id)
    if body.is_default:
        db.query(Address).filter(Address.user_id == user.id).update({"is_default": False})
    for key, value in body.model_dump().items():
        setattr(a, key, value)
    db.commit()
    return _address_view(a)


@router.delete("/addresses/{address_id}")
def delete_address(address_id: int, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    db.delete(_my_address(db, user, address_id))
    db.commit()
    return {"ok": True}


# --------------------------------------------------------------------------------- cart
class CartAdd(BaseModel):
    product_id: int
    quantity: int = Field(1, ge=1, le=commerce.MAX_QTY_PER_ITEM)


class CartQty(BaseModel):
    quantity: int = Field(..., ge=0, le=commerce.MAX_QTY_PER_ITEM)


class VoucherIn(BaseModel):
    code: str = Field(..., min_length=1, max_length=40)


@router.get("/cart")
def get_cart(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.get_cart(db, user)


@router.post("/cart/items")
def add_item(body: CartAdd, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        commerce.add_to_cart(db, user, body.product_id, body.quantity)
    except CommerceError as exc:
        _fail(exc)
    return commerce.get_cart(db, user)


@router.patch("/cart/items/{product_id}")
def set_qty(product_id: int, body: CartQty, user: Profile = Depends(get_current_user),
            db: Session = Depends(get_db)):
    try:
        commerce.set_cart_quantity(db, user, product_id, body.quantity)
    except CommerceError as exc:
        _fail(exc)
    return commerce.get_cart(db, user)


@router.delete("/cart/items/{product_id}")
def remove_item(product_id: int, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        commerce.set_cart_quantity(db, user, product_id, 0)
    except CommerceError as exc:
        _fail(exc)
    return commerce.get_cart(db, user)


@router.post("/cart/vouchers")
def apply_voucher(body: VoucherIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        applied = commerce.apply_voucher(db, user, body.code)
    except CommerceError as exc:
        _fail(exc)
    return {"applied": applied, "cart": commerce.get_cart(db, user)}


@router.delete("/cart/vouchers/{shop_id}")
def remove_voucher(shop_id: int, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    commerce.remove_voucher(db, user, shop_id)
    return commerce.get_cart(db, user)


# ----------------------------------------------------------------------------- checkout
class CheckoutIn(BaseModel):
    address_id: int
    note: str = Field("", max_length=500)


@router.post("/checkout")
def checkout(body: CheckoutIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    address = _my_address(db, user, body.address_id)
    try:
        orders = commerce.checkout(db, user, address, note=body.note, source="web")
    except CommerceError as exc:
        _fail(exc)
    return {"orders": [order_view(o) for o in orders]}


# ------------------------------------------------------------------------------- orders
def _my_order(db: Session, user: Profile, number: str) -> Order:
    o = db.query(Order).filter(Order.number == number.upper(), Order.customer_id == user.id).first()
    if o is None:
        raise HTTPException(404, "Order not found")
    return o


@router.get("/orders")
def my_orders(status: str = "", user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.query(Order).filter(Order.customer_id == user.id)
    if status:
        q = q.filter(Order.status == status)
    return [order_view(o) for o in q.order_by(Order.created_at.desc()).limit(100).all()]


@router.get("/orders/{number}")
def my_order(number: str, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    o = _my_order(db, user, number)
    reviewed = {r.product_id for r in db.query(Review).filter(Review.user_id == user.id)}
    data = order_view(o)
    for item in data["items"]:
        item["reviewed"] = item["product_id"] in reviewed
    return data


class CancelIn(BaseModel):
    reason: str = Field("", max_length=200)


@router.post("/orders/{number}/cancel")
def cancel(number: str, body: CancelIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        o = commerce.cancel_by_customer(db, user, _my_order(db, user, number), body.reason)
    except CommerceError as exc:
        _fail(exc)
    return order_view(o)


# ----------------------------------------------------------------------------- wishlist
@router.get("/wishlist")
def wishlist(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(WishlistItem).filter(WishlistItem.user_id == user.id).order_by(WishlistItem.id.desc())
    return [product_card(w.product) for w in rows if w.product.is_active]


@router.post("/wishlist/{product_id}")
def toggle_wishlist(product_id: int, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    existing = db.query(WishlistItem).filter_by(user_id=user.id, product_id=product_id).first()
    if existing:
        db.delete(existing)
        db.commit()
        return {"saved": False}
    if db.get(Product, product_id) is None:
        raise HTTPException(404, "Product not found")
    db.add(WishlistItem(user_id=user.id, product_id=product_id))
    db.commit()
    return {"saved": True}


@router.get("/wishlist/ids")
def wishlist_ids(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    return [pid for (pid,) in db.query(WishlistItem.product_id).filter(WishlistItem.user_id == user.id)]


# ------------------------------------------------------------------------------ reviews
class ReviewIn(BaseModel):
    product_id: int
    rating: int = Field(..., ge=1, le=5)
    comment: str = Field("", max_length=1000)


def _has_received(db: Session, user: Profile, product_id: int) -> bool:
    return db.query(OrderItem.id).join(Order, Order.id == OrderItem.order_id).filter(
        Order.customer_id == user.id, Order.status == "delivered",
        OrderItem.product_id == product_id).first() is not None


@router.get("/reviews/{product_id}")
def my_review(product_id: int, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    """Can this customer review the product, and what did they write before (if anything)?"""
    review = db.query(Review).filter_by(user_id=user.id, product_id=product_id).first()
    return {"can_review": _has_received(db, user, product_id),
            "review": {"rating": review.rating, "comment": review.comment} if review else None}


@router.post("/reviews")
def write_review(body: ReviewIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    """Only customers who received the product can review it (a real purchase check)."""
    if not _has_received(db, user, body.product_id):
        raise HTTPException(400, "You can review a product after it has been delivered to you")
    product = db.get(Product, body.product_id)
    review = db.query(Review).filter_by(user_id=user.id, product_id=body.product_id).first()
    if review is None:
        review = Review(user_id=user.id, product_id=product.id, shop_id=product.shop_id)
        db.add(review)
    review.rating = body.rating
    review.comment = body.comment.strip()
    review.author_name = (user.full_name or user.email.split("@")[0])[:120]
    db.flush()
    avg, count = db.query(func.avg(Review.rating), func.count(Review.id)).filter(
        Review.product_id == product.id).first()
    product.rating_avg = round(float(avg or 0), 2)
    product.rating_count = count
    db.commit()
    return {"ok": True, "rating_avg": product.rating_avg, "rating_count": count}


# ------------------------------------------------------------------------------ tickets
class TicketIn(BaseModel):
    order_number: str = Field(..., min_length=3, max_length=30)
    subject: str = Field(..., min_length=3, max_length=200)
    details: str = Field("", max_length=3000)


@router.get("/tickets")
def my_tickets(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Ticket).filter(Ticket.customer_id == user.id).order_by(Ticket.created_at.desc()).all()
    return [ticket_view(t) for t in rows]


@router.post("/tickets")
def open_ticket(body: TicketIn, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    order = _my_order(db, user, body.order_number)
    t = Ticket(shop_id=order.shop_id, customer_id=user.id, customer_name=order.customer_name,
               customer_email=user.email, order_number=order.number, subject=body.subject.strip(),
               details=body.details.strip(), source="web")
    db.add(t)
    db.commit()
    return ticket_view(t)
