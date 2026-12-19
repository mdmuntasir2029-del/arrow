import json
import os

from groq import Groq

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
# llama-3.3-70b-versatile was shut down for developer-tier keys on 16 Aug 2026 (Groq answers 404 model_not_found);
# Groq's named replacement is openai/gpt-oss-120b. GROQ_MODEL overrides it without a code change.
MODEL = os.getenv("GROQ_MODEL") or "openai/gpt-oss-120b"
# gpt-oss is a reasoning model: its thinking shares the completion budget, so it gets room on top of the answer's,
# and low effort keeps marking and question writing quick. Other models get neither setting.
REASONING_HEADROOM = 2048

_client = None


def _get_client() -> Groq:
    global _client
    if _client is None:
        if not GROQ_API_KEY:
            raise RuntimeError("GROQ_API_KEY is not configured")
        _client = Groq(api_key=GROQ_API_KEY)
    return _client


def ask_json(system_prompt: str, user_prompt: str, max_tokens: int = 1024, reasoning_effort: str = "low") -> dict:
    """Like _ask_json; a failure is also noted for the request, so its daily use is given back when the caller
    falls back to an answer without the AI."""
    try:
        return _ask_json(system_prompt, user_prompt, max_tokens, reasoning_effort)
    except Exception:
        from app.services.ai_quota_service import note_ai_fallback
        note_ai_fallback()
        raise


def _ask_json(system_prompt: str, user_prompt: str, max_tokens: int = 1024, reasoning_effort: str = "low") -> dict:
    """
    Calls MODEL (via Groq) in JSON-object mode and returns the parsed dict. reasoning_effort (gpt-oss only: low,
    medium or high) stays low for marking, which must be quick; question writing asks for more.
    Groq's JSON mode guarantees syntactically valid JSON but not schema adherence,
    so callers must still validate the shape of what comes back. Retries once on
    a malformed/empty response before giving up.
    """
    client = _get_client()
    last_raw = None
    extra = ({"reasoning_effort": reasoning_effort, "include_reasoning": False,
              "max_completion_tokens": max_tokens + REASONING_HEADROOM}
             if MODEL.startswith("openai/gpt-oss") else {"max_tokens": max_tokens})
    for attempt in range(2):
        resp = client.chat.completions.create(
            model=MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            response_format={"type": "json_object"},
            temperature=0.3,
            **extra,
        )
        raw = resp.choices[0].message.content
        last_raw = raw
        try:
            return json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            continue
    raise ValueError(f"Llama did not return valid JSON after retry: {last_raw!r}")
