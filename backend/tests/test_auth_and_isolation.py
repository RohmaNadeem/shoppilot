"""Login checks and data isolation between users and shops."""
from conftest import PNG, add_address, add_product, auth, make_token, open_shop


def test_requires_login(client):
    assert client.get("/api/me/cart").status_code == 401
    assert client.get("/api/seller/products").status_code == 401
    bad = {"Authorization": "Bearer not-a-token"}
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/me", headers=bad).status_code == 401
    expired = {"Authorization": f"Bearer {make_token('u1', 'u1@test.pk', expired=True)}"}
    r = client.get("/api/me", headers=expired)
    assert r.status_code == 401 and "expired" in r.json()["detail"]


def test_token_with_wrong_secret_is_rejected(client):
    import jwt
    forged = jwt.encode({"sub": "hacker", "aud": "authenticated", "exp": 9999999999}, "wrong", algorithm="HS256")
    assert client.get("/api/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401


def test_profile_created_on_first_call(client):
    r = client.get("/api/me", headers=auth("u-new", "Sara@Test.pk", "Sara Ali"))
    assert r.status_code == 200
    assert r.json()["email"] == "sara@test.pk" and r.json()["full_name"] == "Sara Ali"
    assert r.json()["shop"] is None


def test_seller_cannot_touch_other_shops(client):
    open_shop(client, "seller-a", "Alpha Store")
    open_shop(client, "seller-b", "Beta Store")
    pa = add_product(client, "seller-a", "Alpha Hoodie", 3000)

    assert client.get(f"/api/seller/products/{pa['id']}", headers=auth("seller-b")).status_code == 404
    body = {"name": "Hacked", "category": "Fashion", "price": 1, "stock": 1, "images": pa["images"]}
    assert client.put(f"/api/seller/products/{pa['id']}", json=body, headers=auth("seller-b")).status_code == 404
    assert client.delete(f"/api/seller/products/{pa['id']}", headers=auth("seller-b")).status_code == 404
    assert [p["name"] for p in client.get("/api/seller/products", headers=auth("seller-b")).json()] == []

    # B cannot attach A's uploaded photo to B's own product
    steal = {"name": "Copy", "category": "Fashion", "price": 10, "stock": 1, "images": pa["images"]}
    r = client.post("/api/seller/products", json=steal, headers=auth("seller-b"))
    assert r.status_code == 400 and "does not belong" in r.json()["detail"]


def test_orders_visible_only_to_buyer_and_their_shop(client):
    open_shop(client, "seller-a", "Alpha Store")
    open_shop(client, "seller-b", "Beta Store")
    p = add_product(client, "seller-a", "Alpha Mug", 800)
    addr = add_address(client, "buyer-1")
    client.post("/api/me/cart/items", json={"product_id": p["id"], "quantity": 1}, headers=auth("buyer-1"))
    order = client.post("/api/me/checkout", json={"address_id": addr["id"]}, headers=auth("buyer-1")).json()["orders"][0]
    number = order["number"]

    assert client.get(f"/api/me/orders/{number}", headers=auth("buyer-1")).status_code == 200
    assert client.get(f"/api/me/orders/{number}", headers=auth("buyer-2")).status_code == 404
    assert client.get(f"/api/seller/orders/{number}", headers=auth("seller-a")).status_code == 200
    assert client.get(f"/api/seller/orders/{number}", headers=auth("seller-b")).status_code == 404
    assert client.get("/api/seller/orders", headers=auth("seller-b")).json() == []
    # another customer cannot use buyer-1's address
    r = client.post("/api/me/checkout", json={"address_id": addr["id"]}, headers=auth("buyer-2"))
    assert r.status_code == 404


def test_uploads_only_accept_images(client):
    open_shop(client, "seller-a", "Alpha Store")
    bad = client.post("/api/seller/uploads", files={"file": ("x.png", b"<?php evil ?>", "image/png")},
                      headers=auth("seller-a"))
    assert bad.status_code == 400
    good = client.post("/api/seller/uploads", files={"file": ("x.png", PNG, "image/png")}, headers=auth("seller-a"))
    assert good.status_code == 200 and good.json()["path"].startswith("shops/")
    assert client.get(good.json()["url"]).status_code == 200


def test_publishing_needs_a_photo(client):
    open_shop(client, "seller-a", "Alpha Store")
    r = client.post("/api/seller/products", headers=auth("seller-a"),
                    json={"name": "No Photo", "category": "Fashion", "price": 100, "stock": 1, "images": []})
    assert r.status_code == 400
    draft = client.post("/api/seller/products", headers=auth("seller-a"),
                        json={"name": "Draft", "category": "Fashion", "price": 100, "stock": 1,
                              "images": [], "is_active": False})
    assert draft.status_code == 200
    # drafts are hidden from shoppers
    assert client.get(f"/api/products/{draft.json()['id']}").status_code == 404


def test_shop_slug_rules(client):
    open_shop(client, "seller-a", "Alpha Store")
    r = client.post("/api/seller/shop", json={"name": "Alpha Store"}, headers=auth("seller-c"))
    assert r.status_code == 400 and "taken" in r.json()["detail"]
    r = client.post("/api/seller/shop", json={"name": "Second"}, headers=auth("seller-a"))
    assert r.status_code == 400  # one shop per user
