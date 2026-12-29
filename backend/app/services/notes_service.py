import os
import re
import json
import base64
import logging
from typing import Any, Dict, List, Tuple

from app.services import llama_service
from app.services.ocr_service import extract_text_with_tesseract, OcrFallbackUnavailable, OcrFallbackTriggered
from app.services.usage_service import claude_create

logger = logging.getLogger(__name__)

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY")


class NoHandwritingDetectedError(Exception):
    """Raised when the model determines the uploaded pages show no analysable handwritten notes."""
    pass


def _fall_back_to_ocr_or_reraise(images: List[Tuple[bytes, str, str]], original_exc: Exception):
    """Same fallback contract as ocr_service._fall_back_to_ocr_or_reraise, but
    runs across every uploaded page and joins the extracted text. Always
    raises — either OcrFallbackTriggered (fallback text) or original_exc
    unchanged (Tesseract also unavailable)."""
    from app.services.ai_quota_service import note_ai_fallback
    note_ai_fallback()   # the vision API failed: this use is given back
    texts = []
    for file_bytes, filename, content_type in images:
        try:
            texts.append(extract_text_with_tesseract(file_bytes, filename, content_type))
        except OcrFallbackUnavailable:
            continue
    combined = "\n\n---\n\n".join(texts)
    if not combined.strip():
        raise original_exc
    raise OcrFallbackTriggered(combined)

_client = None

def _get_client():
    global _client
    if _client is not None:
        return _client
    if not ANTHROPIC_API_KEY:
        return None
    try:
        import anthropic
        _client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)
        return _client
    except ImportError:
        logger.warning("anthropic package not available.")
        return None


def _file_to_content_block(file_bytes: bytes, filename: str, content_type: str = "") -> Dict[str, Any]:
    """
    Builds the Claude Messages API content block for an uploaded notes page — a
    "document" block for PDFs (Claude reads PDF pages natively), otherwise an
    "image" block.
    """
    is_pdf = content_type == "application/pdf" or (filename or "").lower().endswith(".pdf")
    b64 = base64.standard_b64encode(file_bytes).decode("utf-8")
    if is_pdf:
        return {
            "type": "document",
            "source": {"type": "base64", "media_type": "application/pdf", "data": b64},
        }
    ext = (filename or "").rsplit(".", 1)[-1].lower()
    media_map = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png",
                 "gif": "image/gif", "webp": "image/webp"}
    media_type = media_map.get(ext, "image/jpeg")
    return {
        "type": "image",
        "source": {"type": "base64", "media_type": media_type, "data": b64},
    }


# Below this standard-deviation of grayscale pixel values, an image is treated as
# blank (empty page, lens cap, solid-colour photo) — chosen conservatively so real
# content (even faint pencil handwriting) isn't mistaken for blank. Only applies to
# actual images; PDFs are never rasterized here and always go straight to Claude.
_BLANK_IMAGE_STDDEV_THRESHOLD = 10.0


def _is_blank_image(file_bytes: bytes, filename: str = "", content_type: str = "") -> bool:
    """
    Free, deterministic pre-check for an obviously blank/empty image, run before
    spending an API call on it. Returns False (never blocks) for PDFs, corrupt
    images, or anything ImageStat can't process — the AI-side handwriting check
    is the fallback for every case this doesn't confidently catch.
    """
    is_pdf = content_type == "application/pdf" or (filename or "").lower().endswith(".pdf")
    if is_pdf:
        return False
    try:
        from io import BytesIO
        from PIL import Image, ImageStat
        with Image.open(BytesIO(file_bytes)) as img:
            grey = img.convert("L")
            stat = ImageStat.Stat(grey)
            if stat.stddev[0] >= _BLANK_IMAGE_STDDEV_THRESHOLD:
                return False
            # Low contrast overall, but a few lines of small text are still well darker than the page: not blank.
            # (Measured against the page's own brightness, so a dark lens-cap photo still counts as blank.)
            hist = grey.histogram()
            cut = max(0, int(stat.mean[0]) - 60)
            dark = sum(hist[:cut]) / max(1, sum(hist))
            return dark < 0.0003
    except Exception as e:
        logger.warning(f"Blank-image pre-check could not process an upload: {e}")
        return False


_SYSTEM_PROMPT = (
    "You are an expert exam question setter and tutor. You read photographs of a student's "
    "handwritten study notes and generate original practice questions that test understanding "
    "of exactly what is written in the notes — never introduce facts, figures, dates, or topics "
    "that are not present or directly implied in the notes.\n\n"
    "Mix question types roughly evenly: multiple-choice (4 options) and short-answer questions. "
    "Vary difficulty from simple recall to applying the concept. Every question must include a "
    "correct answer and a clear explanation a student can learn from.\n\n"
    "FORMATTING for the explanation field: use \\n\\n between distinct points and '- ' at the "
    "start of a line for bullet points where useful; use **word** to bold a key term the student "
    "should remember. Keep explanations concise and concrete."
)

_USER_PROMPT_TEMPLATE = (
    "These photographs are claimed to show a student's handwritten study notes{subject_clause}.\n\n"
    "STEP 0 — First check whether the images actually show handwritten notes. Set handwriting_detected "
    "to false (and return an empty questions array) if NONE of the pages show genuine handwritten "
    "content — e.g. they are blank, show only printed/typed text, or are unrelated photos. In "
    "content_check_note, briefly say what you actually see instead. Only proceed to generate "
    "questions if at least one page shows real handwritten notes.\n\n"
    "STEP 1 — If handwriting is present, generate exactly {count} original practice questions that "
    "test the material covered in these notes only.\n\n"
    "For each question:\n"
    "  - If MCQ: give 4 plausible options (A-D), the correct_answer as the letter, and an "
    "explanation of why that option is correct and briefly why the others are wrong.\n"
    "  - If Short Answer: set options to null, correct_answer to a concise model answer "
    "(1-3 sentences), and an explanation of the key reasoning/points expected.\n\n"
    "Return ONLY valid JSON (no markdown fences, no commentary), exactly this shape:\n"
    '{{"handwriting_detected":true,'
    '"content_check_note":"",'
    '"topic_summary":"<1-2 sentence summary of what these notes cover>",'
    '"questions":['
    '{{"question_no":1,"question_type":"<MCQ|Short Answer>",'
    '"question_text":"<the question>",'
    '"options":{{"A":"...","B":"...","C":"...","D":"..."}},'
    '"correct_answer":"<A|B|C|D for MCQ, or the model answer text for Short Answer>",'
    '"explanation":"<why this is correct>"}}'
    ']}}'
)


def generate_questions_from_notes(
    images: List[Tuple[bytes, str, str]],
    subject_hint: str = "",
    count: int = 8,
) -> Dict[str, Any]:
    """
    images: list of (file_bytes, filename, content_type) tuples — one or more
    photographed or scanned/PDF pages of notes.
    Returns {"topic_summary": str, "questions": [...]}.
    """
    if images and all(_is_blank_image(fb, fn, ct) for fb, fn, ct in images):
        raise NoHandwritingDetectedError("These pages appear to be blank.")

    client = _get_client()
    if client is None:
        _fall_back_to_ocr_or_reraise(images, RuntimeError("ANTHROPIC_API_KEY is not configured — cannot generate questions."))

    count = max(3, min(int(count or 8), 15))

    content = [_file_to_content_block(file_bytes, filename, content_type)
               for file_bytes, filename, content_type in images]

    subject_clause = f" on {subject_hint}" if subject_hint else ""
    prompt = _USER_PROMPT_TEMPLATE.format(subject_clause=subject_clause, count=count)
    content.append({"type": "text", "text": prompt})

    try:
        response = claude_create(
            client,
            model="claude-sonnet-4-6",
            max_tokens=8192,
            system=_SYSTEM_PROMPT,
            messages=[{"role": "user", "content": content}],
        )
        raw = response.content[0].text.strip()
        raw = re.sub(r"```(?:json)?", "", raw).strip().rstrip("`").strip()
        m = re.search(r"\{[\s\S]*\}", raw)
        if m:
            raw = m.group(0)
        result = json.loads(raw)

        if not result.get("handwriting_detected", True):
            note = result.get("content_check_note") or "No handwritten notes were detected in these pages."
            raise NoHandwritingDetectedError(note)

        return result
    except NoHandwritingDetectedError:
        raise  # deliberate content signal, not a failure — never falls back to OCR
    except Exception as e:
        logger.error(f"Notes question generation error: {e}")
        _fall_back_to_ocr_or_reraise(images, e)


_CHECK_SYSTEM_PROMPT = """You are grading a student's short-answer response against a model answer. \
Judge on substance, not exact wording — accept synonyms, different phrasing, and partial credit for \
answers that capture the core idea but miss a supporting detail. Respond with ONLY a JSON object: \
{"verdict": "Correct"|"Partially Correct"|"Incorrect", "feedback": "<2-3 sentences, specific to what the \
student wrote — say what they got right and, if not fully correct, what's missing or wrong>"}."""


def check_short_answer(question_text: str, correct_answer: str, explanation: str, student_answer: str) -> Dict[str, Any]:
    user_prompt = json.dumps({
        "question": question_text,
        "model_answer": correct_answer,
        "explanation": explanation,
        "student_answer": student_answer,
    })
    result = llama_service.ask_json(_CHECK_SYSTEM_PROMPT, user_prompt, max_tokens=400)
    verdict = result.get("verdict")
    if verdict not in ("Correct", "Partially Correct", "Incorrect"):
        verdict = "Partially Correct"
    feedback = result.get("feedback") or "Compare your answer against the model answer below."
    return {"verdict": verdict, "feedback": feedback}
