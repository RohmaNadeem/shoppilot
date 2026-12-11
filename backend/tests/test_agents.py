"""Agents: multi-step tool use, confirmation before ordering, delegation, and tenant safety.
A scripted fake LLM decides the tool calls, so the real tools and database are exercised."""
import io

from conftest import add_address, add_product, auth, call, open_shop, say

from test_rag import RETURNS


def _shop_with_hoodie(client):
    open_shop(client, "s-a", "Alpha Store")
    return add_product(client, "s-a", "Black Hoodie", 3000, stock=4, variant="M", tags="winter fleece")


def test_shopping_agent_finds_adds_and_orders(client, fake_llm):
    hoodie = _shop_with_hoodie(client)
    client.post("/api/seller/vouchers", json={"code": "WELCOME10", "percent": 10}, headers=auth("s-a"))
    add_address(client, "buyer")
    h = auth("buyer", name="Ayesha")

    llm = fake_llm([
        say("shopping"),  # router
        call("search_products", query="black hoodie"),
        call("add_to_cart", product_id=hoodie["id"], quantity=2),
        call("apply_voucher", code="welcome10"),
        call("place_order", confirm=False),
        say("2 x Black Hoodie, total PKR 5,600 to Gulshan. Shall I place it?"),
    ])
    r = client.post("/api/chat", json={"message": "2 black hoodies please, code WELCOME10"}, headers=h).json()
    tools = [t["tool"] for t in r["trace"]]
    assert tools == ["route", "search_products", "add_to_cart", "apply_voucher", "place_order"]
    assert r["agent"] == "shopping" and r["cart_changed"] is True and r["orders"] == []
    assert r["products"][0]["name"] == "Black Hoodie"  # shown as a card in the chat
    assert "search_products" in llm.calls[1]["tools"] and "ask_support_agent" in llm.calls[1]["tools"]

    fake_llm([say("shopping"), call("place_order", confirm=True), say("Done! Order placed.")])
    r2 = client.post("/api/chat", json={"message": "yes place it", "session_id": r["session_id"]}, headers=h).json()
    assert len(r2["orders"]) == 1
    order = client.get(f"/api/me/orders/{r2['orders'][0]}", headers=h).json()
    assert order["source"] == "ai_agent" and order["discount_code"] == "WELCOME10"
    assert order["total"] == 5400  # 6000 - 10%, free shipping above 5000
    assert client.get(f"/api/products/{hoodie['id']}").json()["stock"] == 2


def test_guest_cannot_use_cart(client, fake_llm):
    hoodie = _shop_with_hoodie(client)
    fake_llm([say("shopping"), call("add_to_cart", product_id=hoodie["id"]), say("Please sign in first.")])
    r = client.post("/api/chat", json={"message": "add the hoodie"}).json()
    assert "not signed in" in r["trace"][1]["result"]
    assert r["cart_changed"] is False


def test_shopping_delegates_policy_question_to_support(client, fake_llm):
    _shop_with_hoodie(client)
    client.post("/api/seller/documents", headers=auth("s-a"),
                files={"file": ("Returns.md", io.BytesIO(RETURNS.encode()), "text/markdown")})
    llm = fake_llm([
        say("shopping"),
        call("ask_support_agent", question="What is the return period at Alpha Store?"),
        call("search_knowledge_base", query="return period days"),  # support agent's turn
        say("You have 30 days [Alpha Store / Returns.md]."),  # support agent's answer
        say("Good news: returns are accepted within 30 days."),  # shopping agent's final answer
    ])
    r = client.post("/api/chat", json={"message": "can I return it later?", "shop_slug": "alpha-store"}).json()
    agents = [(t["agent"], t["tool"]) for t in r["trace"]]
    assert ("shopping", "delegate") in agents and ("support", "search_knowledge_base") in agents
    kb = next(t for t in r["trace"] if t["tool"] == "search_knowledge_base")
    assert "Alpha Store / Returns.md" in kb["summary"]
    # the support agent only had support tools
    support_call = llm.calls[2]
    assert "search_knowledge_base" in support_call["tools"] and "place_order" not in support_call["tools"]


def test_support_agent_says_it_does_not_know(client, fake_llm):
    _shop_with_hoodie(client)
    fake_llm([say("support"), call("search_knowledge_base", query="kayak paddle rental"), say("I don't know.")])
    r = client.post("/api/chat", json={"message": "do you rent kayak paddles?", "shop_slug": "alpha-store"}).json()
    assert r["trace"][1]["summary"] == "nothing relevant in the knowledge base"


def test_order_lookup_is_private(client, fake_llm):
    hoodie = _shop_with_hoodie(client)
    addr = add_address(client, "buyer")
    client.post("/api/me/cart/items", json={"product_id": hoodie["id"]}, headers=auth("buyer"))
    number = client.post("/api/me/checkout", json={"address_id": addr["id"]},
                         headers=auth("buyer")).json()["orders"][0]["number"]
    fake_llm([say("support"), call("get_order_status", order_number=number), say("not found")])
    r = client.post("/api/chat", json={"message": f"where is {number}"}, headers=auth("stranger")).json()
    assert "No order found" in r["trace"][1]["result"]
    fake_llm([say("support"), call("get_order_status", order_number=number), say("pending")])
    r = client.post("/api/chat", json={"message": f"where is {number}"}, headers=auth("buyer")).json()
    assert "pending" in r["trace"][1]["summary"]


def test_ops_agent_works_only_on_own_shop(client, fake_llm):
    hoodie = _shop_with_hoodie(client)
    open_shop(client, "s-b", "Beta Store")
    addr = add_address(client, "buyer")
    client.post("/api/me/cart/items", json={"product_id": hoodie["id"]}, headers=auth("buyer"))
    number = client.post("/api/me/checkout", json={"address_id": addr["id"]},
                         headers=auth("buyer")).json()["orders"][0]["number"]

    fake_llm([call("update_order_status", order_number=number, status="confirmed"), say("Confirmed.")])
    r = client.post("/api/seller/chat", json={"message": f"confirm {number}"}, headers=auth("s-b")).json()
    assert "No order" in r["trace"][0]["result"]

    fake_llm([call("get_sales_summary", days=7), call("update_order_status", order_number=number,
                                                       status="confirmed"), say("Confirmed.")])
    r = client.post("/api/seller/chat", json={"message": f"summary then confirm {number}"},
                    headers=auth("s-a")).json()
    assert r["trace"][1]["summary"] == f"order {number} is now confirmed"


def test_ops_agent_uses_copywriter(client, fake_llm):
    hoodie = _shop_with_hoodie(client)
    fake_llm([
        call("ask_copywriter", product_id=hoodie["id"], instructions="warm tone"),
        say("A soft fleece hoodie for winter.\n- Warm fleece\n- Size M"),  # copywriter agent
        call("update_product_description", product_id=hoodie["id"],
             description="A soft fleece hoodie for winter.\n- Warm fleece\n- Size M"),
        say("Saved the new description."),
    ])
    r = client.post("/api/seller/chat", json={"message": "write and save a description for the hoodie"},
                    headers=auth("s-a")).json()
    # "delegate" is logged while ask_copywriter runs, so it appears first
    assert [t["tool"] for t in r["trace"]] == ["delegate", "ask_copywriter", "update_product_description"]
    assert "fleece" in client.get(f"/api/products/{hoodie['id']}").json()["description"]


def test_seller_chat_needs_a_shop(client, fake_llm):
    fake_llm([say("hi")])
    assert client.post("/api/seller/chat", json={"message": "hi"}, headers=auth("nobody")).status_code == 404
