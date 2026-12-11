"""Chat API for the AI assistants.

POST /api/chat          customers (guests allowed). Optional shop_slug = the shop page they are on.
POST /api/seller/chat   shop owners, talks to the Operations agent of their own shop.
"""
import json
import secrets
import time
from collections import defaultdict, deque

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..agents.orchestrator import handle_customer_message, handle_seller_message
from ..config import settings
from ..database import get_db
from ..deps import get_current_user, get_my_shop, get_optional_user
from ..llm import LLMError, get_llm
from ..models import Conversation, Message, Profile, Shop
from ..storage import path_belongs_to_shop

router = APIRouter(prefix="/api", tags=["chat"])

_hits: dict[str, deque] = defaultdict(deque)


def _rate_limit(key: str) -> None:
    """Protect the free LLM quota: at most N chat messages per minute per user or IP."""
    now = time.time()
    q = _hits[key]
    while q and now - q[0] > 60:
        q.popleft()
    if len(q) >= settings.CHAT_RATE_LIMIT_PER_MIN:
        raise HTTPException(429, "Too many messages. Please wait a minute.")
    q.append(now)


class ChatIn(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    session_id: str = Field("", max_length=80)
    shop_slug: str = Field("", max_length=80)
    # Seller chat only: storage paths of photos the owner uploaded with this message.
    photos: list[str] = Field(default_factory=list, max_length=8)


def _conversation(db: Session, session_id: str, user_id: str | None, shop_id: int | None,
                  channel: str) -> Conversation:
    """Load the conversation, but only if it belongs to this same user. Otherwise start a new one."""
    conv = db.query(Conversation).filter(Conversation.session_id == session_id).first() if session_id else None
    if conv is None or conv.user_id != user_id or conv.channel != channel or conv.shop_id != shop_id:
        conv = Conversation(session_id=secrets.token_hex(16), user_id=user_id, shop_id=shop_id, channel=channel)
        db.add(conv)
        db.commit()
    return conv


def _run(db: Session, conv: Conversation, text: str, handler) -> dict:
    history = [{"role": m.role, "content": m.content} for m in conv.messages]
    history.append({"role": "user", "content": text})
    try:
        result = handler(history)
    except LLMError as exc:
        db.rollback()
        raise HTTPException(503, f"The AI assistant is unavailable right now. {exc}")
    db.add(Message(conversation_id=conv.id, role="user", content=text))
    db.add(Message(conversation_id=conv.id, role="assistant", content=result["reply"], agent=result["agent"],
                   trace=json.dumps(result["trace"], default=str)))
    db.commit()
    return {**result, "session_id": conv.session_id}


@router.post("/chat")
def customer_chat(body: ChatIn, request: Request, user: Profile | None = Depends(get_optional_user),
                  db: Session = Depends(get_db)):
    _rate_limit(user.id if user else (request.client.host if request.client else "anon"))
    shop = None
    if body.shop_slug:
        shop = db.query(Shop).filter(Shop.slug == body.shop_slug, Shop.is_open.is_(True)).first()
    conv = _conversation(db, body.session_id, user.id if user else None, shop.id if shop else None, "customer")
    return _run(db, conv, body.message.strip(),
                lambda history: handle_customer_message(db, user, shop, history, get_llm()))


@router.post("/seller/chat")
def seller_chat(body: ChatIn, user: Profile = Depends(get_current_user), shop: Shop = Depends(get_my_shop),
                db: Session = Depends(get_db)):
    _rate_limit(user.id)
    for path in body.photos:
        if not path_belongs_to_shop(path, shop.id):
            raise HTTPException(400, "One of the photos does not belong to your shop")
    text = body.message.strip()
    if body.photos:
        # The agent reads this line to know which photos it may use for products or the shop profile.
        text += "\n[Photos attached: " + ", ".join(body.photos) + "]"
    conv = _conversation(db, body.session_id, user.id, shop.id, "seller")
    return _run(db, conv, text,
                lambda history: handle_seller_message(db, user, shop, history, get_llm()))


@router.get("/chat/history")
def chat_history(session_id: str, user: Profile | None = Depends(get_optional_user), db: Session = Depends(get_db)):
    conv = db.query(Conversation).filter(Conversation.session_id == session_id).first()
    if conv is None or conv.user_id != (user.id if user else None):
        return {"messages": []}
    return {"messages": [{"role": m.role, "content": m.content, "agent": m.agent,
                          "trace": json.loads(m.trace) if m.trace else []} for m in conv.messages[-40:]]}
