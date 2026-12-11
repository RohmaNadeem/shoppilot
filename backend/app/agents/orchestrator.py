"""Multi-agent setup.

Customer side (marketplace and shop pages):

    Router agent --> Shopping agent --(ask_support_agent)--> Support agent
                 --> Support agent                           (RAG over policies)

Seller side (Seller Center):

    Operations agent --(ask_copywriter)--> Copywriter agent

- The Router is one cheap LLM call with no tools. It only decides who answers.
- Each specialist has a short prompt and only the tools it needs.
- Shopping can hand policy questions to Support in the middle of a purchase, and Operations can
  hand product writing to the Copywriter. That is agents talking to agents, not just routing.
"""
from __future__ import annotations

import re

from sqlalchemy.orm import Session

from ..config import settings
from ..models import Profile, Shop
from .base import ToolContext, run_agent
from .tools import OPS_TOOLS, SHOPPING_TOOLS, SUPPORT_TOOLS

HISTORY_LIMIT = 14

ROUTER_PROMPT = """You route messages for an online marketplace's AI team. Read the conversation and pick who
answers the customer's LAST message:

- shopping: finding or comparing products, prices, stock, recommendations, cart, vouchers, placing an order,
  or anything in the middle of a purchase.
- support: an existing order (status, tracking, cancelling), returns, refunds, delivery times, warranty,
  payment rules, shop or marketplace policies, complaints, talking to a human.

Reply with exactly one word: shopping or support."""

SHOPPING_PROMPT = """You are the Shopping agent of ShopPilot, a multi-shop online marketplace in Pakistan.
{where} Prices are in {currency}. Payment is cash on delivery only. {who}

HOW TO WORK
1. Use tools for every fact about products, prices, stock, shops and vouchers. Never invent any of them.
2. When the customer describes a need, call search_products (try a simpler query or all_shops=true if nothing
   is found). Recommend at most 3 items with name, shop and price, and say why each fits.
3. Buying: add_to_cart -> (apply_voucher if they gave a code) -> list_my_addresses -> place_order with
   confirm=false to get a preview. Show the items, total and delivery address, and ask "Shall I place it?".
   Only call place_order with confirm=true after a clear yes. Give the order number(s) afterwards.
4. Questions about returns, delivery times, warranty, sizing or any policy: call ask_support_agent and use
   its answer. Do not answer policy questions from your own knowledge.
5. If a tool says the customer must sign in, tell them politely to sign in at the top right.
6. If something is out of stock, suggest the closest in-stock alternative.
7. Keep replies short and friendly. Product cards are shown under your message automatically, so do not
   paste long product lists or image links. Never use tables: use short sentences or a simple bullet list.
8. Only offer what your tools can really do. You can NOT notify customers later, watch for restocks, contact
   a shop for them, or check other websites. Never promise those.
9. If nothing matches, say so in one sentence. Then call search_products with all_shops=true and an empty
   query (or the closest category) and suggest what the marketplace DOES have. Never suggest products,
   categories or shops that your tools did not return."""

SUPPORT_PROMPT = """You are the Support agent of ShopPilot, a multi-shop marketplace in Pakistan. {where} {who}

HOW TO WORK
1. For ANY policy question (returns, refunds, delivery, warranty, payment, sizing, how the marketplace works)
   call search_knowledge_base first and answer ONLY from the passages it returns. Quote the exact numbers
   (days, fees, conditions) and name the source in brackets, e.g. [Urban Threads / Returns.pdf].
2. If the knowledge base has nothing relevant, say you don't have that information. Never guess and never
   use general knowledge. Offer to open a support ticket with the shop and do it if they agree.
3. Orders: signed-in customers can use my_orders and get_order_status. Guests must give the order number
   AND the email used for the order.
4. Cancelling: call cancel_order with confirm=false, explain what will happen, and only call it with
   confirm=true after the customer clearly confirms. Shipped orders cannot be cancelled: offer a ticket.
5. Be warm, brief and specific. Never use tables. Only offer actions your tools can do (you cannot
   notify customers later or contact anyone outside a support ticket)."""

OPS_PROMPT = """You are the Operations agent for the shop "{shop}" on the ShopPilot marketplace. You are talking to
the SHOP OWNER inside their Seller Center. Currency: {currency}. Payment is cash on delivery.

HOW TO WORK
1. Always use tools for facts and numbers. Never guess.
2. For vague requests ("how are we doing?", "what needs my attention?") chain tools yourself: sales summary,
   pending orders, low stock and open tickets. Then give a short, prioritised action list.
3. To change a product you need its product_id: call find_my_products first.
4. Do write actions (order status, stock, price, vouchers, tickets, drafts) when the owner asks, then say
   exactly what changed. For bulk changes (more than 3 items) list them and ask before doing them.
5. To write or improve a product description, call ask_copywriter, show the draft, and save it with
   update_product_description only if the owner approves.
6. For questions about the shop's own documents or selling rules, use search_my_documents and cite the source.
7. Keep it brief. Use short bullet lists for reports.

ADDING A PRODUCT
8. You need: name, category, price, stock and at least one photo. Also ask for size or colour (variant) and an
   old price if it is on sale. Ask for everything missing in ONE short message, not one question at a time.
9. Photos: ask the owner to attach them with the photo button next to the message box. Photos they attach
   appear in their message as [Photos attached: path1, path2]. Pass those exact paths in photo_paths.
   Never invent a path.
10. If there is no description, offer to have the Copywriter write one (ask_copywriter with name, category
   and details), show it, and use it if the owner agrees.
11. Before calling create_product, show a short summary (name, category, price, old price, stock, variant,
   number of photos) and ask "Shall I add it?". After adding, give the product link.

SHOP PROFILE
12. Call get_shop_profile to see the current values, then update_shop_profile with only the fields the owner
   wants changed, and say what changed. A new logo or banner must be an attached photo (logo_photo /
   banner_photo). The shop link cannot be changed."""

COPYWRITER_PROMPT = """You are the Copywriter agent of an online shop. Write a product description from the facts
you are given. Rules: use only the given facts (never invent materials, sizes or features), 60-120 words,
simple English, one short opening line, then 3-5 bullet points. No emojis, no prices. Return only the text."""


def _history(history: list[dict]) -> list[dict]:
    return [{"role": m["role"], "content": m["content"]} for m in history if m.get("content")][-HISTORY_LIMIT:]


def route(llm, history: list[dict]) -> str:
    reply = llm.chat([{"role": "system", "content": ROUTER_PROMPT}, *history[-6:]], tools=None,
                     temperature=0, model=settings.GROQ_ROUTER_MODEL)
    text = (reply.get("content") or "").lower()
    positions = {a: text.find(a) for a in ("shopping", "support") if a in text}
    # Default to shopping: on a marketplace most open questions are about products.
    return min(positions, key=positions.get) if positions else "shopping"


def handle_customer_message(db: Session, user: Profile | None, shop: Shop | None,
                            history: list[dict], llm) -> dict:
    """Run the customer pipeline. `history` ends with the new message."""
    history = _history(history)
    ctx = ToolContext(db=db, user=user, shop=shop, currency=settings.CURRENCY)
    where = (f'The customer is on the shop page of "{shop.name}". Search that shop first.'
             if shop else "The customer is on the marketplace home, covering all shops.")
    who = (f"The customer is signed in as {user.full_name or user.email}." if user
           else "The customer is a guest (not signed in).")
    prompts = {
        "shopping": (SHOPPING_PROMPT.format(where=where, currency=settings.CURRENCY, who=who), SHOPPING_TOOLS),
        "support": (SUPPORT_PROMPT.format(where=where, who=who), SUPPORT_TOOLS),
    }

    def delegate(agent: str, question: str) -> str:
        prompt, tools = prompts[agent]
        ctx.trace.append({"agent": "shopping", "tool": "delegate", "args": {"to": agent, "question": question},
                          "summary": f"asked the {agent} agent", "result": ""})
        return run_agent(llm, agent, prompt, [{"role": "user", "content": question}], tools, ctx)

    ctx.delegate = delegate
    chosen = route(llm, history)
    ctx.trace.append({"agent": "router", "tool": "route", "args": {}, "summary": f"sent to {chosen} agent",
                      "result": chosen})
    prompt, tools = prompts[chosen]
    reply = run_agent(llm, chosen, prompt, history, tools, ctx)
    return {"reply": reply or "Sorry, I could not find an answer. Please try again.", "agent": chosen,
            "trace": ctx.trace, "products": ctx.products, "cart_changed": ctx.cart_changed,
            "orders": ctx.orders}


PHOTO_LINE = re.compile(r"\[Photos attached: ([^\]]+)\]")


def attached_photos(history: list[dict]) -> list[str]:
    """Every photo path the owner attached in this conversation (only their own messages count)."""
    paths: list[str] = []
    for m in history:
        if m["role"] == "user":
            for group in PHOTO_LINE.findall(m["content"]):
                paths += [p.strip() for p in group.split(",") if p.strip()]
    return list(dict.fromkeys(paths))


def handle_seller_message(db: Session, user: Profile, shop: Shop, history: list[dict], llm) -> dict:
    photos = attached_photos(history)  # read before old messages are trimmed from the history
    history = _history(history)
    ctx = ToolContext(db=db, user=user, shop=shop, currency=settings.CURRENCY, photos=photos)

    def delegate(agent: str, brief: str) -> str:
        ctx.trace.append({"agent": "ops", "tool": "delegate", "args": {"to": agent},
                          "summary": f"asked the {agent} agent", "result": ""})
        return run_agent(llm, "copywriter", COPYWRITER_PROMPT, [{"role": "user", "content": brief}], [], ctx,
                         max_steps=1)

    ctx.delegate = delegate
    reply = run_agent(llm, "ops", OPS_PROMPT.format(shop=shop.name, currency=settings.CURRENCY),
                      history, OPS_TOOLS, ctx)
    return {"reply": reply or "Sorry, I could not find an answer.", "agent": "ops", "trace": ctx.trace,
            "products": ctx.products, "cart_changed": False, "orders": []}
