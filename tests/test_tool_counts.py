"""The site says how many tools Arrow has ("11 tools on one free account", "5" on the live site). Those numbers are
worked out here from the app's own list of pages (TAB_NAMES in app.js, plus the hidden advice tools that
advice-tools.js adds to it), so adding, removing or hiding a tool fails this test until every count on the site says
the new number (CLAUDE.md, "Tool counts stay true")."""
import re
from pathlib import Path

import pytest

from app.main import _drop_verdict_tool_markup
from conftest import LIVE, STAGING

JS = Path(__file__).resolve().parents[1] / "frontend" / "js"
APP_JS = (JS / "app.js").read_text(encoding="utf-8")
ADVICE_JS = (JS / "advice-tools.js").read_text(encoding="utf-8")

# Pages in TAB_NAMES that aren't tools. A new page that isn't a tool goes here, with the reason.
NOT_TOOLS = {
    "home": "the start page (Overview), which links to the tools",
    "profile": "the student's own account",
    "admin": "staff only",
    "help": "help about the tools",
}

# Any number stated as a count of tools in a page's HTML: "<b>11</b><span>tools on one free account",
# "5 tools", "five study tools".
_WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
          "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15}
_COUNT = re.compile(r"\b(\d+|" + "|".join(_WORDS) + r")\b(?:\s*</b>\s*<span>)?\s*(?:free |AI |study )?tools\b", re.I)


def _object_keys(name):
    block = re.search(rf"const {name} = \{{(.*?)\n\}};", APP_JS, re.S).group(1)
    return re.findall(r"^\s*'?([\w-]+)'?\s*:", block, re.M)


def _advice_tabs():
    """The hidden tools advice-tools.js adds: its list of tabs, and the entries it puts in TAB_NAMES."""
    tabs = re.findall(r"'([\w-]+)'", re.search(r"const tabs = \[(.*?)\];", ADVICE_JS).group(1))
    named = re.search(r"inOrder\(TAB_NAMES, \{(.*?)\n    \}", ADVICE_JS, re.S).group(1)
    assert set(re.findall(r"^\s*'?([\w-]+)'?\s*:", named, re.M)) == set(tabs)
    return tabs


HIDDEN = _advice_tabs()
TABS = _object_keys("TAB_NAMES") + HIDDEN
TOOLS = [t for t in TABS if t not in NOT_TOOLS]
LIVE_TOOLS = [t for t in TOOLS if t not in HIDDEN]


def _counts(html):
    """The counts a visitor sees. Where the tools are shown, the live site's wording is still in the page, hidden
    by CSS, so it's left out here."""
    if not re.search(r'<html[^>]*data-verdict="off"', html):
        html = _drop_verdict_tool_markup(html, "data-verdict-live")
    return [int(n) if n.isdigit() else _WORDS[n.lower()] for n in _COUNT.findall(html)]


def test_every_page_that_is_not_a_tool_still_exists():
    assert set(NOT_TOOLS) <= set(TABS), "NOT_TOOLS names a page TAB_NAMES no longer has"


@pytest.mark.parametrize("path", ["/", "/features", "/overview", "/help"])
@pytest.mark.parametrize("site, tools", [(STAGING, TOOLS), (LIVE, LIVE_TOOLS)], ids=["tools shown", "live site"])
def test_tool_counts_on_the_site_match_the_tools(client, path, site, tools):
    counts = _counts(client.get(path, headers=site).text)
    assert all(n == len(tools) for n in counts), (
        f"{path} says {counts} tools, but there are {len(tools)}: {', '.join(tools)}. Update the count, or add a "
        f"page that isn't a tool to NOT_TOOLS.")


def test_the_homepage_states_both_counts(client):
    """So the check above can't pass by the count being taken out."""
    assert _counts(client.get("/", headers=STAGING).text) == [len(TOOLS)]
    assert _counts(client.get("/", headers=LIVE).text) == [len(LIVE_TOOLS)]
