"""
What each AI model costs, in US dollars per million tokens: the one place prices live.

Cost is never stored with a call. The Usage card works it out from the call's token counts and the price that was
in force when the call was made, so a corrected price changes the past and a new price changes only the future.

To record a price change, add an entry with the date it took effect; never edit or delete an old one (that would
reprice the calls made under it). Each entry is (start date, prices). A call made before a model's first entry,
or with unknown tokens, has no cost: the card counts those calls separately rather than as $0.

Sources, checked 29 Dec 2026:
- Anthropic: https://platform.claude.com/docs/en/about-claude/pricing. Cache writes are priced at the 5-minute
  rate (Arrow doesn't ask for 1-hour caching). Sonnet 4.6 has no long-context surcharge.
- Groq: https://console.groq.com/docs/model/openai/gpt-oss-120b (input $0.33, cached input $0.17, output $0.71 per
  million). Groq's chat usage counts cached tokens inside prompt_tokens; usage_service splits them out. Its
  reasoning tokens are part of completion_tokens and are priced here as output.

The first start date is the day recording began, the earliest call any price can apply to.
"""
from datetime import date, datetime
from typing import Optional

PRICES = {
    "claude-sonnet-4-6": [
        (date(2026, 12, 29), {"input": 3.00, "cache_write": 3.75, "cache_read": 0.30, "output": 15.00}),
    ],
    "claude-haiku-4-5-20251001": [
        (date(2026, 12, 29), {"input": 1.00, "cache_write": 1.25, "cache_read": 0.10, "output": 5.00}),
    ],
    "openai/gpt-oss-120b": [
        (date(2026, 12, 29), {"input": 0.33, "cache_write": 0.33, "cache_read": 0.17, "output": 0.71}),
    ],
}


def price_on(model: str, when: datetime) -> Optional[dict]:
    """The prices in force for `model` at `when` (UTC): the latest entry that started on or before that day."""
    day = when.date() if isinstance(when, datetime) else when
    current = None
    for start, prices in sorted(PRICES.get(model, ()), key=lambda e: e[0]):
        if start <= day:
            current = prices
    return current


def call_cost(model: str, when: datetime, input_tokens, cache_read_tokens, cache_write_tokens,
              output_tokens) -> Optional[float]:
    """A call's cost in dollars, or None when it can't be known (no price then, or unknown token counts)."""
    if input_tokens is None or output_tokens is None:
        return None
    prices = price_on(model, when)
    if prices is None:
        return None
    return ((input_tokens or 0) * prices["input"]
            + (cache_read_tokens or 0) * prices["cache_read"]
            + (cache_write_tokens or 0) * prices["cache_write"]
            + (output_tokens or 0) * prices["output"]) / 1_000_000
