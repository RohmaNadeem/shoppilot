"""Turn database rows into plain dictionaries for the API and the agents."""
from ..models import Order, Product, Shop, Ticket


def product_card(p: Product) -> dict:
    """Short product info, used in lists and grids."""
    return {
        "id": p.id,
        "name": p.name,
        "variant": p.variant,
        "brand": p.brand,
        "category": p.category,
        "price": round(p.price, 2),
        "compare_at_price": round(p.compare_at_price or 0, 2),
        "discount_percent": discount_percent(p),
        "stock": p.stock,
        "in_stock": p.stock > 0,
        "image": p.main_image,
        "rating_avg": round(p.rating_avg or 0, 1),
        "rating_count": p.rating_count,
        "sold_count": p.sold_count,
        "shop": {"id": p.shop.id, "name": p.shop.name, "slug": p.shop.slug},
    }


def product_full(p: Product) -> dict:
    data = product_card(p)
    data.update({
        "description": p.description,
        "tags": p.tags,
        "sku": p.sku,
        "is_active": p.is_active,
        "images": [{"id": i.id, "url": i.url, "path": i.path} for i in p.images],
        "created_at": p.created_at.isoformat() if p.created_at else None,
    })
    return data


def discount_percent(p: Product) -> int:
    if p.compare_at_price and p.compare_at_price > p.price > 0:
        return round((1 - p.price / p.compare_at_price) * 100)
    return 0


def shop_public(s: Shop) -> dict:
    return {
        "id": s.id,
        "name": s.name,
        "slug": s.slug,
        "tagline": s.tagline,
        "description": s.description,
        "logo_url": s.logo_url,
        "banner_url": s.banner_url,
        "city": s.city,
        "contact_email": s.contact_email,
        "contact_phone": s.contact_phone,
        "shipping_fee": s.shipping_fee,
        "free_shipping_over": s.free_shipping_over,
        "is_open": s.is_open,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }


def order_view(o: Order, for_seller: bool = False) -> dict:
    data = {
        "number": o.number,
        "checkout_id": o.checkout_id,
        "status": o.status,
        "payment_method": o.payment_method,
        "payment_status": o.payment_status,
        "shop": {"id": o.shop.id, "name": o.shop.name, "slug": o.shop.slug, "logo_url": o.shop.logo_url},
        "items": [{"product_id": i.product_id, "name": i.name, "image_url": i.image_url,
                   "quantity": i.quantity, "unit_price": i.unit_price} for i in o.items],
        "subtotal": o.subtotal,
        "discount_code": o.discount_code,
        "discount_amount": o.discount_amount,
        "shipping_fee": o.shipping_fee,
        "total": o.total,
        "tracking_number": o.tracking_number,
        "shipping_address": o.shipping_address,
        "customer_name": o.customer_name,
        "customer_phone": o.customer_phone,
        "note": o.note,
        "source": o.source,
        "created_at": o.created_at.isoformat() if o.created_at else None,
        "events": [{"status": e.status, "note": e.note,
                    "created_at": e.created_at.isoformat() if e.created_at else None} for e in o.events],
    }
    if for_seller:
        data["customer_email"] = o.customer_email
    return data


def ticket_view(t: Ticket) -> dict:
    return {
        "id": t.id,
        "shop": {"id": t.shop.id, "name": t.shop.name, "slug": t.shop.slug},
        "customer_name": t.customer_name,
        "customer_email": t.customer_email,
        "order_number": t.order_number,
        "subject": t.subject,
        "details": t.details,
        "status": t.status,
        "resolution_note": t.resolution_note,
        "source": t.source,
        "created_at": t.created_at.isoformat() if t.created_at else None,
    }
