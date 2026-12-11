"""The agent loop: the LLM and the tools take turns until the task is done.

An agent = a system prompt + a set of tools + this loop. The LLM picks which tool to call and
with which arguments; the server runs the tool and gives the result back to the LLM. This
repeats until the LLM answers in plain text. That is what lets an agent do multi-step tasks
on its own (search, then add to cart, then apply a voucher, then place the order).

Security: the LLM never chooses the user or the shop. They are put in ToolContext by the
server (from the login token or the page the customer is on), and every tool uses them.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Callable

from sqlalchemy.orm import Session

from ..config import settings
from ..models import Profile, Shop


@dataclass
class ToolContext:
    db: Session
    user: Profile | None = None  # the signed-in customer or seller (None = guest)
    shop: Shop | None = None  # customer: the shop page they are on; seller: their own shop
    currency: str = "PKR"
    delegate: Callable[[str, str], str] | None = None  # lets one agent ask another agent
    trace: list = field(default_factory=list)  # every tool call, shown in the chat as a "receipt"
    # Things the website should show or refresh after the reply:
    products: list = field(default_factory=list)  # product cards found by the agent
    cart_changed: bool = False
    orders: list = field(default_factory=list)  # order numbers the agent placed
    photos: list = field(default_factory=list)  # seller chat: storage paths of photos attached in this chat


@dataclass
class Tool:
    name: str
    description: str
    parameters: dict  # JSON schema of the arguments
    func: Callable[[ToolContext, dict], dict]

    def spec(self) -> dict:
        return {"type": "function",
                "function": {"name": self.name, "description": self.description,
                             "parameters": self.parameters}}


def _short(value, limit: int = 500) -> str:
    text = value if isinstance(value, str) else json.dumps(value, default=str)
    return text if len(text) <= limit else text[:limit] + "…"


def summarize(result) -> str:
    """One readable line about a tool result, for the receipt in the chat window."""
    if not isinstance(result, dict):
        return _short(result, 140)
    if "error" in result:
        return f"error: {result['error']}"
    if "summary" in result:
        return str(result["summary"])
    scalars = [f"{k}={v}" for k, v in result.items() if isinstance(v, (str, int, float, bool))]
    return _short(", ".join(scalars), 140) or "done"


def run_agent(llm, agent_name: str, system_prompt: str, history: list[dict], tools: list[Tool],
              ctx: ToolContext, max_steps: int | None = None) -> str:
    """Run one agent until it gives a final text answer, and return that answer."""
    max_steps = max_steps or settings.AGENT_MAX_STEPS
    by_name = {t.name: t for t in tools}
    specs = [t.spec() for t in tools]
    messages = [{"role": "system", "content": system_prompt}, *history]

    for _ in range(max_steps):
        reply = llm.chat(messages, tools=specs)
        tool_calls = reply.get("tool_calls") or []
        if not tool_calls:
            return (reply.get("content") or "").strip()

        # Keep the model's tool request in the transcript, then answer each call.
        messages.append({"role": "assistant", "content": reply.get("content") or "", "tool_calls": tool_calls})
        for call in tool_calls:
            name = call["function"]["name"]
            try:
                args = json.loads(call["function"].get("arguments") or "{}")
                if not isinstance(args, dict):
                    raise ValueError("arguments must be a JSON object")
            except (json.JSONDecodeError, ValueError) as exc:
                args, result = {}, {"error": f"Invalid tool arguments: {exc}"}
            else:
                tool = by_name.get(name)
                if tool is None:
                    result = {"error": f"Unknown tool '{name}'. Available: {sorted(by_name)}"}
                else:
                    try:
                        result = tool.func(ctx, args)
                    except Exception as exc:  # a broken tool must not crash the chat
                        ctx.db.rollback()
                        result = {"error": f"Tool failed: {exc}"}
            ctx.trace.append({"agent": agent_name, "tool": name, "args": args,
                              "summary": summarize(result), "result": _short(result)})
            messages.append({"role": "tool", "tool_call_id": call.get("id", name),
                             "content": json.dumps(result, default=str)})

    # Too many steps: ask for a final answer with what it already has.
    messages.append({"role": "user", "content": "Stop calling tools now and give your best final "
                                                "answer based on what you already found."})
    return (llm.chat(messages, tools=None).get("content") or "").strip()
