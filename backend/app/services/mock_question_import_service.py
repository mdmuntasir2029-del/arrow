import json
import re
import logging
from typing import Any, Dict, List

from app.services.ocr_service import _get_client, _file_to_content_block

logger = logging.getLogger(__name__)

_SYSTEM_PROMPT = """You are an expert Cambridge O/A Level exam question-bank editor. You are given a past \
paper, worksheet, or question set (a PDF, or plain text/Markdown) and must extract EVERY distinct question on \
it into a structured JSON array, ready to import into a mock-test question bank.

For each question:
- Determine question_type: "MCQ" if it has lettered options (A/B/C/D...), otherwise "Structured".
- Copy question_text verbatim — do not paraphrase, shorten, or summarise it.
- For MCQ: copy every option's text verbatim into "options" as {"A":"...","B":"...","C":"...","D":"..."}.
- Determine the correct answer. If an answer key or mark scheme is present in the document, use it directly. \
If not, determine the correct answer yourself using your own Cambridge syllabus subject knowledge — never \
leave it blank or guess randomly.
- Write a concise explanation: for MCQ, why the correct answer is right (and briefly why the others are \
wrong); for Structured, the key marking points a full-marks answer should hit.
- Set answer_source to "document" only if the answer came from an answer key or mark scheme in the document, \
or to "ai" if you determined it yourself. An admin reviews every "ai" answer, so never mark a guess as "document".
- Assign TWO levels of topic, not one — students browse a chapter, then narrow to a specific sub-topic \
within it, so don't make everything equally granular:
  - "chapter": the broad, official Cambridge syllabus unit this question belongs to, e.g. "Measurement and \
Physical Quantities", "Forces and Motion", "Electricity", "The Periodic Table". Use the real syllabus unit \
names for this subject, not an invented label.
  - "topic": the specific sub-topic within that chapter, e.g. under "Measurement and Physical Quantities" \
that could be "Time", "Length", "Mass", "Density", "Volume" — narrow enough to be genuinely diagnostic, not \
just a restatement of the chapter.
- Infer marks from the paper if stated (e.g. a "[2]" beside a question means marks=2); default to 1 if not \
stated anywhere.

Skip non-question content (instructions, headers, blank space, cover pages). Never invent a question that \
isn't actually in the document. Respond with ONLY a valid JSON array (no markdown fences, no surrounding \
prose), each item shaped exactly like:
{"chapter":"<broad syllabus unit>","topic":"<specific sub-topic>","question_type":"MCQ"|"Structured",
 "question_text":"<verbatim text>","options":{"A":"...","B":"...","C":"...","D":"..."}|null,
 "correct_answer":"<answer>","answer_source":"document"|"ai","explanation":"<explanation>","marks":<integer>}"""


def parse_mock_questions_from_file(file_bytes: bytes, filename: str, content_type: str) -> List[Dict[str, Any]]:
    """
    Extracts every question from an uploaded past-paper/worksheet (PDF, or
    plain text/Markdown) into a list of dicts shaped for MockQuestionCreate,
    minus subject_code/paper/source — the caller (an admin, who picks the
    subject from a real dropdown) fills those in uniformly afterwards, which
    keeps the AI from having to guess a valid subject code.
    """
    client = _get_client()
    if client is None:
        raise RuntimeError("ANTHROPIC_API_KEY is not configured — cannot parse this file.")

    is_pdf = content_type == "application/pdf" or filename.lower().endswith(".pdf")
    if is_pdf:
        content_block = _file_to_content_block(file_bytes, filename, content_type)
        user_content = [content_block, {"type": "text", "text": "Extract every question from this document as instructed."}]
    else:
        text = file_bytes.decode("utf-8", errors="replace")
        user_content = [{"type": "text", "text": f"Extract every question from this document as instructed:\n\n{text}"}]

    # A past paper can hold 100+ questions — each detailed MCQ/Structured item
    # easily runs a few hundred tokens, so a large batch can exceed the old
    # 8192-token cap and get cut off mid-JSON. max_tokens this large requires
    # streaming (SDK/HTTP timeout otherwise), so use .stream() + get_final_message().
    from app.services.usage_service import claude_stream_final
    response = claude_stream_final(
        client,
        model="claude-sonnet-4-6",
        max_tokens=64000,
        system=_SYSTEM_PROMPT,
        messages=[{"role": "user", "content": user_content}],
    )

    raw = response.content[0].text.strip()
    raw = re.sub(r"```(?:json)?", "", raw).strip().rstrip("`").strip()
    m = re.search(r"\[[\s\S]*\]", raw)
    if m:
        raw = m.group(0)
    try:
        questions = json.loads(raw)
    except json.JSONDecodeError as e:
        if response.stop_reason == "max_tokens":
            logger.error(f"Mock question extraction hit max_tokens and produced truncated JSON. Raw tail: {raw[-500:]}")
            raise ValueError("The file has too many questions to extract in one go — try splitting it into smaller files.") from e
        logger.error(f"Mock question extraction returned invalid JSON. Raw tail: {raw[-500:]}")
        raise
    if not isinstance(questions, list):
        raise ValueError("Model did not return a JSON array of questions.")

    # Defensive normalization — this feeds straight into MockQuestionCreate's
    # response_model validation, so a stray value here (e.g. "structured"
    # instead of "Structured") would 500 the whole request instead of just
    # that one row.
    for item in questions:
        if item.get("question_type") not in ("MCQ", "Structured"):
            item["question_type"] = "Structured"
        marks = item.get("marks")
        if not isinstance(marks, int) or marks <= 0:
            item["marks"] = 1

    return questions
