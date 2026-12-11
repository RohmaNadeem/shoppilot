"""Small client for Groq's chat API (OpenAI-compatible, with function calling).

We call the HTTP API directly with httpx, so every line is easy to explain.
"""
from __future__ import annotations

import time

import httpx

from .config import settings


class LLMError(Exception):
    pass


class GroqLLM:
    def __init__(self, api_key: str | None = None):
        self.api_key = api_key or settings.GROQ_API_KEY

    def chat(self, messages: list[dict], tools: list[dict] | None = None,
             temperature: float = 0.2, model: str | None = None) -> dict:
        """Send the conversation and return the assistant message:
        {"role": "assistant", "content": str | None, "tool_calls": [...] | None}"""
        if not self.api_key:
            raise LLMError("GROQ_API_KEY is not set on the server")
        model = model or settings.GROQ_MODEL
        body: dict = {"model": model, "messages": messages, "temperature": temperature}
        if tools:
            body["tools"] = tools
            body["tool_choice"] = "auto"
        if model.startswith("openai/gpt-oss"):
            # gpt-oss models "think" before answering; low effort keeps replies fast.
            body["reasoning_effort"] = settings.LLM_REASONING_EFFORT

        last_error = ""
        for attempt in range(3):
            try:
                resp = httpx.post(
                    f"{settings.GROQ_BASE_URL}/chat/completions",
                    headers={"Authorization": f"Bearer {self.api_key}"},
                    json=body, timeout=settings.LLM_TIMEOUT,
                )
            except httpx.HTTPError as exc:
                last_error = f"network error: {exc}"
                time.sleep(1 + attempt)
                continue
            if resp.status_code == 200:
                message = resp.json()["choices"][0]["message"]
                # Keep only the fields we send back later (drops the model's hidden reasoning).
                return {"role": "assistant", "content": message.get("content"),
                        "tool_calls": message.get("tool_calls")}
            last_error = f"{resp.status_code}: {resp.text[:300]}"
            # 429 = rate limit, 5xx = temporary, tool_use_failed = model wrote a broken tool call
            retryable = resp.status_code in (429, 500, 502, 503) or (
                resp.status_code == 400 and "tool_use_failed" in resp.text)
            if not retryable:
                break
            time.sleep(1.5 * (attempt + 1))
        raise LLMError(f"LLM request failed ({last_error})")


_llm = None


def get_llm():
    global _llm
    if _llm is None:
        _llm = GroqLLM()
    return _llm


def set_llm(llm) -> None:
    """Tests swap in a scripted fake model here."""
    global _llm
    _llm = llm
