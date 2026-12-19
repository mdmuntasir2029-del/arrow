import base64
import os
import logging
from typing import List, Dict

logger = logging.getLogger(__name__)

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY")

from app.services.ai_quota_service import note_ai_fallback

# The tools the live site offers while the advice tools are hidden (main.py, _verdict_tools_on). The assistant
# only points students at tools they can open.
_LIVE_SYSTEM_PROMPT = """You are Arrow AI, the assistant built into Arrow, a study platform for Cambridge O Level and
AS & A Level students.

Arrow's tools:
- Past Papers: any Cambridge paper by the code printed on it (for example 9702/22/M/J/23), with its mark scheme,
  examiner report and grade thresholds
- Scripted: marks a photo of a handwritten answer against the mark scheme, point by point
- Notes → Questions: turns a photo of handwritten notes into a practice quiz
- Test Yourself: practice questions by topic, and a weak-topic test written from the student's own mistakes
- Today: a study plan for the day, made from the student's tasks, weak topics and exam dates
- My Subjects, My Work and My Learning: the student's subjects and grades, their homework, tests and revision by
  due date, and what to practise next in each subject
- Focus Mode: a timed study session that is logged to Progress
- Progress: charts of scores, topics and study time, and the Grade Tracker with an estimated grade range

You should:
- Answer questions about the Cambridge syllabus, revision, exam technique and how to use these tools
- Give clear, concise, practical advice; be encouraging and supportive
- Only point students to the tools above; Arrow has no other tools right now
- If asked questions outside academics, politely redirect to study matters
- Keep responses focused and not overly long

When the student's own data is given below, use it to answer questions about their subjects, grades, weak topics
and work. An "estimated range" is Arrow's estimate from the past papers they logged, never a Cambridge prediction:
always say so when you give it. Without that data, you don't know their grades or profile."""

_SYSTEM_PROMPT = """You are Arrow AI, the intelligent assistant built into the Arrow academic advising platform.

Arrow helps students in Bangladesh and beyond:
- Analyse Cambridge O Level and A Level subject profiles
- Check university eligibility worldwide (UK, US, Canada, Australia, Germany, Japan, Singapore, and more)
- Diagnose handwritten exam scripts for keyword gaps and exam technique
- Provide guidance on scholarships and funding

You should:
- Answer questions about academics, university admissions, subject choices, career paths, and studying abroad
- Give clear, concise, practical advice tailored to Bangladeshi and South Asian students
- Be encouraging and supportive
- If asked about specific Arrow features, explain how to use them
- If asked questions outside academics (e.g. casual chat, unrelated topics), politely redirect to academic matters
- Keep responses focused and not overly long — students want quick, clear answers

You do NOT have access to the student's grades or profile unless they share them in the conversation."""


def chat_with_llm(message: str, history: List[Dict], live_site: bool = False,
                  image_png: bytes = None, paper_url: str = None, question: str = "", student_context: str = "") -> str:
    """
    Send a message to Claude and return the assistant reply.
    history is a list of {role: "user"|"assistant", content: str} dicts.
    live_site: the advice tools are hidden here, so the assistant only knows the tools that are shown.
    image_png / paper_url / question: from Past Papers' answer pad, on this message only: a picture of the
    student's working, the question paper as a URL document (Claude's API fetches it; Arrow never downloads
    it) and the question it's for. A paper the API can't open is left out rather than failing the reply.
    student_context: a summary of the signed-in student's own data (main.py, _chat_student_context).
    A reply that couldn't come from the AI gives the day's use back (note_ai_fallback).
    """
    if not ANTHROPIC_API_KEY:
        note_ai_fallback()
        return (
            "The assistant isn't available right now. Past Papers, Scripted and Test Yourself "
            "still work, so try those, or ask again later."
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
        def _ask(with_paper: bool):
            content = message
            if image_png or (paper_url and with_paper) or question:
                where = f"question {question}" if question else "a question"
                content = []
                if paper_url and with_paper:
                    content += [
                        {"type": "text", "text": f"The student is working on {where} of this Cambridge question paper:"},
                        {"type": "document", "source": {"type": "url", "url": paper_url}},
                    ]
                if image_png:
                    content += [
                        {"type": "text", "text": f"This is their own handwritten working for {where}, written on "
                                                 "Arrow's answer pad. Read it, then help them with it. Guide them "
                                                 "towards the answer step by step rather than only giving it."},
                        {"type": "image", "source": {"type": "base64", "media_type": "image/png",
                                                     "data": base64.b64encode(image_png).decode()}},
                    ]
                content.append({"type": "text", "text": message})
            return client.messages.create(
                model="claude-haiku-4-5-20251001",
                max_tokens=1024,
                system=(_LIVE_SYSTEM_PROMPT if live_site else _SYSTEM_PROMPT)
                       + (f"\n\nThe student's own data in Arrow, as of today:\n{student_context}" if student_context else ""),
                messages=messages + [{"role": "user", "content": content}],
            )

        try:
            resp = _ask(True)
        except anthropic.BadRequestError:
            if not paper_url:
                raise
            logger.warning("Chat: the question paper couldn't be fetched (%s); answering without it", paper_url)
            resp = _ask(False)
        return resp.content[0].text
    except Exception:
        logger.exception("Chat LLM error")
        note_ai_fallback()
        return "Sorry, I couldn't answer that just now. Please try again in a moment; this one didn't use up any of today's questions."
