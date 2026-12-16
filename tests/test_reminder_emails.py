"""Scholarship deadline reminders are emailed only where REMINDER_EMAILS=on (production). Staging, demo copies
and local runs never start the reminder loop, so a copied database or a test account can't email a real student."""
import asyncio

import pytest

from app import main


def _run_startup(monkeypatch):
    """Runs the startup hook with the database work stubbed out, and reports whether the reminder loop started."""
    import app.seed
    started = []

    async def _idle():
        return None

    def fake_loop():
        started.append(True)
        return _idle()

    monkeypatch.setattr(app.seed, "seed_database", lambda: None)
    monkeypatch.setattr(main, "_run_column_migrations", lambda: None)
    monkeypatch.setattr(main, "_run_data_migrations", lambda: None)
    monkeypatch.setattr(main, "_scholarship_reminder_loop", fake_loop)
    asyncio.run(main.on_startup())
    return bool(started)


def test_reminders_are_off_unless_set(monkeypatch):
    assert main._reminder_emails_on() is False
    assert _run_startup(monkeypatch) is False


@pytest.mark.parametrize("value", ["off", "", "yes", "true"])
def test_only_on_turns_reminders_on(monkeypatch, value):
    monkeypatch.setenv("REMINDER_EMAILS", value)
    assert main._reminder_emails_on() is False


def test_production_setting_starts_the_loop(monkeypatch):
    monkeypatch.setenv("REMINDER_EMAILS", "on")
    assert main._reminder_emails_on() is True
    assert _run_startup(monkeypatch) is True
