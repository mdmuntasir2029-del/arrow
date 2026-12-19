"""The Groq request: a model Groq still serves, JSON mode, and reasoning settings only where the model takes them."""
from types import SimpleNamespace

from app.services import llama_service


class _FakeClient:
    def __init__(self, reply='{"ok": true}'):
        self.calls, self.reply = [], reply
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    def _create(self, **kwargs):
        self.calls.append(kwargs)
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=self.reply))])


def test_default_model_is_not_the_retired_llama():
    # llama-3.3-70b-versatile answers 404 model_not_found for developer-tier keys since 16 Aug 2026.
    assert "llama-3.3-70b-versatile" not in llama_service.MODEL


def test_gpt_oss_gets_json_mode_low_effort_and_room_to_reason(monkeypatch):
    fake = _FakeClient()
    monkeypatch.setattr(llama_service, "_get_client", lambda: fake)
    monkeypatch.setattr(llama_service, "MODEL", "openai/gpt-oss-120b")
    assert llama_service._ask_json("sys", "user", max_tokens=3000) == {"ok": True}
    call = fake.calls[0]
    assert call["model"] == "openai/gpt-oss-120b"
    assert call["response_format"] == {"type": "json_object"}
    assert call["reasoning_effort"] == "low" and call["include_reasoning"] is False
    assert call["max_completion_tokens"] == 3000 + llama_service.REASONING_HEADROOM
    assert "max_tokens" not in call and "reasoning_format" not in call


def test_a_model_without_reasoning_gets_plain_settings(monkeypatch):
    fake = _FakeClient()
    monkeypatch.setattr(llama_service, "_get_client", lambda: fake)
    monkeypatch.setattr(llama_service, "MODEL", "some-other-model")
    llama_service._ask_json("sys", "user", max_tokens=500)
    call = fake.calls[0]
    assert call["max_tokens"] == 500
    assert "reasoning_effort" not in call and "include_reasoning" not in call
