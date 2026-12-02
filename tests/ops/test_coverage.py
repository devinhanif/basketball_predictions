"""nba.ops.coverage on synthetic stores: each check's OK / WARN / FAIL branch and the exit codes."""

from __future__ import annotations

import json
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import duckdb
import polars as pl
import pytest

from nba.ops import coverage as cv

D = date(2026, 10, 20)
TIP = datetime(2026, 10, 20, 23, 0)  # naive UTC = 19:00 ET
HOME, AWAY, OTHER = 1610612737, 1610612738, 1610612739
DUMMY_OPP = 1610612799  # an opponent off the slate, with no box rows of its own
GID = "0022600002"
UTC_TZ = ZoneInfo("UTC")


def _paths(root: Path, day: date = D) -> cv.Paths:
    return cv.Paths.under(root, day)


def _mk(
    root: Path,
    *,
    in_games: bool = True,
    real_tip: bool = True,
    day: date = D,
    tip: datetime = TIP,
    roster_files: bool = True,
) -> cv.Paths:
    p = _paths(root, day)
    for d in (p.schedule_cache, p.schedule_dir, p.rosters, p.ops, p.market_db.parent):
        d.mkdir(parents=True, exist_ok=True)
    (p.schedule_cache / "schedule_2026-27.json").write_text(
        json.dumps([[GID, tip.isoformat(), HOME, AWAY]])
    )
    if real_tip:
        pl.DataFrame(
            {
                "gameId": [GID],
                "gameDateTimeUTC": [f"{tip.isoformat()}Z"],
                "gameDateTimeEst": [f"{(tip - timedelta(hours=4)).isoformat()}Z"],
            }
        ).write_parquet(p.schedule_dir / "live_tips_2026-27.parquet")
    for team, base in ((HOME, 100), (AWAY, 200), (OTHER, 300)) if roster_files else ():
        pl.DataFrame(
            {"team_id": [team] * 14, "player_id": list(range(base, base + 14))}
        ).write_parquet(p.rosters / f"{team}.parquet")
    if not roster_files:
        p.rosters.rmdir()
    n = duckdb.connect(str(p.nba_db))
    n.execute(
        "CREATE TABLE games (game_id VARCHAR, game_date DATE, season INTEGER, home_team INTEGER,"
        " away_team INTEGER, home_pts INTEGER, away_pts INTEGER)"
    )
    if in_games:
        n.execute("INSERT INTO games VALUES (?, ?, 2026, ?, ?, NULL, NULL)", [GID, day, HOME, AWAY])
    n.execute(
        "CREATE TABLE player_availability (player_id INTEGER, as_of TIMESTAMP, game_id VARCHAR,"
        " status VARCHAR)"
    )
    n.execute(
        "CREATE TABLE forward_predictions (run_id VARCHAR, made_at TIMESTAMP, game_id VARCHAR,"
        " tipoff TIMESTAMP, model_name VARCHAR, target VARCHAR, player_id INTEGER)"
    )
    n.execute(
        "CREATE TABLE forward_scores (scored_at TIMESTAMP, game_id VARCHAR, model_name VARCHAR)"
    )
    n.close()
    m = duckdb.connect(str(p.market_db))
    m.execute(
        "CREATE TABLE live_book_odds (game_id VARCHAR, snapshot_kind VARCHAR,"
        " received_at TIMESTAMP,"
        " tipoff TIMESTAMP, commence_time TIMESTAMP, market VARCHAR, player_id INTEGER,"
        " side VARCHAR, point DOUBLE, price_american INTEGER)"
    )
    m.close()
    return p


def _w(p: cv.Paths, sql: str, args: list[object] | None = None) -> None:
    c = duckdb.connect(str(p.nba_db))
    c.execute(sql, args or [])
    c.close()


def _forecast(p: cv.Paths, player: int, made: datetime, model: str = cv.PROPS_MODEL) -> None:
    _w(
        p,
        "INSERT INTO forward_predictions VALUES ('r', ?, ?, ?, ?, 'pts', ?)",
        [made, GID, TIP, model, player],
    )


def _quote(p: cv.Paths, player: int, received: datetime, market: str = "player_points") -> None:
    m = duckdb.connect(str(p.market_db))
    m.execute(
        "INSERT INTO live_book_odds VALUES (?, 'close', ?, ?, ?, ?, ?, 'over', 20.5, -110)",
        [GID, received, TIP, TIP, market, player],
    )
    m.close()


def _by(res: list[cv.Result], prefix: str) -> list[cv.Result]:
    return [r for r in res if r.check.startswith(prefix)]


def _run(p: cv.Paths) -> list[cv.Result]:
    return cv.run(p, log_tz=UTC_TZ, sleep=lambda s: None)


# --- a. schedule


def test_schedule_ok_missing_and_proxy(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    assert _by(_run(p), "schedule")[0].status == cv.OK
    assert _by(_run(p), "tips")[0].status == cv.OK
    p2 = _mk(tmp_path / "b", in_games=False, real_tip=False)
    res = _run(p2)
    assert _by(res, "schedule")[0].status == cv.FAIL
    assert GID in _by(res, "schedule")[0].text
    assert _by(res, "tips")[0].status == cv.WARN


def test_schedule_mismatch_fails(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    _w(p, "UPDATE games SET home_team = ?", [AWAY])
    assert _by(_run(p), "schedule")[0].status == cv.FAIL


def test_no_games_is_ok_and_unreadable_cache_fails(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    r = cv.run(cv.Paths.under(tmp_path, date(2026, 10, 25)), log_tz=UTC_TZ)
    assert [x.status for x in r] == [cv.OK]
    (p.schedule_cache / "schedule_2026-27.json").unlink()
    assert cv.run(p, log_tz=UTC_TZ)[0].status == cv.FAIL


# --- b. roster


def test_roster_files_and_placement(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    _forecast(p, 100, TIP - timedelta(minutes=90))  # home
    _forecast(p, 999, TIP - timedelta(minutes=90))  # in no roster
    res = _run(p)
    assert _by(res, "roster_files")[0].status == cv.OK
    pl_ = _by(res, "roster_placement")[0]
    assert pl_.status == cv.WARN and pl_.data["placed"] == 1 and pl_.data["unknown"] == 1
    _forecast(p, 300, TIP - timedelta(minutes=90))  # rostered on a team not in the game
    assert _by(_run(p), "roster_placement")[0].status == cv.FAIL
    (p.rosters / f"{AWAY}.parquet").unlink()
    assert _by(_run(p), "roster_files")[0].status == cv.FAIL


def test_placement_uses_latest_row_only(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    _forecast(p, 300, TIP - timedelta(minutes=180))  # stale misplacement ...
    _forecast(p, 300, TIP - timedelta(minutes=90))  # ... same key, later row, still misplaced
    assert _by(_run(p), "roster_placement")[0].data["misplaced"] == 1


# --- b2. roster source active for the date (ops/roster_source.sh; 2026-12-02 fix)


def _source_sh(root: Path, through: str) -> None:
    (root / "ops").mkdir(parents=True, exist_ok=True)
    (root / "ops" / "roster_source.sh").write_text(
        "# test copy\n"
        f"ROSTER_OFFICIAL_THROUGH={through}\n"
        "ROSTER=recent\n"
        'if [ "$TODAY_ET" = "$ROSTER_OFFICIAL_THROUGH" ]; then ROSTER=official; fi\n'
    )


def _box(p: cv.Paths, day: date, sizes: dict[int, int], games: int = 10) -> None:
    """``games`` earlier games per team, each played by ``sizes[team]`` players (ids team-based)."""
    c = duckdb.connect(str(p.nba_db))
    c.execute(
        "CREATE TABLE IF NOT EXISTS player_game_stats (game_id VARCHAR, player_id INTEGER,"
        " team_id INTEGER, minutes DOUBLE)"
    )
    for team, n in sizes.items():
        base = {HOME: 100, AWAY: 200, OTHER: 300}[team]
        for k in range(games):
            gid = f"00226{team % 1000:03d}{k:02d}"
            c.execute(
                "INSERT INTO games VALUES (?, ?, 2026, ?, ?, 101, 99)",
                [gid, day - timedelta(days=2 * k + 1), team, DUMMY_OPP],
            )
            for i in range(n):
                c.execute(
                    "INSERT INTO player_game_stats VALUES (?, ?, ?, 20.0)", [gid, base + i, team]
                )
    # a box ON the slate date must never count (as-of: box scores before the date only)
    c.execute("INSERT INTO player_game_stats VALUES (?, 999, ?, 30.0)", [GID, HOME])
    c.close()


def test_active_roster_source_reads_the_script(tmp_path: Path) -> None:
    assert cv.active_roster_source(tmp_path, D)[0] is None
    _source_sh(tmp_path, "2026-11-30")
    assert cv.active_roster_source(tmp_path, date(2026, 11, 30))[0] == "official"
    src, why = cv.active_roster_source(tmp_path, date(2026, 12, 1))
    assert src == "recent" and "2026-11-30" in why


def test_live_roster_source_script_parses() -> None:
    """The real ops/roster_source.sh must stay parseable by the check (else: source unknown)."""
    assert cv.active_roster_source(cv.ROOT, D)[0] in ("official", "recent")


def test_recent_window_matches_forward_config() -> None:
    from nba.props.forward import ForwardConfig

    assert ForwardConfig().roster_window_games == cv.RECENT_WINDOW_GAMES


def test_official_active_and_complete_ok(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    _source_sh(tmp_path, "2026-11-30")
    res = _run(p)
    assert _by(res, "roster_files")[0].status == cv.OK
    assert not _by(res, "roster_recent")


def test_official_active_and_short_fails(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    _source_sh(tmp_path, "2026-11-30")
    pl.DataFrame({"team_id": [AWAY] * 12, "player_id": list(range(200, 212))}).write_parquet(
        p.rosters / f"{AWAY}.parquet"
    )
    r = _by(_run(p), "roster_files")[0]
    assert r.status == cv.FAIL and r.data["short"] == [AWAY]


def test_recent_active_with_box_evidence_ok(tmp_path: Path) -> None:
    p = _mk(tmp_path, roster_files=False)
    _source_sh(tmp_path, "2026-10-19")
    _box(p, D, {HOME: 14, AWAY: 15, OTHER: 14})
    _forecast(p, 100, TIP - timedelta(minutes=90))
    _forecast(p, 300, TIP - timedelta(minutes=90))  # last played for OTHER: misplaced
    res = _run(p)
    assert not _by(res, "roster_files")
    r = _by(res, "roster_recent")[0]
    assert r.status == cv.OK, r.text
    assert r.data["sizes"] == {str(HOME): 14, str(AWAY): 15}  # the slate-day box (999) not counted
    assert "has box rows" in r.text and "not verifiable" not in r.text
    pr = _by(res, "roster_predicted")[0]
    assert pr.status == cv.FAIL and pr.data["outside"] == [(GID, 300)]  # 300 is OTHER's player
    placement = _by(res, "roster_placement")[0]
    assert placement.data["placed"] == 1, placement.text
    assert placement.data["unknown"] == 1  # OTHER is not a slate team: not in the recent map


def test_recent_active_and_input_missing_fails(tmp_path: Path) -> None:
    p = _mk(tmp_path, roster_files=False)
    _source_sh(tmp_path, "2026-10-19")
    _box(p, D, {HOME: 14})  # no box scores at all for AWAY
    res = _run(p)
    r = _by(res, "roster_recent")[0]
    assert r.status == cv.FAIL and r.data["short"] == [AWAY]
    assert cv.exit_code(res) == cv.EXIT_COVERAGE_FAIL


def test_recent_active_thin_team_warns(tmp_path: Path) -> None:
    p = _mk(tmp_path, roster_files=False)
    _source_sh(tmp_path, "2026-10-19")
    _box(p, D, {HOME: 14, AWAY: 11})
    r = _by(_run(p), "roster_recent")[0]
    assert r.status == cv.WARN and r.data["thin"] == [AWAY]


def test_2026_12_02_recent_source_no_longer_fails_for_missing_files(tmp_path: Path) -> None:
    """12-02: ROSTER_OFFICIAL_THROUGH=2026-11-30, no data/rosters/2026-12-02, predict clean; the
    old check said FAIL roster_files 0/22. Now the recent input is checked and is complete."""
    day, tip = date(2026, 12, 2), datetime(2026, 12, 3, 0, 30)  # 19:30 ET on 12-02
    p = _mk(tmp_path, day=day, tip=tip, roster_files=False)
    _source_sh(tmp_path, "2026-11-30")
    _box(p, day, {HOME: 13, AWAY: 16})
    assert not p.rosters.exists()
    res = _run(p)
    assert not _by(res, "roster_files")
    r = _by(res, "roster_recent")[0]
    assert r.status == cv.OK, r.text
    assert "official window ended 2026-11-30" in r.text
    assert not [x for x in res if x.check.startswith("roster") and x.status == cv.FAIL]


# --- b3. fix round 2026-12-02 (adversary M-A, M-B, minors 1-3)


def test_recent_ingest_gap_fails_naming_team_and_game(tmp_path: Path) -> None:
    """M-A: the window slides back over a missing day, so the size stays 14; the latest finished
    game without box rows must FAIL anyway."""
    p = _mk(tmp_path, roster_files=False)
    _source_sh(tmp_path, "2026-10-19")
    _box(p, D, {HOME: 14, AWAY: 14}, games=12)
    _w(p, "INSERT INTO games VALUES ('0022699999', ?, 2026, ?, ?, 110, 100)",
       [D - timedelta(days=1), AWAY, DUMMY_OPP])  # fmt: skip
    r = _by(_run(p), "roster_recent")[0]
    assert r.data["sizes"][str(AWAY)] == 14  # the size alone would say OK
    assert r.status == cv.FAIL and r.data["box_gaps"] == {str(AWAY): "0022699999"}
    assert f"team {AWAY} game 0022699999" in r.text


def test_unfinished_or_preseason_latest_game_is_not_a_gap(tmp_path: Path) -> None:
    p = _mk(tmp_path, roster_files=False)
    _source_sh(tmp_path, "2026-10-19")
    _box(p, D, {HOME: 14, AWAY: 14})
    _w(
        p,
        "INSERT INTO games VALUES ('0022600998', ?, 2026, ?, ?, NULL, NULL)",
        [D - timedelta(days=1), AWAY, DUMMY_OPP],
    )  # fmt: skip  (postponed: no score)
    _w(
        p,
        "INSERT INTO games VALUES ('0012600997', ?, 2026, ?, ?, 90, 80)",
        [D - timedelta(days=1), HOME, DUMMY_OPP],
    )  # fmt: skip  (preseason: no box ingest)
    assert _by(_run(p), "roster_recent")[0].status == cv.OK


def _pretip_log(p: cv.Paths, out_excluded: int) -> None:
    p.log("pretip").write_text(
        f"run abc date={D} slate=1 predicted=1 refused_after_tipoff=0 rows=2 deduped=0 props=2"
        f" injury=ok (x) out_excluded={out_excluded}\nmodels: {{'x': 'y'}}\n"
    )


def test_recent_predicted_subset_ok_with_counts_and_no_run_yet(tmp_path: Path) -> None:
    p = _mk(tmp_path, roster_files=False)
    _source_sh(tmp_path, "2026-10-19")
    _box(p, D, {HOME: 14, AWAY: 14})
    pr = _by(_run(p), "roster_predicted")[0]
    assert pr.status == cv.OK and "no run yet" in pr.text
    _forecast(p, 100, TIP - timedelta(minutes=90))
    _forecast(p, 201, TIP - timedelta(minutes=90))
    _forecast(p, -1, TIP - timedelta(minutes=90))  # the sentinel row is not a player
    _pretip_log(p, 7)
    pr = _by(_run(p), "roster_predicted")[0]
    assert pr.status == cv.OK, pr.text
    assert pr.data["predicted"] == 2 and pr.data["outside"] == [] and pr.data["not_predicted"] == 26
    assert pr.data["out_excluded_log"] == "7" and "log only" in pr.text


def test_recent_predicted_player_outside_the_set_fails(tmp_path: Path) -> None:
    p = _mk(tmp_path, roster_files=False)
    _source_sh(tmp_path, "2026-10-19")
    _box(p, D, {HOME: 14, AWAY: 14})
    _forecast(p, 100, TIP - timedelta(minutes=90))
    _forecast(p, 555, TIP - timedelta(minutes=90))  # never played for either team
    pr = _by(_run(p), "roster_predicted")[0]
    assert pr.status == cv.FAIL and pr.data["outside"] == [(GID, 555)]
    assert cv.exit_code(_run(p)) == cv.EXIT_COVERAGE_FAIL


@pytest.mark.parametrize(
    "line",
    [
        "ROSTER_OFFICIAL_THROUGH=2026-13-01",  # regex-valid, impossible date (minor 1)
        "ROSTER_OFFICIAL_THROUGH=soon",
    ],
)
def test_bad_through_date_falls_back_without_crashing(tmp_path: Path, line: str) -> None:
    p = _mk(tmp_path)
    (tmp_path / "ops").mkdir(exist_ok=True)
    (tmp_path / "ops" / "roster_source.sh").write_text(line + "\n")
    src, why = cv.active_roster_source(tmp_path, D)
    assert src is None and why
    r = _by(_run(p), "roster_files")[0]  # the run completes; the official files are judged
    assert r.status == cv.OK and "source unknown" in r.text


def _shell_value(script: Path) -> str:
    """What ops/roster_source.sh itself resolves the variable to (sourced by sh)."""
    import subprocess

    out = subprocess.run(
        ["sh", "-c", f'TODAY_ET=2000-01-01; . "{script}"; printf %s "$ROSTER_OFFICIAL_THROUGH"'],
        capture_output=True, text=True, check=True,
    )  # fmt: skip
    return out.stdout


@pytest.mark.parametrize(
    "line",
    [
        "ROSTER_OFFICIAL_THROUGH=2026-11-30",
        'ROSTER_OFFICIAL_THROUGH="2026-11-30"',
        "ROSTER_OFFICIAL_THROUGH='2026-11-30'",
        "ROSTER_OFFICIAL_THROUGH=2026-11-30  # extended by Devin",
        'ROSTER_OFFICIAL_THROUGH="2026-11-30" # quoted and commented',
    ],
)
def test_through_parses_what_the_shell_accepts(tmp_path: Path, line: str) -> None:
    """Minor 2: the check reads the same value the sourced script sets."""
    (tmp_path / "ops").mkdir()
    script = tmp_path / "ops" / "roster_source.sh"
    script.write_text(f"# header\n{line}\nROSTER=recent\n")
    assert _shell_value(script) == "2026-11-30"
    assert cv.active_roster_source(tmp_path, date(2026, 12, 1)) == (
        "recent",
        "official window ended 2026-11-30",
    )
    assert cv.active_roster_source(tmp_path, date(2026, 11, 30))[0] == "official"


def test_real_script_value_matches_the_shell() -> None:
    real = cv.ROOT / "ops" / "roster_source.sh"
    src, why = cv.active_roster_source(cv.ROOT, D)
    assert src is not None and _shell_value(real) in why


def test_recent_rosters_equals_predicts_candidate_roster(tmp_path: Path) -> None:
    """Minor 3: the check's SQL and nba.props.forward._candidate_roster agree on one fixture with a
    DNP (minutes 0), a traded player and a box on the slate date (history only)."""
    from nba.props.forward import _candidate_roster

    p = _mk(tmp_path, roster_files=False)
    _box(p, D, {HOME: 14, AWAY: 14, OTHER: 14})
    c = duckdb.connect(str(p.nba_db))
    c.execute("INSERT INTO player_game_stats VALUES ('0022673700', 777, ?, 0.0)", [HOME])  # DNP
    # traded: 300 last played (later date) for AWAY, so he leaves OTHER's set
    c.execute("INSERT INTO games VALUES ('0022699888', ?, 2026, ?, ?, 99, 98)",
              [D - timedelta(days=1), AWAY, DUMMY_OPP])  # fmt: skip
    for pid in [300, *range(200, 214)]:
        c.execute("INSERT INTO player_game_stats VALUES ('0022699888', ?, ?, 12.0)", [pid, AWAY])
    c.close()
    teams = [HOME, AWAY, OTHER]
    ro = duckdb.connect(str(p.nba_db), read_only=True)
    mine = cv.recent_rosters(ro, teams, D)
    ro.close()
    sc = duckdb.connect()  # predict's scratch: history strictly before the date
    sc.execute(f"ATTACH '{p.nba_db}' AS src (READ_ONLY)")
    sc.execute("CREATE TABLE games AS SELECT * FROM src.games WHERE game_date < ?", [D])
    sc.execute(
        "CREATE TABLE player_game_stats AS SELECT s.* FROM src.player_game_stats s"
        " JOIN games USING (game_id)"
    )
    theirs = _candidate_roster(sc, teams, set(), cv.RECENT_WINDOW_GAMES)
    sc.close()
    want: dict[int, set[int]] = {}
    for r in theirs.iter_rows(named=True):
        want.setdefault(int(r["team_id"]), set()).add(int(r["player_id"]))
    assert mine == want
    assert 777 not in mine[HOME] and 300 in mine[AWAY] and 300 not in mine[OTHER]


# --- c. injury + pretip run line


def test_injury_branches(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    assert _by(_run(p), "injury")[0].status == cv.FAIL  # no rows
    tip_et = datetime(2026, 10, 20, 19, 0)
    _w(
        p,
        "INSERT INTO player_availability VALUES (1, ?, ?, 'out')",
        [tip_et - timedelta(minutes=45), GID],
    )
    r = _by(_run(p), "injury")[0]
    assert r.status == cv.WARN
    _w(
        p,
        "INSERT INTO player_availability VALUES (2, ?, ?, 'out')",
        [tip_et - timedelta(minutes=75), GID],
    )
    _w(
        p,
        "INSERT INTO player_availability VALUES (3, ?, ?, 'available')",
        [tip_et - timedelta(minutes=75), GID],
    )
    r = _by(_run(p), "injury")[0]
    assert r.status == cv.OK and r.data["out"] == 1 and round(r.data["minutes_before_tip"]) == 75


PRETIP = """[2026-10-20 12:20:00] start predict
run abc123 date=2026-10-20 slate=1 predicted=1 rows=4 deduped=734 injury=ok (2026-10-20T13:45:00.1)
models: {'roster_source': 'official rosters for 30/30 teams; cap', 'x': 'y'}
"""


def test_pretip_run_line_parsed(tmp_path: Path) -> None:
    runs = cv.parse_pretip_runs(PRETIP)
    assert runs[0]["deduped"] == 734 and runs[0]["injury"] == "ok"
    assert runs[0]["roster_source"].startswith("official rosters for 30/30")
    p = _mk(tmp_path)
    p.log("pretip").write_text(PRETIP)
    res = _run(p)
    assert _by(res, "pretip_run")[0].status == cv.OK
    assert _by(res, "deduped")[0].data["deduped"] == 734
    p.log("pretip").write_text(
        PRETIP.replace("official rosters for 30/30 teams; cap", "official FAILED -> recent")
    )
    assert _by(_run(p), "pretip_run")[0].status == cv.WARN


# --- d. lines and pairing


def test_pairing_branches(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    assert _by(_run(p), "lines")[0].status == cv.WARN  # no snapshots
    q = TIP - timedelta(minutes=60)
    for pid in (100, 101, 102, 103, 104):
        _quote(p, pid, q)
    _quote(p, 100, q, market="player_points_alternate")  # alt ladder is not a main line
    for pid in (100, 101, 102, 103, 104):  # forecasts BEFORE the quote: nothing pairs
        _forecast(p, pid, q - timedelta(minutes=5))
    res = _run(p)
    assert _by(res, "lines")[0].status == cv.OK
    assert _by(res, "pairing")[0].status == cv.FAIL and _by(res, "pairing")[0].data["paired"] == 0
    for pid in (100, 101, 102):  # a later forecast pairs three of five
        _forecast(p, pid, q + timedelta(minutes=5))
    r = _by(_run(p), "pairing")[0]
    assert r.status == cv.WARN and r.data["paired"] == 3 and r.data["quoted"] == 5
    for pid in (103, 104):
        _forecast(p, pid, q + timedelta(minutes=5))
    assert _by(_run(p), "pairing")[0].status == cv.OK


def _stamp(p: cv.Paths, made: datetime, model: str = cv.PROPS_MODEL) -> None:
    c = duckdb.connect(str(p.nba_db))
    c.execute(
        "CREATE TABLE IF NOT EXISTS forward_model_stamps"
        " (run_id VARCHAR, model_name VARCHAR, made_at TIMESTAMP)"
    )
    c.execute("INSERT INTO forward_model_stamps VALUES ('s', ?, ?)", [model, made])
    c.close()


def test_deduped_forecast_pairs_against_the_last_confirming_run(tmp_path: Path) -> None:
    # 2026-10-26 slate: ONE stored write at 12:00Z, lines only from T-90, later pretip runs wrote
    # (write-on-change) but stamped forward_model_stamps. Before the fix: 0 of N paired -> FAIL.
    p = _mk(tmp_path)
    first_line = TIP - timedelta(minutes=63)
    for pid in range(100, 153):
        _forecast(p, pid, TIP.replace(hour=12))
        _quote(p, pid, first_line)
    r = _by(_run(p), "pairing")[0]
    assert (
        r.status == cv.FAIL and r.data["paired"] == 0
    )  # no stamps: the old behaviour is the fallback
    _stamp(p, first_line + timedelta(minutes=2))  # a pretip run after the first quote re-confirmed
    r = _by(_run(p), "pairing")[0]
    assert r.status == cv.OK and r.data["paired"] == 53 and r.data["quoted"] == 53
    assert r.data["paired_stored_made_at"] == 0


def test_confirming_run_must_be_before_tip_and_the_props_model(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    _forecast(p, 100, TIP.replace(hour=12))
    _quote(p, 100, TIP - timedelta(minutes=60))
    _stamp(
        p, TIP - timedelta(minutes=30), model="rung0_mov_elo"
    )  # another model's run: not a confirmation
    _stamp(p, TIP + timedelta(minutes=5))  # after tip: never a confirmation
    assert _by(_run(p), "pairing")[0].data["paired"] == 0
    _stamp(p, TIP - timedelta(minutes=30))
    assert _by(_run(p), "pairing")[0].data["paired"] == 1


def test_a_run_before_the_first_quote_does_not_pair(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    _forecast(p, 100, TIP.replace(hour=12))
    _quote(p, 100, TIP - timedelta(minutes=60))
    _stamp(p, TIP - timedelta(minutes=90))
    assert _by(_run(p), "pairing")[0].data["paired"] == 0


def test_quotes_after_tip_do_not_count(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    _quote(p, 100, TIP + timedelta(minutes=1))
    _forecast(p, 100, TIP - timedelta(minutes=30))
    r = _by(_run(p), "pairing")[0]
    assert r.data["quoted"] == 0


# --- e. forecasts


def test_forecast_timing(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    assert _by(_run(p), "forecasts")[0].status == cv.FAIL  # none at all
    _forecast(p, 100, TIP - timedelta(minutes=80))
    r = _by(_run(p), "forecasts")[0]
    assert r.status == cv.OK and round(r.data["minutes_before_tip"]) == 80
    _forecast(p, 101, TIP + timedelta(minutes=2))
    assert _by(_run(p), "forecasts")[0].status == cv.FAIL


# --- f. jobs


def _startlines(times: list[str]) -> str:
    return "".join(f"[2026-10-20 {t}] start predict\n" for t in times)


def test_pretip_gap_detection(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    p.log("pretip").write_text(_startlines(["19:20:00", "19:50:00", "20:20:00"]))
    assert _by(_run(p), "jobs_pretip")[0].status == cv.OK
    p.log("pretip").write_text(_startlines(["19:20:00", "20:20:00", "20:50:00"]))
    r = _by(_run(p), "jobs_pretip")[0]
    assert r.status == cv.FAIL and "did not run" in r.text and len(r.data["gaps"]) == 1


def test_alerts_and_other_logs(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    p.log("pretip").write_text(
        _startlines(["15:20:00"]) + "[2026-10-20 15:21:00] ALERT: predict failed (rc=5)\n"
    )
    p.log("lineups").write_text("[2026-10-20 15:00:00] run-t30 rc=0\n")
    p.log("app_export").write_text(
        "[2026-10-20 15:00:00] start export for x\n[2026-10-20 15:01:00] skipped (1)\n"
    )
    res = _run(p)
    a = _by(res, "alerts")[0]
    assert a.status == cv.WARN and "predict failed (rc=5)" in a.text
    assert _by(res, "jobs_lineups")[0].data["ticks"] == 1
    assert _by(res, "jobs_app_export")[0].data == {"starts": 1, "skipped": 1}
    assert _by(_run(_mk(tmp_path / "z")), "alerts")[0].status == cv.OK


def test_alert_echo_does_not_feed_back(tmp_path: Path) -> None:
    """The job script appends the check's output to the pretip log. Echoed ALERT lines must not
    count as new alerts (2026-10-21..23: the log doubled per run to 9.9 GB, then OOM)."""
    p = _mk(tmp_path)
    p.log("pretip").write_text(
        _startlines(["15:20:00"]) + "[2026-10-20 15:21:00] ALERT: predict failed (rc=5)\n"
    )
    counts = []
    for _ in range(3):
        res = _run(p)
        a = _by(res, "alerts")[0]
        counts.append(len(a.data["alerts"]))
        with p.log("pretip").open("a") as f:  # what `step coverage` does with the printed report
            f.write(a.text.replace("\n    ", "\n    pretip_x.log: ") + "\n")
    assert counts == [1, 1, 1]
    assert len(_by(_run(p), "alerts")[0].data["alerts"]) == 1


def test_alert_list_is_capped(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    p.log("pretip").write_text(
        _startlines(["15:20:00"])
        + "".join(f"[2026-10-20 15:{m:02d}:00] ALERT: x{m}\n" for m in range(60))
    )
    a = _by(_run(p), "alerts")[0]
    assert len(a.data["alerts"]) == 60 and "... 10 more" in a.text


# --- g. scoring


def test_scoring_before_final(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    assert _by(_run(p), "scoring")[0].status == cv.OK
    _w(p, "INSERT INTO forward_scores VALUES (?, ?, 'm')", [TIP + timedelta(hours=5), GID])
    assert _by(_run(p), "scoring")[0].status == cv.OK
    _w(p, "INSERT INTO forward_scores VALUES (?, ?, 'early')", [TIP + timedelta(hours=1), GID])
    r = _by(_run(p), "scoring")[0]
    assert r.status == cv.FAIL and "early" in r.text


# --- driver


def test_exit_codes_and_json(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    p = _mk(tmp_path)
    _forecast(p, 100, TIP - timedelta(minutes=80))
    tip_et = datetime(2026, 10, 20, 19, 0)
    _w(
        p,
        "INSERT INTO player_availability VALUES (2, ?, ?, 'out')",
        [tip_et - timedelta(minutes=75), GID],
    )
    assert cv.main(["--date", "2026-10-20", "--root", str(tmp_path), "--log-tz", "UTC"]) == 0
    out = capsys.readouterr().out
    assert out.startswith("== coverage 2026-10-20 (") and "FAIL" not in out
    _w(p, "INSERT INTO forward_scores VALUES (?, ?, 'early')", [TIP + timedelta(hours=1), GID])
    assert (
        cv.main(["--date", "2026-10-20", "--root", str(tmp_path), "--json", "--log-tz", "UTC"]) == 3
    )
    doc = json.loads(capsys.readouterr().out)
    assert doc["exit"] == 3 and any(c["status"] == "FAIL" for c in doc["checks"])


def test_lock_retry_then_gives_up(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[float] = []

    def boom(*a: object, **k: object) -> None:
        raise duckdb.IOException("Could not set lock on file")

    monkeypatch.setattr(cv.duckdb, "connect", boom)
    with pytest.raises(duckdb.IOException):
        cv.connect_ro(tmp_path / "x.duckdb", sleep=calls.append, retry_s=30, max_s=90)
    assert calls == [30, 30, 30]


def test_stamp_from_an_earlier_et_day_does_not_confirm(tmp_path: Path) -> None:
    p = _mk(tmp_path)
    # TIP 23:00Z 10-20 = 19:00 ET 10-20, whose ET day starts 04:00Z. Quote 02:00Z, a 03:30Z stamp
    # (previous ET day, after the quote, before tip) must not confirm; a 22:00Z stamp does.
    _forecast(p, 100, datetime(2026, 10, 20, 1, 0))
    _quote(p, 100, datetime(2026, 10, 20, 2, 0))
    _stamp(p, datetime(2026, 10, 20, 3, 30))
    assert _by(_run(p), "pairing")[0].data["paired"] == 0
    _stamp(p, datetime(2026, 10, 20, 22, 0))
    assert _by(_run(p), "pairing")[0].data["paired"] == 1
