"""R1 as Devin decided it (2026-12-03, "Exact number"): a checked prop chance prints its exact
percent in every API sentence (the "In words" panel, breakdown model.say, and the template
writer), also at the ends (97% is 97%); only a model-only number keeps the grid's bounds
("95%+", "<5%"). Fixture legs are real 2024-25 box-score history (season <= 2024); the end
states are synthetic rung lines added to them (see _end_legs)."""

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

_BOUND = re.compile(r"95%\+|<\s?5%")


def test_chance_text_is_the_web_rule() -> None:
    assert chance_text(0.9657) == "97%"
    assert chance_text(0.95) == "95%"
    assert chance_text(0.03) == "3%"
    assert chance_text(0.62) == "62%"
    assert chance_text(0.9657, model_only=True) == "95%+"
    assert chance_text(0.03, model_only=True) == "<5%"
    assert chance_text(0.62, model_only=True) == "62%"
    assert bound_of(0.97) is None and bound_of(0.02) is None
    assert bound_of(0.97, model_only=True) == 0.95
    assert bound_of(0.02, model_only=True) == 0.05
    assert bound_of(0.5, model_only=True) is None


def _end_legs() -> list[bd.Breakdown]:
    """The committed fixtures carry no rung line at either end (their highest is 94.34%), so
    each fixture prop with a rung ladder gets two synthetic rung lines, at 97% and 3% over,
    just outside its ladder (synthetic numbers on pre-2025 rows: test data only). Both sides
    of both lines are built, so each end is reached."""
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
                        p = b.model.p_hit
                        if p is not None and bound_of(p, model_only=True) is not None:
                            out.append(b)
    return out


ENDS = _end_legs()


def test_fixtures_reach_end_states() -> None:
    assert len(ENDS) >= 4  # both ends, both sides


def test_in_words_prints_the_exact_checked_number_never_a_bound() -> None:
    for b in ENDS:
        assert b.model.p_hit is not None
        assert chance_text(b.model.p_hit) in b.model.say, b.model.say
        assert not _BOUND.search(b.model.say), b.model.say


def test_template_prints_the_exact_checked_number_and_passes_numguard() -> None:
    for b in ENDS:
        p = build_packet(b)
        text = template.write_leg(p)
        assert b.model.p_hit is not None
        assert chance_text(b.model.p_hit) in text, text
        assert not _BOUND.search(text), text
        assert check_text(text, p).ok, (text, check_text(text, p).reason())
