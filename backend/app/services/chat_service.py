import os
import logging
from typing import List, Dict

logger = logging.getLogger(__name__)

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY")

_SYSTEM_PROMPT = """You are Arrow AI, the intelligent assistant built into the Arrow academic advising platform.

Arrow helps students in Bangladesh and beyond:
- Analyse Cambridge O Level and A Level subject profiles
- Check university eligibility worldwide (UK, US, Canada, Australia, Germany, Japan, Singapore, and more)
- Diagnose handwritten exam scripts for keyword gaps and exam technique
- Advise on SSC/HSC (Bangladeshi national curriculum) pathways
- Provide guidance on scholarships and funding

You should:
- Answer questions about academics, university admissions, subject choices, career paths, and studying abroad
- Give clear, concise, practical advice tailored to Bangladeshi and South Asian students
- Be encouraging and supportive
- If asked about specific Arrow features, explain how to use them
- If asked questions outside academics (e.g. casual chat, unrelated topics), politely redirect to academic matters
- Keep responses focused and not overly long — students want quick, clear answers

You do NOT have access to the student's grades or profile unless they share them in the conversation."""


def chat_with_llm(message: str, history: List[Dict]) -> str:
    """
    Send a message to Claude and return the assistant reply.
    history is a list of {role: "user"|"assistant", content: str} dicts.
    """
    if not ANTHROPIC_API_KEY:
        return (
            "The assistant isn't available right now. Past Papers, the advisors "
            "and Test Yourself still work, so try those, or ask again later."
        )
    try:
        import anthropic
        client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)

        messages = []
        for turn in history[-10:]:  # keep last 10 turns to stay within context limits
            role = turn.get("role")
            content = str(turn.get("content", ""))
            if role in ("user", "assistant") and content:
                messages.append({"role": role, "content": content})
        messages.append({"role": "user", "content": message})

        resp = client.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=1024,
            system=_SYSTEM_PROMPT,
            messages=messages,
        )
        return resp.content[0].text
    except Exception:
        logger.exception("Chat LLM error")
        return "Sorry, I couldn't process that right now. Please try again in a moment."
