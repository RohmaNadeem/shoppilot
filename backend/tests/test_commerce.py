"""Cart, vouchers, multi-shop checkout, stock, cancelling, order status and reviews."""
from conftest import add_address, add_product, auth, open_shop


def _setup(client):
    open_shop(client, "s-a", "Alpha Store", shipping_fee=200, free_shipping_over=5000)
    open_shop(client, "s-b", "Beta Store", shipping_fee=150, free_shipping_over=0)
    hoodie = add_product(client, "s-a", "Black Hoodie", 3000, stock=5)
    mug = add_product(client, "s-b", "Clay Mug", 500, stock=2, category="Home & Living")
    client.post("/api/seller/vouchers", json={"code": "alpha10", "percent": 10, "min_order": 1000},
                headers=auth("s-a"))
    addr = add_address(client, "buyer")
    return hoodie, mug, addr


def test_multi_shop_checkout(client):
    hoodie, mug, addr = _setup(client)
    h = auth("buyer")
    assert client.post("/api/me/cart/items", json={"product_id": hoodie["id"], "quantity": 2}, headers=h).status_code == 200
    assert client.post("/api/me/cart/items", json={"product_id": mug["id"], "quantity": 1}, headers=h).status_code == 200

    applied = client.post("/api/me/cart/vouchers", json={"code": "ALPHA10"}, headers=h)
    assert applied.status_code == 200 and applied.json()["applied"][0]["shop"] == "Alpha Store"
    cart = applied.json()["cart"]
    alpha = next(g for g in cart["shops"] if g["shop"]["name"] == "Alpha Store")
    beta = next(g for g in cart["shops"] if g["shop"]["name"] == "Beta Store")
    assert alpha["subtotal"] == 6000 and alpha["discount"] == 600
    assert alpha["shipping"] == 0  # 5400 is above the 5000 free-shipping line
    assert beta["shipping"] == 150 and beta["total"] == 650
    assert cart["total"] == 5400 + 650

    orders = client.post("/api/me/checkout", json={"address_id": addr["id"]}, headers=h).json()["orders"]
    assert len(orders) == 2  # one order per shop
    assert {o["shop"]["name"] for o in orders} == {"Alpha Store", "Beta Store"}
    assert all(o["payment_method"] == "cod" and o["status"] == "pending" for o in orders)
    assert orders[0]["checkout_id"] == orders[1]["checkout_id"]

    assert client.get(f"/api/products/{hoodie['id']}").json()["stock"] == 3
    assert client.get("/api/me/cart", headers=h).json()["shops"] == []
    vouchers = client.get("/api/seller/vouchers", headers=auth("s-a")).json()
    assert vouchers[0]["used_count"] == 1


def test_stock_and_quantity_rules(client):
    hoodie, mug, addr = _setup(client)
    h = auth("buyer")
    r = client.post("/api/me/cart/items", json={"product_id": mug["id"], "quantity": 3}, headers=h)
    assert r.status_code == 400 and "Only 2 left" in r.json()["detail"]
    r = client.post("/api/me/cart/items", json={"product_id": hoodie["id"], "quantity": 1}, headers=auth("s-a"))
    assert r.status_code == 400 and "own shop" in r.json()["detail"]

    # someone else buys the stock first -> checkout must fail cleanly
    client.post("/api/me/cart/items", json={"product_id": mug["id"], "quantity": 2}, headers=h)
    other = add_address(client, "other")
    client.post("/api/me/cart/items", json={"product_id": mug["id"], "quantity": 2}, headers=auth("other"))
    assert client.post("/api/me/checkout", json={"address_id": other["id"]}, headers=auth("other")).status_code == 200
    r = client.post("/api/me/checkout", json={"address_id": addr["id"]}, headers=h)
    assert r.status_code == 400 and "stock" in r.json()["detail"]


def test_voucher_rules(client):
    hoodie, mug, addr = _setup(client)
    h = auth("buyer")
    client.post("/api/me/cart/items", json={"product_id": mug["id"], "quantity": 1}, headers=h)
    r = client.post("/api/me/cart/vouchers", json={"code": "ALPHA10"}, headers=h)
    assert r.status_code == 400  # the voucher belongs to a shop that is not in the cart
    client.post("/api/seller/vouchers", json={"code": "BIG", "percent": 20, "min_order": 5000}, headers=auth("s-b"))
    r = client.post("/api/me/cart/vouchers", json={"code": "big"}, headers=h)
    assert r.status_code == 400 and "minimum" in r.json()["detail"]


def test_cancel_restores_stock_and_status_flow(client):
    hoodie, mug, addr = _setup(client)
    h = auth("buyer")
    client.post("/api/me/cart/items", json={"product_id": hoodie["id"], "quantity": 2}, headers=h)
    number = client.post("/api/me/checkout", json={"address_id": addr["id"]}, headers=h).json()["orders"][0]["number"]
    assert client.get(f"/api/products/{hoodie['id']}").json()["stock"] == 3

    r = client.post(f"/api/me/orders/{number}/cancel", json={"reason": "changed my mind"}, headers=h)
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert client.get(f"/api/products/{hoodie['id']}").json()["stock"] == 5

    client.post("/api/me/cart/items", json={"product_id": hoodie["id"], "quantity": 1}, headers=h)
    number = client.post("/api/me/checkout", json={"address_id": addr["id"]}, headers=h).json()["orders"][0]["number"]
    s = auth("s-a")
    bad = client.patch(f"/api/seller/orders/{number}", json={"status": "delivered"}, headers=s)
    assert bad.status_code == 400  # cannot skip steps
    for status in ("confirmed", "shipped"):
        r = client.patch(f"/api/seller/orders/{number}", json={"status": status, "tracking_number": "TCS123"}, headers=s)
        assert r.status_code == 200, r.text
    assert client.post(f"/api/me/orders/{number}/cancel", json={}, headers=h).status_code == 400
    done = client.patch(f"/api/seller/orders/{number}", json={"status": "delivered"}, headers=s).json()
    assert done["payment_status"] == "paid" and done["tracking_number"] == "TCS123"
    assert [e["status"] for e in done["events"]] == ["pending", "confirmed", "shipped", "delivered"]


def test_reviews_need_a_delivered_order(client):
    hoodie, mug, addr = _setup(client)
    h = auth("buyer", name="Ayesha")
    review = {"product_id": hoodie["id"], "rating": 4, "comment": "Warm and soft"}
    assert client.post("/api/me/reviews", json=review, headers=h).status_code == 400

    client.post("/api/me/cart/items", json={"product_id": hoodie["id"], "quantity": 1}, headers=h)
    number = client.post("/api/me/checkout", json={"address_id": addr["id"]}, headers=h).json()["orders"][0]["number"]
    for status in ("confirmed", "shipped", "delivered"):
        client.patch(f"/api/seller/orders/{number}", json={"status": status}, headers=auth("s-a"))
    r = client.post("/api/me/reviews", json=review, headers=h)
    assert r.status_code == 200 and r.json()["rating_avg"] == 4
    detail = client.get(f"/api/products/{hoodie['id']}").json()
    assert detail["rating_count"] == 1 and detail["reviews"][0]["comment"] == "Warm and soft"


def test_search_and_home(client):
    hoodie, mug, addr = _setup(client)
    found = client.get("/api/products", params={"q": "hoodies"}).json()
    assert [p["name"] for p in found["items"]] == ["Black Hoodie"]
    assert client.get("/api/products", params={"max_price": 1000}).json()["total"] == 1
    assert client.get("/api/products", params={"shop": "beta-store"}).json()["items"][0]["name"] == "Clay Mug"
    home = client.get("/api/home").json()
    assert home["stats"]["products"] == 2 and len(home["new_arrivals"]) == 2
    shop = client.get("/api/shops/alpha-store").json()
    assert shop["vouchers"][0]["code"] == "ALPHA10" and shop["product_count"] == 1


def test_ticket_from_order(client):
    hoodie, mug, addr = _setup(client)
    h = auth("buyer")
    client.post("/api/me/cart/items", json={"product_id": mug["id"], "quantity": 1}, headers=h)
    number = client.post("/api/me/checkout", json={"address_id": addr["id"]}, headers=h).json()["orders"][0]["number"]
    t = client.post("/api/me/tickets", json={"order_number": number, "subject": "Cracked mug"}, headers=h)
    assert t.status_code == 200
    tickets = client.get("/api/seller/tickets", headers=auth("s-b")).json()
    assert tickets[0]["subject"] == "Cracked mug"
    assert client.get("/api/seller/tickets", headers=auth("s-a")).json() == []
    tid = tickets[0]["id"]
    client.patch(f"/api/seller/tickets/{tid}", json={"resolution_note": "Refund sent"}, headers=auth("s-b"))
    assert client.get("/api/me/tickets", headers=h).json()[0]["resolution_note"] == "Refund sent"
