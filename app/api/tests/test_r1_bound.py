"""R1 (wave 1 re-read, 2026-12-02): at a chance the headline prints as a bound ("95%+",
"<5%"), the API's sentences for that state print the same bound and no exact percent beyond it:
the "In words" panel (breakdown model.say) and the template writer (dissect). Fixture legs are
real 2024-25 box-score history (season <= 2024); the bound states are synthetic rung lines
added to them (see _bound_legs)."""

from __future__ import annotations

import copy
import re

from parlayhitters_api import breakdown as bd
from parlayhitters_api.breakdown_pure import bound_of, chance_text
from parlayhitters_api.dissect import template
from parlayhitters_api.dissect.numguard import check_text
from parlayhitters_api.dissect.packet import build_packet
from parlayhitters_api.history import MODEL_STATS
from parlayhitters_api.store import Store

_PCT = re.compile(r"(<\s?)?(\d+(?:\.\d+)?)%(\+)?")


def beyond_bound(text: str) -> list[str]:
    """Percent tokens beyond a bound, other than the bound itself ("97%", "3%"; not "95%+")."""
    out: list[str] = []
    for m in _PCT.finditer(text):
        v = float(m.group(2))
        if (m.group(3) == "+" and v == 95) or (m.group(1) is not None and v == 5):
            continue
        if v > 95 or v < 5:
            out.append(m.group(0))
    return out


def test_chance_text_is_the_web_rule() -> None:
    assert chance_text(0.9657) == "95%+"
    assert chance_text(0.95) == "95%+"
    assert chance_text(0.9499) == "95%"
    assert chance_text(0.05) == "<5%"
    assert chance_text(0.03) == "<5%"
    assert chance_text(0.62) == "62%"
    assert chance_text(0.91) == "91%"
    assert bound_of(0.97) == 0.95 and bound_of(0.02) == 0.05 and bound_of(0.5) is None


def _bound_legs() -> list[bd.Breakdown]:
    """The committed fixtures carry no rung line at a bound (their highest is 94.34%), so
    each fixture prop with a rung ladder gets two synthetic rung lines, at 97% and 3% over,
    just outside its ladder (synthetic numbers on pre-2025 rows: test data only). Both sides
    of both lines are built, so each end of each bound is reached."""
    store = Store()
    assert store.history is not None
    out: list[bd.Breakdown] = []
    for g in store.games.values():
        for pl in g["players"][:8]:
            for st in sorted(MODEL_STATS & set(pl["props"])):
                rc = pl["props"][st].get("rung_cal")
                if not rc or not rc.get("lines"):
                    continue
                lines = [float(x["line"]) for x in rc["lines"]]
                lo, hi = min(lines) - 1, max(lines) + 1
                pl2 = copy.deepcopy(pl)
                rc2 = pl2["props"][st]["rung_cal"]
                rc2["lines"] = [
                    {"line": lo, "p_over": 0.97},
                    *rc2["lines"],
                    {"line": hi, "p_over": 0.03},
                ]
                for line in (lo, hi):
                    for side in ("over", "under"):
                        b = bd.build(store.history, g, pl2, st, line, side)
                        if b.model.p_hit is not None and bound_of(b.model.p_hit) is not None:
                            out.append(b)
    return out


BOUND = _bound_legs()


def test_fixtures_reach_bound_states() -> None:
    assert len(BOUND) >= 4  # both ends, both sides


def test_in_words_prints_the_bound_and_nothing_beyond_it() -> None:
    for b in BOUND:
        assert b.model.p_hit is not None
        assert chance_text(b.model.p_hit) in b.model.say, b.model.say
        assert beyond_bound(b.model.say) == [], b.model.say


def test_template_prints_the_bound_and_passes_numguard() -> None:
    for b in BOUND:
        p = build_packet(b)
        text = template.write_leg(p)
        assert beyond_bound(text) == [], text
        assert check_text(text, p).ok, (text, check_text(text, p).reason())
