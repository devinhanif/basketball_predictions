"""Calibrated export fields (``book_main_line``, ``rung_cal``, ``line_cal``) pair through the newest
covering pretip run, the same cutoff as ``prop_lines`` (docs/DESIGN_EXPORT_LINE_PAIRING.md).

A latest production row that later runs left unchanged (write-on-change) may use a DraftKings
main line received after its own ``made_at`` but before the covering run's ``made_at`` and strictly
before the tip; never a line after either. The calibration inputs stay the production row's own.
Fixture DB only."""

from __future__ import annotations

import subprocess
import sys
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import duckdb

from nba.export import Window, forward_predictions
from nba.export import line_cal_fields as lcf
from nba.export import rung_cal_fields as rcf
from nba.export.build import _read_lines
from nba.export.reader import open_read_only
from tests.export import test_line_cal_fields as tl
from tests.export import test_line_pairing as tlp
from tests.export import test_rung_cal_fields as tr

AVG = "props_avg_live2"


# ------------------------------------------------------------------ unit: the cutoff per run


def _cut(qs: list[dict[str, Any]], through: datetime) -> list[dict[str, Any]]:
    return [dict(q, paired_through=through) for q in qs]


def test_jabari_shape_line_after_made_at_before_the_covering_run_pairs() -> None:
    """Production row made at MADE, unchanged at a later covering run (cutoff MADE + 60): a board
    received at MADE + 30 pairs. Under the old rule (cutoff = made_at) it never did."""
    late = tr.MADE + timedelta(minutes=30)
    board = tr._board(19.5, late)
    old = [tr._prod()]
    assert rcf.attach(old, board, tr.GRIDS)["null_reasons"]["no_book_line"] == 1  # no stamp: old
    new = [tr._prod()]
    out = rcf.attach(new, _cut(board, tr.MADE + timedelta(minutes=60)), tr.GRIDS)
    assert new[0]["book_main_line"] == 19.5 and out["n_rung_cal"] == 1
    assert new[0]["rung_cal"]["price_at"] == late.isoformat(timespec="seconds") + "Z"
    # the calibration inputs are the production row's own: same lines as a board before made_at
    ref = [tr._prod()]
    rcf.attach(ref, tr._board(19.5, tr.EARLY), tr.GRIDS)
    assert new[0]["rung_cal"]["lines"] == ref[0]["rung_cal"]["lines"]


def test_line_cal_pairs_through_the_covering_cutoff_with_the_same_value() -> None:
    late = tl.tp.MADE + timedelta(minutes=30)
    old = [tl._prod()]
    lcf.attach(old, tl._board(22.5, late), tl.GRIDS, tl.CAL)
    assert old[0]["line_cal"] is None and old[0]["line_cal_null_reason"] == "no_book_line"
    new, ref = [tl._prod()], [tl._prod()]
    lcf.attach(new, _cut(tl._board(22.5, late), late), tl.GRIDS, tl.CAL)  # `<=` the cutoff
    lcf.attach(ref, tl._board(22.5, tl.EARLY), tl.GRIDS, tl.CAL)
    got, want = new[0]["line_cal"], ref[0]["line_cal"]
    assert got is not None and want is not None
    assert got["price_at"] == late.isoformat(timespec="seconds") + "Z"
    assert (got["p_over_raw"], got["p_over_cal"]) == (want["p_over_raw"], want["p_over_cal"])


def test_a_line_after_the_cutoff_or_after_tip_never_pairs() -> None:
    cover = tr.MADE + timedelta(minutes=60)
    after_run = _cut(tr._board(19.5, cover + timedelta(seconds=1)), cover)
    at_run = _cut(tr._board(19.5, cover), cover)  # rung_cal keeps its strict `<`
    post_tip = _cut(tr._board(19.5, tr.TIP), tr.TIP)  # even a cutoff at tip: `< tipoff`
    for qs in (after_run, at_run, post_tip):
        p = [tr._prod()]
        assert rcf.attach(p, qs, tr.GRIDS)["null_reasons"]["no_book_line"] == 1
    for qs in (after_run, post_tip):
        row = [tl._prod()]
        shifted = [dict(q, game_id=tl.tp.GID, player_id=tl.tp.PID) for q in qs]
        lcf.attach(row, shifted, tl.GRIDS, tl.CAL)
        assert row[0]["line_cal_null_reason"] == "no_book_line"
    # the newest pair below the cutoff wins; a later pair is ignored, the earlier one is kept
    p = [tr._prod()]
    rcf.attach(p, _cut(tr._board(18.5, tr.EARLY) + tr._board(19.5, cover), cover), tr.GRIDS)
    assert p[0]["book_main_line"] == 18.5


def test_avg_primary_row_takes_its_production_runs_cutoff() -> None:
    """5fc1a360: an AVG primary card shows the production run's quotes (``lines_run_id``), so
    its ``book_main_line`` / ``rung_cal`` use that run's cutoff; an AVG-only run keeps its own
    made_at."""
    cover = tr.MADE + timedelta(minutes=60)
    late = tr.MADE + timedelta(minutes=30)
    prod = tr._prod()  # run r1, unchanged through the covering run
    avg = tr._prop(run_id="r2", made_at=late + timedelta(minutes=10), lines_run_id="r1")
    rcf.attach([avg, prod], _cut(tr._board(19.5, late), cover), tr.GRIDS)
    assert avg["book_main_line"] == prod["book_main_line"] == 19.5
    assert avg["rung_cal"] == prod["rung_cal"] is not None
    # a non-primary AVG row in a run with no production row: its own run, its own made_at
    own = tr._prop(run_id="r2", lines_run_id="r2", made_at=late - timedelta(minutes=1))
    qs = _cut([dict(q, run_id="r2") for q in tr._board(19.5, late)], own["made_at"])
    rcf.attach([own, tr._prod()], qs, tr.GRIDS)
    assert own["book_main_line"] is None


# ----------------------------------------------------- integration: store -> pairing -> fields


def _odds2(path: Path, quotes: list[tuple[str, int, float, datetime, datetime]]) -> Path:
    """(game, player, point, received_at, tip) -> two-sided DraftKings Points quotes."""
    from nba.odds import live_close as lc

    con = duckdb.connect(str(path))
    con.execute(lc.DDL)
    for g, pid, point, recv, tip in quotes:
        for side in ("over", "under"):
            con.execute(
                "INSERT INTO live_book_odds VALUES ('the_odds_api_live', ?, ?, ?, ?, ?, ?, ?, "
                "'ev', 'draftkings', ?, 'N', 'P', ?, ?, ?, -110, NULL, NULL, NULL, 'raw')",
                [g, tlp.D1, "t", recv, recv, tip, tip, tlp.PTS, pid, side, point],
            )
    con.close()
    return path


def _fields(
    tmp_path: Path, add_avg: bool = False
) -> tuple[dict[tuple[str, str, int], dict[str, Any]], Any]:
    src = tlp._src(tmp_path)  # r1 T-180, r2 T-120, r3 T-60; 1000 unchanged, 1001 changes at r3
    t = tlp.TIP1
    odds = _odds2(
        tmp_path / "market_asof.duckdb",
        [(tlp.G1, 1000, 11.5, t - timedelta(minutes=100), t),  # after r1, before covering r3
         (tlp.G1, 1000, 12.5, t - timedelta(minutes=50), t),  # after the covering run
         (tlp.G1, 1000, 13.5, t + timedelta(minutes=5), t),  # after tip
         (tlp.G1, 1001, 11.5, t - timedelta(minutes=100), t),  # after r1, before r3
         (tlp.G2, 1000, 11.5, tlp.TIP2 - timedelta(minutes=100), tlp.TIP2)],  # no later run
    )  # fmt: skip
    con = open_read_only(src)
    try:
        props = forward_predictions(con, Window(tlp.D2, 1)).prop_grids
    finally:
        con.close()
    if add_avg:  # an AVG primary from the r3 run whose production counterpart is the r1 row
        prod = next(p for p in props if (p["run_id"], p["player_id"]) == ("r1", 1000))
        avg = dict(
            prod, model_name=AVG, run_id="r3", made_at=t - timedelta(minutes=60),
            lines_through=t - timedelta(minutes=60), lines_run_id="r1", is_primary=True,
        )  # fmt: skip
        props = [*props, avg]
    lines = _read_lines(props, Window(tlp.D2, 1), odds, None)
    rcf.attach(props, lines.rows, {})
    lcf.attach(props, lines.rows, {}, tl.CAL)
    return {(p["run_id"], p["model_name"], p["player_id"]): p for p in props}, lines


def test_end_to_end_unchanged_row_gets_the_line_before_the_covering_run_only(
    tmp_path: Path,
) -> None:
    rows, lines = _fields(tmp_path)
    r1 = rows[("r1", tlp.CTX, 1000)]
    assert r1["is_latest"] and r1["lines_through"] == tlp.TIP1 - timedelta(minutes=60)
    assert r1["book_main_line"] == 11.5  # not 12.5 (after r3), not 13.5 (after tip)
    # a line was found (the old rule gave no_book_line); no grid in the fixture
    assert r1["line_cal_null_reason"] == "no_production_grid"
    cut = {(q["run_id"], q["player_id"]): q["paired_through"] for q in lines.rows}
    assert cut[("r1", 1000)] == r1["lines_through"]  # the cal fields used prop_lines' own cutoff
    # superseded row: its own made_at (T-180) only; the new r3 row: through its own made_at (T-60)
    assert rows[("r1", tlp.CTX, 1001)]["book_main_line"] is None
    assert rows[("r3", tlp.CTX, 1001)]["book_main_line"] == 11.5
    # a game with no later run: unchanged (the T-100 line is after its only run at T-180)
    assert rows[("r4", tlp.CTX, 1000)]["book_main_line"] is None


def test_end_to_end_avg_primary_uses_the_production_run_and_does_not_lower_it(
    tmp_path: Path,
) -> None:
    rows, lines = _fields(tmp_path, add_avg=True)
    prod, avg = rows[("r1", tlp.CTX, 1000)], rows[("r3", AVG, 1000)]
    assert prod["book_main_line"] == avg["book_main_line"] == 11.5
    assert prod["line_cal_null_reason"] == avg["line_cal_null_reason"] == "no_production_grid"
    r1_cut = {
        q["paired_through"] for q in lines.rows if (q["run_id"], q["player_id"]) == ("r1", 1000)
    }
    assert r1_cut == {tlp.TIP1 - timedelta(minutes=60)}  # B1 still holds


# ------------------------------------------------------------------------- frozen consumers

FROZEN_HARNESSES = (  # frozen rules' scorers, plus the replay oracle's closure
    "research.eval.line_cal_live_eval",
    "research.eval.line_cal_live_gate",
    "research.eval.best_price_forward_eval",
    "research.eval.best_price_forward_gate",
    "research.eval.line_calibration_eval",
    "research.eval.teammate_sits_eval",
    "nba.eval.avg_shadow_live",
    "nba.eval.combo_shadow_live",
    "nba.forward.scorecard",
    "nba.daily.__main__",
    "nba.daily.replay_season",
)


def test_frozen_scorers_do_not_import_the_export() -> None:
    """The frozen rules score from the store and the capture (``top_source``, ``line_cal``,
    ``scorecard``), never from export ``line_cal`` / ``rung_cal`` / ``book_main_line``: nothing in
    their import closure is ``nba.export``, so this change cannot alter what they score."""
    code = (
        "import importlib, sys\n"
        f"for m in {FROZEN_HARNESSES!r}: importlib.import_module(m)\n"
        "print(','.join(sorted(m for m in sys.modules if m.startswith('nba.export'))))\n"
    )
    out = subprocess.run(  # noqa: S603 - fixed interpreter and code
        [sys.executable, "-c", code], capture_output=True, text=True, check=True, timeout=120
    )
    assert out.stdout.strip() == ""
