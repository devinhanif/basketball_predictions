"""Build ``export.duckdb`` + ``parlay_of_day.json`` + ``manifest.json`` from ``nba.duckdb``.

Source is opened ``read_only=True`` (``reader.open_read_only``); the only files written are in the
output directory, each to a temp name in the same directory and then ``os.replace``d, the manifest
last. A failed build leaves yesterday's files untouched and removes its temp files.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import logging
import os
import subprocess
import time
from collections.abc import Callable, Iterable, Mapping, Sequence
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import duckdb

from nba.export import (
    game_lines,
    guard,
    line_cal_fields,
    reader,
    rung_cal_fields,
    sits_schema,
    team_factors,
)
from nba.export.parlay import parlay_of_day

SCHEMA_VERSION = 2  # additive changes keep 2: the app refuses unknown versions
BEST_MODEL_SCHEMA = 1  # meta best_model_schema: prop_grids primary/bundle columns + p_play table
DB_NAME = "export.duckdb"
PARLAY_NAME = "parlay_of_day.json"
MANIFEST_NAME = "manifest.json"
REPO_ROOT = Path(__file__).resolve().parents[2]

#: table -> ordered (column, DuckDB type): the schema the app reads (docs/APP_ARCHITECTURE.md).
TABLES: dict[str, list[tuple[str, str]]] = {
    "meta": [("key", "VARCHAR"), ("value", "VARCHAR")],
    "games": [
        ("game_id", "VARCHAR"),
        ("season", "INTEGER"),
        ("game_date", "DATE"),
        ("tipoff", "TIMESTAMP"),
        ("home_team", "INTEGER"),
        ("away_team", "INTEGER"),
        ("final", "BOOLEAN"),
        ("home_pts", "INTEGER"),
        ("away_pts", "INTEGER"),
    ],
    "win_probs": [
        ("run_id", "VARCHAR"),
        ("made_at", "TIMESTAMP"),
        ("game_id", "VARCHAR"),
        ("tipoff", "TIMESTAMP"),
        ("lead_minutes", "DOUBLE"),
        ("model_name", "VARCHAR"),
        ("version", "VARCHAR"),
        ("p_home", "DOUBLE"),
        ("home_team", "INTEGER"),
        ("away_team", "INTEGER"),
        ("is_primary", "BOOLEAN"),
        ("fallback_reason", "VARCHAR"),
        ("is_latest", "BOOLEAN"),
        ("comparison_only", "BOOLEAN"),
        ("stamp_weights_sha256", "VARCHAR"),
        ("stamp_weights_scope", "VARCHAR"),
        ("stamp_data_version", "VARCHAR"),
        ("stamp_fit_through", "DATE"),
        ("stamp_n_train", "BIGINT"),
        ("stamp_git_sha", "VARCHAR"),
        ("stamp_git_dirty", "BOOLEAN"),
        ("stamp_stamped_at", "TIMESTAMP"),
        ("prediction_json", "VARCHAR"),
    ],
    "prop_grids": [
        ("run_id", "VARCHAR"),
        ("made_at", "TIMESTAMP"),
        ("game_id", "VARCHAR"),
        ("tipoff", "TIMESTAMP"),
        ("lead_minutes", "DOUBLE"),
        ("model_name", "VARCHAR"),
        ("version", "VARCHAR"),
        ("stat", "VARCHAR"),
        ("player_id", "INTEGER"),
        ("team_id", "INTEGER"),
        ("team_source", "VARCHAR"),
        ("mean", "DOUBLE"),
        ("std", "DOUBLE"),
        ("p_play", "DOUBLE"),
        ("proj_minutes", "DOUBLE"),
        ("q10", "DOUBLE"),
        ("q50", "DOUBLE"),
        ("q90", "DOUBLE"),
        ("q_grid", "DOUBLE[]"),
        ("p_ge", "VARCHAR"),
        ("p_ge_full_counts", "BIGINT[]"),
        ("p_ge_full_n", "BIGINT"),
        ("is_latest", "BOOLEAN"),
        ("comparison_only", "BOOLEAN"),
        ("stamp_weights_sha256", "VARCHAR"),
        ("stamp_weights_scope", "VARCHAR"),
        ("stamp_data_version", "VARCHAR"),
        ("stamp_fit_through", "DATE"),
        ("stamp_n_train", "BIGINT"),
        ("stamp_git_sha", "VARCHAR"),
        ("stamp_git_dirty", "BOOLEAN"),
        ("stamp_stamped_at", "TIMESTAMP"),
        ("prediction_json", "VARCHAR"),
        # best_model_schema 1 (DECISIONS 2026-10-14 21:30): which row the app shows
        ("source_table", "VARCHAR"),
        ("is_primary", "BOOLEAN"),
        ("primary_source", "VARCHAR"),
        ("primary_detail", "VARCHAR"),
        ("bundle_id", "VARCHAR"),
        ("bundle_made_at", "TIMESTAMP"),
        ("bundle_month", "VARCHAR"),
        ("freshness", "VARCHAR"),
        ("freshness_reason", "VARCHAR"),
        ("p_play_primary", "DOUBLE"),
        ("p_play_source", "VARCHAR"),
        ("lines_run_id", "VARCHAR"),  # run_id whose prop_lines belong to this row
        # docs/contracts/rung_cal_export_v1.md: optional display fields, NULL when not exact
        ("book_main_line", "DOUBLE"),  # newest pre-tip two-sided DraftKings main line
        ("rung_cal", "VARCHAR"),  # JSON {book, main_line, price_at, map_*, lines[]} or NULL
        # docs/contracts/line_cal_export_v1.md: frozen LINE_CALIBRATION P(over) at the DK main line
        ("line_cal", "VARCHAR"),  # JSON {book, main_line, price_at, p_over_*, map*} or NULL
        ("line_cal_null_reason", "VARCHAR"),  # why line_cal is NULL (fixed list), else NULL
    ],
    "p_play": [
        ("game_id", "VARCHAR"),
        ("player_id", "INTEGER"),
        ("team_id", "INTEGER"),
        ("run_id", "VARCHAR"),
        ("made_at", "TIMESTAMP"),
        ("tipoff", "TIMESTAMP"),
        ("lead_minutes", "DOUBLE"),
        ("p_play_primary", "DOUBLE"),
        ("p_play_source", "VARCHAR"),
        ("p_play_detail", "VARCHAR"),
        ("p_play_r", "DOUBLE"),
        ("p_play_prod", "DOUBLE"),
        ("model_version", "VARCHAR"),
        ("proj_minutes", "DOUBLE"),
        ("r_train_through", "DATE"),
        ("r_n_train", "INTEGER"),
    ],
    "model_stamps": [
        ("run_id", "VARCHAR"),
        ("model_name", "VARCHAR"),
        ("version", "VARCHAR"),
        ("made_at", "TIMESTAMP"),
        ("weights_sha256", "VARCHAR"),
        ("weights_scope", "VARCHAR"),
        ("data_version", "VARCHAR"),
        ("fit_through", "DATE"),
        ("n_train", "BIGINT"),
        ("git_sha", "VARCHAR"),
        ("git_dirty", "BOOLEAN"),
        ("stamped_at", "TIMESTAMP"),
    ],
    "settled_scores": [
        ("scored_at", "TIMESTAMP"),
        ("game_id", "VARCHAR"),
        ("game_date", "DATE"),
        ("season", "INTEGER"),
        ("model_name", "VARCHAR"),
        ("version", "VARCHAR"),
        ("target", "VARCHAR"),
        ("player_id", "INTEGER"),
        ("made_at", "TIMESTAMP"),
        ("y", "DOUBLE"),
        ("pred", "DOUBLE"),
        ("log_loss", "DOUBLE"),
        ("brier", "DOUBLE"),
        ("crps", "DOUBLE"),
        ("status", "VARCHAR"),
    ],
    "box_scores": [
        ("game_id", "VARCHAR"),
        ("player_id", "INTEGER"),
        ("team_id", "INTEGER"),
        ("minutes", "DOUBLE"),
        ("starter", "BOOLEAN"),
        ("pts", "INTEGER"),
        ("reb", "INTEGER"),
        ("ast", "INTEGER"),
        ("fg3m", "INTEGER"),
        ("stl", "INTEGER"),
        ("blk", "INTEGER"),
        ("tov", "INTEGER"),
        ("game_date", "DATE"),
        ("season", "INTEGER"),
    ],
    "prop_lines": [
        ("run_id", "VARCHAR"),
        ("made_at", "TIMESTAMP"),
        ("paired_through", "TIMESTAMP"),  # quotes received <= this and < tip (>= made_at)
        ("game_id", "VARCHAR"),
        ("player_id", "INTEGER"),
        ("stat", "VARCHAR"),
        ("book", "VARCHAR"),
        ("market", "VARCHAR"),
        ("is_alternate", "BOOLEAN"),
        ("line", "DOUBLE"),
        ("side", "VARCHAR"),
        ("price_american", "INTEGER"),
        ("implied_prob_raw", "DOUBLE"),
        ("snapshot_ts", "TIMESTAMP"),
        ("snapshot_kind", "VARCHAR"),
        ("last_update", "TIMESTAMP"),
        ("minutes_before_tip", "DOUBLE"),
        ("unusable", "BOOLEAN"),
        ("unusable_reason", "VARCHAR"),
    ],
    "injury_report": [
        ("game_id", "VARCHAR"),
        ("report_as_of_et", "TIMESTAMP"),
        ("player_id", "INTEGER"),
        ("team_id", "INTEGER"),
        ("status", "VARCHAR"),
        ("reason", "VARCHAR"),
    ],
    # docs/contracts/teammate_sits_v1.md: "if a teammate sits"; empty = absent (manifest says why)
    "teammate_sits": list(sits_schema.COLUMNS),
    "players": [("player_id", "INTEGER"), ("full_name", "VARCHAR")],
    "teams": [("team_id", "INTEGER"), ("abbr", "VARCHAR"), ("full_name", "VARCHAR")],
    # docs/contracts/game_lines_export_v1.md: team-market quotes (additive; empty = absent)
    "game_lines": list(game_lines.COLUMNS),
    # docs/contracts/team_game_factors_export_v1.md: four factors and pace (additive)
    "team_game_factors": list(team_factors.COLUMNS),
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def git_info(repo: Path = REPO_ROOT) -> dict[str, Any]:
    """HEAD sha and dirty flag from the local repo (no network); Nones if git is unavailable."""
    try:
        sha = subprocess.run(
            ["git", "rev-parse", "HEAD"], cwd=repo, capture_output=True, text=True, check=True
        ).stdout.strip()
        dirty = bool(
            subprocess.run(
                ["git", "status", "--porcelain", "--untracked-files=no"],
                cwd=repo, capture_output=True, text=True, check=True,
            ).stdout.strip()
        )  # fmt: skip
        return {"git_sha": sha, "git_dirty": dirty}
    except (OSError, subprocess.CalledProcessError):
        return {"git_sha": None, "git_dirty": None}


def data_version() -> str | None:
    """Newest manifest's data_version, read from disk (no recompute)."""
    try:
        from nba.datamanifest.manifest import latest_data_version

        return latest_data_version()
    except Exception:
        return None


def _ids(rows: Iterable[dict[str, Any]], *keys: str) -> set[int]:
    return {int(r[k]) for r in rows for k in keys if r.get(k) is not None}


def _names(
    player_ids: set[int],
    team_ids: set[int],
    fallback: dict[int, str] | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Static nba_api lists, then local rosters/lineups/official list (no network); an id no
    source holds keeps the 'Player <id>' form. ``fallback`` overrides the local lookup."""
    from nba.explain import local_names, names

    if fallback is None:
        try:
            fallback = local_names.load_local_names().names
        except Exception as exc:  # names are cosmetic: the export never fails on them
            logging.getLogger(__name__).warning("local name fallback unavailable: %s", exc)
            fallback = {}
    players = [
        {"player_id": p, "full_name": names.player_name(p, fallback)} for p in sorted(player_ids)
    ]
    teams = [
        {"team_id": t, "abbr": names.team_abbr(t), "full_name": names.team_name(t)}
        for t in sorted(team_ids)
    ]
    return players, teams


def _insert(con: duckdb.DuckDBPyConnection, table: str, rows: Sequence[dict[str, Any]]) -> int:
    """Insert in row order. Bulk via an Arrow table (2026-11-10: executemany took ~10 min for 735k
    prop_lines rows and timed the app export out); falls back to executemany if Arrow cannot
    represent a column (mixed types), so the result is the same either way."""
    cols = [c for c, _ in TABLES[table]]
    if not rows:
        return 0
    quoted = ",".join(f'"{c}"' for c in cols)
    try:
        import pyarrow as pa

        data = pa.table({f"c{i}": [_cell(r.get(c)) for r in rows] for i, c in enumerate(cols)})
        con.register("_export_rows", data)
        try:
            src = ",".join(f"c{i}" for i in range(len(cols)))
            con.execute(f'INSERT INTO "{table}" ({quoted}) SELECT {src} FROM _export_rows')
        finally:
            con.unregister("_export_rows")
    except Exception as exc:  # noqa: BLE001 - any bulk failure: the row-by-row path below
        log = logging.getLogger(__name__)
        log.info("bulk insert of %s fell back (%s)", table, type(exc).__name__)
        # INSERT ... SELECT is one statement (all or nothing); the table is new, so it is empty here
        q = ",".join("?" for _ in cols)
        con.executemany(
            f'INSERT INTO "{table}" ({quoted}) VALUES ({q})',
            [[_cell(r.get(c)) for c in cols] for r in rows],
        )
    return len(rows)


def _merge_box(now: list[dict[str, Any]], history: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Season-to-date actuals plus each slate player's earlier games, one row per (game, player)."""
    seen = {(r["game_id"], r["player_id"]) for r in now}
    merged = now + [r for r in history if (r["game_id"], r["player_id"]) not in seen]
    merged.sort(key=lambda r: (r["game_date"], r["game_id"], r["player_id"]))
    return merged


def _cell(v: Any) -> Any:
    return json.dumps(v, sort_keys=True) if isinstance(v, dict) else v


def _write_json_atomic(path: Path, obj: Any) -> None:
    tmp = path.with_name(f".{path.name}.tmp.{os.getpid()}")
    try:
        tmp.write_text(json.dumps(obj, indent=1, sort_keys=True, default=str) + "\n")
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def _write_text_atomic(path: Path, text: str) -> None:
    tmp = path.with_name(f".{path.name}.tmp.{os.getpid()}")
    try:
        tmp.write_text(text)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def _read_lines(
    props: list[dict[str, Any]],
    window: reader.Window,
    odds_db: Path | None,
    odds_con: duckdb.DuckDBPyConnection | None,
) -> reader.LinesBundle:
    """Quotes for ``props`` from the capture store, read-only, each latest row paired through the
    newest covering pretip run (``prop_lines``; docs/DESIGN_EXPORT_LINE_PAIRING.md). The same rows
    feed ``rung_cal`` / ``line_cal``, which cut at each run's ``paired_through``. A missing store
    or table, or a lock that outlasts the retry, yields no rows and a status the manifest
    carries; the export itself never fails on the capture's file."""
    if odds_con is not None:
        quotes = reader.fetch_quotes(odds_con, props, window)
    elif odds_db is None:
        return reader.LinesBundle([], 0, "not_requested")
    else:
        try:
            con = reader.open_odds_read_only(odds_db)
        except duckdb.IOException as exc:
            from nba.db.connect import is_lock_error

            if not is_lock_error(exc):
                raise
            return reader.LinesBundle([], 0, "locked")
        try:  # hold the capture store only for the one filtered read, never for the pairing
            quotes = reader.fetch_quotes(con, props, window)
        finally:
            if con is not None:
                con.close()
    return reader.pair_quotes(props, quotes)


def _primary_counts(props: list[dict[str, Any]]) -> dict[str, int]:
    """How many primary prop rows came from each source (avg / fallback_* / postseason)."""
    out: dict[str, int] = {}
    for p in props:
        if p.get("is_primary"):
            out[str(p["primary_source"])] = out.get(str(p["primary_source"]), 0) + 1
    return dict(sorted(out.items()))


def _sits_stage(
    src: duckdb.DuckDBPyConnection,
    day: date,
    fwd: reader.ForwardBundle,
    teams_of: Mapping[tuple[str, int], tuple[Any, Any]],
    report: list[dict[str, Any]],
    made_at: datetime,
    model_root: Path | None,
    budget_s: float,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Scenario rows and the manifest block. EVERYTHING here, including the import of the scenario
    code (lightgbm stack), sits inside one guard: this step can never fail the export."""
    t0 = time.monotonic()
    try:
        if model_root is None:
            return [], sits_schema.absent_info("disabled")
        from nba.export import teammate_sits

        props = [
            dict(p, team_id=teams_of.get((p["game_id"], p["player_id"]), (None, None))[0])
            for p in fwd.prop_grids
        ]
        res = teammate_sits.compute(
            src, day, fwd.games, props, fwd.p_play, report, made_at,
            model_root=model_root, budget_s=budget_s,
        )  # fmt: skip
        return res.rows, res.info
    except Exception as exc:
        logging.getLogger(__name__).warning(
            "teammate_sits skipped: %s: %s", type(exc).__name__, exc
        )
        return [], sits_schema.absent_info(
            f"error:{type(exc).__name__}", time.monotonic() - t0, detail=str(exc)[:200]
        )


def _history_stage(
    src: duckdb.DuckDBPyConnection, day: date
) -> tuple[list[tuple[Any, ...]] | None, str]:
    """Live-season games before ``day`` for the game model's total feature; None on any problem (the
    scripts step then falls back to the league mean and says so)."""
    try:
        from nba.export import combo_stage

        rows = combo_stage.history_rows(src, day, guard.LIVE_SEASON)
        return rows, "ok" if rows else "empty"
    except Exception as exc:
        logging.getLogger(__name__).warning(
            "scripts history skipped: %s: %s", type(exc).__name__, exc
        )
        return None, f"error:{type(exc).__name__}"


def _scripts_stage(
    out_dir: Path,
    day: date,
    fwd: reader.ForwardBundle,
    sits_rows: list[dict[str, Any]],
    hist: list[tuple[Any, ...]] | None,
    players: list[dict[str, Any]],
    teams: list[dict[str, Any]],
    made_at: datetime,
    git_sha: str | None,
    kalshi_db: Path | None,
    paper_db: Path | None,
    game_model: Path | None = None,
    hist_status: str = "ok",
    box_rows: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Write ``combo_<day>.json`` and ``game_scripts_<day>.json`` (contracts/game_scripts_v1.md)
    and return the manifest block. EVERYTHING here sits inside one guard: this step can never
    fail the export. Files go to temp names and ``os.replace``; a failure leaves earlier files."""
    t0 = time.monotonic()
    try:
        from nba.export import combo_stage as cs

        names = {int(p["player_id"]): str(p["full_name"]) for p in players}
        abbr = {int(t["team_id"]): str(t["abbr"]) for t in teams}
        asks: dict[Any, Any] = {}
        ask_info: dict[str, Any] = {"status": "not_requested"}
        cfg = track = None
        if kalshi_db is not None and Path(kalshi_db).exists():
            try:
                from nba.parlay.config import load_config
                from nba.parlay.kalshi_map import load_team_abbr

                asks, left = cs.ask_index(
                    cs.read_markets(Path(kalshi_db)),
                    load_team_abbr(),
                    day,
                    fwd.games,
                    fwd.prop_grids,
                    made_at,
                )
                cfg, track = load_config(), cs.load_track(paper_db)
                ask_info = {"status": "ok", "n_asks": len(asks), "left_out": left,
                            "n_settled_track": int(track.n_settled)}  # fmt: skip
            except Exception as exc:
                asks, cfg, track = {}, None, None
                ask_info = {"status": f"error:{type(exc).__name__}", "detail": str(exc)[:200]}
        res = cs.build(
            day, fwd.games, fwd.win_probs, fwd.prop_grids, fwd.p_play, sits_rows, hist or [],
            names, abbr, made_at=made_at, code_version=git_sha, asks=asks, cfg=cfg, track=track,
            game_model_path=game_model, box_rows=box_rows, asof=made_at,
        )  # fmt: skip
        if res.combo is None or res.scripts is None:
            return {
                **res.info,
                "markets": ask_info,
                "history": hist_status,
                "seconds": round(time.monotonic() - t0, 2),
            }
        files: dict[str, Any] = {}
        temps: list[tuple[Path, Path]] = []
        try:
            for name, obj in ((f"combo_{day.isoformat()}.json", res.combo),
                              (f"game_scripts_{day.isoformat()}.json", res.scripts)):  # fmt: skip
                text = cs.dumps(obj)
                tmp = out_dir / f".{name}.tmp.{os.getpid()}"
                tmp.write_text(text + "\n")
                temps.append((tmp, out_dir / name))
                raw = text.encode()
                files[name] = {
                    "bytes": len(raw) + 1, "gzip_bytes": len(gzip.compress(raw, 6)),
                    "sha256": hashlib.sha256(raw).hexdigest(),
                }  # fmt: skip
            swapped: list[Path] = []
            try:
                for tmp, final in temps:  # both temps are complete: now swap them in
                    os.replace(tmp, final)
                    swapped.append(final)
            except BaseException:
                for final in swapped:  # all or nothing: never one new file beside a stale other
                    final.unlink(missing_ok=True)
                raise
        finally:
            for tmp, _final in temps:
                tmp.unlink(missing_ok=True)
        return {
            **res.info,
            "markets": ask_info,
            "history": hist_status,
            "files": files,
            "seconds": round(time.monotonic() - t0, 2),
        }
    except Exception as exc:
        logging.getLogger(__name__).warning("game scripts skipped: %s: %s", type(exc).__name__, exc)
        return {
            "status": "absent", "reason": f"error:{type(exc).__name__}", "detail": str(exc)[:200],
            "seconds": round(time.monotonic() - t0, 2),
        }  # fmt: skip


def _factors_stage(
    src: duckdb.DuckDBPyConnection, day: date, enabled: bool
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """``team_game_factors`` rows and the manifest block; can never fail the export."""
    if not enabled:
        return [], {"status": "disabled"}
    try:
        rows = team_factors.read(src, day)
    except guard.ExportRefused:
        raise
    except Exception as exc:
        logging.getLogger(__name__).warning("team_game_factors skipped: %s: %s",
                                            type(exc).__name__, exc)  # fmt: skip
        return [], {"status": f"error:{type(exc).__name__}", "detail": str(exc)[:200]}
    n_game = sum(1 for r in rows if r["row_kind"] == "game")
    return rows, {
        "status": "ok", "season": guard.LIVE_SEASON, "game_rows": n_game,
        "season_to_date_rows": len(rows) - n_game,
        "games": len({r["game_id"] for r in rows if r["row_kind"] == "game"}),
        "poss_sources": {s: sum(1 for r in rows if r["row_kind"] == "game"
                                and r["poss_source"] == s) for s in ("pbp", "box_estimate")},
    }  # fmt: skip


def _open_odds_once(
    odds_db: Path | None, odds_con: duckdb.DuckDBPyConnection | None
) -> tuple[duckdb.DuckDBPyConnection | None, bool, str | None]:
    """The capture store, opened ONCE for both the prop-lines and the game-lines reads, so the two
    succeed or lock together (adversary M1, 2026-12-01). Returns (connection or None, whether we
    own it, a status that short-circuits both reads or None). An absent file gives (None, False,
    None): ``fetch_*`` then report ``absent``."""
    if odds_con is not None:
        return odds_con, False, None
    if odds_db is None:
        return None, False, "not_requested"
    try:
        con = reader.open_odds_read_only(odds_db)
    except duckdb.IOException as exc:
        from nba.db.connect import is_lock_error

        if not is_lock_error(exc):
            raise
        return None, False, "locked"
    return con, con is not None, None


def _game_lines_fetch(
    con: duckdb.DuckDBPyConnection | None,
    games: list[dict[str, Any]],
    enabled: bool,
    pre: str | None,
) -> tuple[list[tuple[Any, ...]], int, str]:
    """The game-lines read on the shared connection; never raises (except a holdout refusal)."""
    if not enabled:
        return [], 0, "disabled"
    if pre is not None:
        return [], 0, pre
    try:
        return game_lines.fetch_raw(con, _tips(games))
    except guard.ExportRefused:
        raise
    except Exception as exc:
        logging.getLogger(__name__).warning("game_lines skipped: %s: %s", type(exc).__name__, exc)
        return [], 0, f"error:{type(exc).__name__}"


def _tips(games: list[dict[str, Any]]) -> dict[str, datetime]:
    return {str(g["game_id"]): g["tipoff"] for g in games if g.get("tipoff") is not None}


def _game_lines_stage(
    raw: list[tuple[Any, ...]],
    post: int,
    status: str,
    games: list[dict[str, Any]],
    made_at: datetime,
) -> game_lines.GameLinesBundle:
    """``game_lines`` rows from the fetched quotes (in memory, store already closed); can never
    fail the export: any error leaves the table empty and the manifest says why."""
    if status != "ok":
        return game_lines.GameLinesBundle([], 0, status)
    try:
        gate: dict[str, int] = {}
        rows = game_lines.build_rows(raw, _tips(games), made_at, gate)
        return game_lines.GameLinesBundle(
            rows, post + gate.get("tip_gate", 0), "ok", gate.get("after_made_at", 0)
        )
    except Exception as exc:
        logging.getLogger(__name__).warning("game_lines skipped: %s: %s", type(exc).__name__, exc)
        return game_lines.GameLinesBundle([], 0, f"error:{type(exc).__name__}")


def build_export(
    src_db: Path,
    out_dir: Path,
    day: date,
    *,
    lookback_days: int = 7,
    box_games: int = 82,
    box_days: int = 365,
    seasons: Iterable[int] | None = None,
    parlay_dir: Path | None = None,
    odds_db: Path | None = None,
    odds_con: duckdb.DuckDBPyConnection | None = None,
    roster_dir: Path | None = None,
    now: Callable[[], datetime] | None = None,
    git: Callable[[], dict[str, Any]] = git_info,
    version: Callable[[], str | None] = data_version,
    con: duckdb.DuckDBPyConnection | None = None,
    sits_model_root: Path | None = None,
    sits_budget_s: float = sits_schema.DEFAULT_BUDGET_S,
    scripts: bool = False,
    kalshi_db: Path | None = None,
    paper_db: Path | None = None,
    game_model: Path | None = None,
    team_markets: bool = True,
) -> dict[str, Any]:
    """Build the export for ``day``; returns the manifest dict (also written to ``manifest.json``).

    ``box_games`` / ``box_days``: each slate player's last N played games and every row of the last
    N days ride in ``box_scores`` (strictly before ``day``; 2025 box rows ride as display
    history only, guard.DISPLAY_TABLES).
    ``con`` lets a test pass an open read-only connection; production passes ``src_db`` only.
    ``roster_dir`` (``data/rosters``) places players with no earlier current-season row from the
    game date's official pre-tip roster (``team_source='official_roster'``); None disables it.
    ``sits_model_root`` (the CLI passes ``data/models/context_residual``; the default None
    disables) holds production's cached heads for the
    "if a teammate sits" scenarios (nba.export.teammate_sits); None disables them. They never fit a
    model and never fail the export: any problem leaves the table empty and the manifest says why.
    ``scripts`` turns on the game-scripts step (``combo_<day>.json`` and
    ``game_scripts_<day>.json``, nba.export.combo_stage; default off, the CLI turns it on): guarded
    like the sits step, it can never fail the export, and the manifest's ``game_scripts`` block says
    what it did. ``kalshi_db`` (read-only; None = no market block) and ``paper_db`` (the track
    record) feed only the picks' ``market`` block.
    ``odds_db`` is the live capture store (``data/markets/market_asof.duckdb``), opened read-only
    for ``prop_lines``; None (or an absent file) exports no lines and says so in the manifest.
    ``team_markets`` (default on) adds two additive tables, ``game_lines`` (team-market quotes from
    ``odds_db``, docs/contracts/game_lines_export_v1.md) and ``team_game_factors`` (four factors and
    pace, docs/contracts/team_game_factors_export_v1.md); neither changes any other table, and
    neither can fail the export (off: both tables exist and are empty, the manifest says so).
    Raises ``guard.ExportRefused`` before reading anything when a holdout season is requested."""
    allowed = guard.resolve_seasons(seasons)
    out_dir = Path(out_dir)
    outs = {out_dir / n for n in (DB_NAME, PARLAY_NAME, MANIFEST_NAME)}
    if Path(src_db).resolve() in {o.resolve() for o in outs}:
        raise guard.ExportRefused("output path equals the source database")
    window = reader.Window(day, lookback_days, allowed)
    made_at = (now or (lambda: datetime.now(UTC)))().replace(tzinfo=None)
    own = con is None
    src = con if con is not None else reader.open_read_only(src_db)
    try:
        fwd = reader.forward_predictions(src, window)
        scores = reader.settled_scores(src, window)
        box = reader.box_scores(src, window)
        slate_players = _ids(fwd.prop_grids, "player_id") - {reader.NO_PLAYER}
        hist_seasons = reader.history_seasons(src, allowed)
        box = _merge_box(
            box,
            reader.box_history(
                src, slate_players, day, hist_seasons,
                n_games=box_games, days=box_days,
            ),
        )  # fmt: skip
        report = reader.explainer_rows(src, fwd.games, window)
        teams_of = reader.player_teams(src, fwd.prop_grids, fwd.games, window, roster_dir)
        grids = reader.prod_grids(src, (g["game_id"] for g in fwd.games))
        sits_rows, sits_info = _sits_stage(
            src, day, fwd, teams_of, report, made_at, sits_model_root, sits_budget_s
        )
        scripts_hist, hist_status = _history_stage(src, day) if scripts else (None, "disabled")
        factor_rows, factors_info = _factors_stage(src, day, team_markets)
    finally:
        if own:
            src.close()
    for prow in fwd.prop_grids:
        tid, how = teams_of.get((prow["game_id"], prow["player_id"]), (None, None))
        prow["team_id"], prow["team_source"] = tid, how
    # one open of the capture store for both reads (adversary M1): they succeed or lock together;
    # held only for the two filtered reads, closed before any pairing
    ocon, own_odds, pre = _open_odds_once(odds_db, odds_con)
    try:
        quotes = reader.fetch_quotes(ocon, fwd.prop_grids, window) if pre is None else None
        g_raw, g_post, g_status = _game_lines_fetch(ocon, fwd.games, team_markets, pre)
    finally:
        if own_odds and ocon is not None:
            ocon.close()
    lines = (
        reader.pair_quotes(fwd.prop_grids, quotes)
        if quotes is not None
        else reader.LinesBundle([], 0, pre or "absent")
    )
    rung = rung_cal_fields.attach(fwd.prop_grids, lines.rows, grids)
    line_cal = line_cal_fields.attach(fwd.prop_grids, lines.rows, grids)
    parlay = parlay_of_day(parlay_dir or REPO_ROOT / "reports" / "parlay", day.isoformat())
    glines = _game_lines_stage(g_raw, g_post, g_status, fwd.games, made_at)

    players, teams = _names(
        (_ids(fwd.prop_grids, "player_id") | _ids(box, "player_id") | _ids(report, "player_id")
         | _ids(scores, "player_id")) - {reader.NO_PLAYER},
        _ids(fwd.games, "home_team", "away_team") | _ids(box, "team_id") | _ids(report, "team_id"),
    )  # fmt: skip
    gi = git()
    dv = version()
    tables: dict[str, list[dict[str, Any]]] = {
        "games": fwd.games, "win_probs": fwd.win_probs, "prop_grids": fwd.prop_grids,
        "model_stamps": fwd.stamps, "p_play": fwd.p_play, "settled_scores": scores,
        "box_scores": box,
        "injury_report": report, "teammate_sits": sits_rows, "players": players, "teams": teams,
        "prop_lines": lines.rows,
        "game_lines": glines.rows, "team_game_factors": factor_rows,
    }  # fmt: skip
    meta = {
        "schema_version": str(SCHEMA_VERSION), "export_date": day.isoformat(),
        "made_at": made_at.isoformat() + "Z", "seasons": ",".join(map(str, allowed)),
        "lookback_days": str(lookback_days), "box_games": str(box_games),
        "box_days": str(box_days), "data_version": dv or "",
        "lines_status": lines.status, "best_model_schema": str(BEST_MODEL_SCHEMA),
        "git_sha": gi["git_sha"] or "", "timestamps": "naive UTC unless a column says _et",
    }  # fmt: skip

    out_dir.mkdir(parents=True, exist_ok=True)
    pid = os.getpid()
    tmp_db = out_dir / f".{DB_NAME}.tmp.{pid}"
    try:
        for p in (tmp_db, Path(str(tmp_db) + ".wal")):
            p.unlink(missing_ok=True)
        out = duckdb.connect(str(tmp_db))
        try:
            for t, cols in TABLES.items():
                defs = ", ".join(f'"{c}" {ty}' for c, ty in cols)
                out.execute(f'CREATE TABLE "{t}" ({defs})')
            _insert(out, "meta", [{"key": k, "value": v} for k, v in meta.items()])
            counts = {t: _insert(out, t, rows) for t, rows in tables.items()}
            out.execute("CHECKPOINT")
        finally:
            out.close()
        chk = duckdb.connect(
            str(tmp_db), read_only=True
        )  # verify the file reopens and counts agree
        try:
            for t, n in counts.items():
                got = chk.execute(f'SELECT count(*) FROM "{t}"').fetchone()
                if not got or got[0] != n:
                    raise RuntimeError(f"export verify failed for {t}: wrote {n}, read {got}")
        finally:
            chk.close()
        os.replace(tmp_db, out_dir / DB_NAME)
    finally:
        for p in (tmp_db, Path(str(tmp_db) + ".wal")):
            p.unlink(missing_ok=True)
    _write_json_atomic(out_dir / PARLAY_NAME, parlay)
    scripts_info: dict[str, Any] = {"status": "absent", "reason": "disabled"}
    if scripts:
        scripts_info = _scripts_stage(
            out_dir, day, fwd, sits_rows, scripts_hist, players, teams, made_at,
            gi["git_sha"], kalshi_db, paper_db, game_model, hist_status, box,
        )  # fmt: skip

    manifest: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION, "export_date": day.isoformat(),
        "made_at": meta["made_at"], "data_version": dv, **gi,
        "seasons": list(allowed), "lookback_days": lookback_days,
        "box_history": {"games": box_games, "days": box_days},
        "box_history_seasons": list(hist_seasons),
        "row_counts": counts,
        "excluded": {"post_tip": fwd.excluded_post_tip,
                     "avg_post_tip": fwd.excluded_avg_post_tip,
                     "avg_unreadable": fwd.excluded_avg_unreadable,
                     "avg_no_game_teams": fwd.excluded_avg_no_game,
                     "withdrawn": fwd.excluded_withdrawn,
                     "unresolved_or_disallowed_season": fwd.excluded_unresolved_season,
                     "lines_post_tip": lines.excluded_post_tip},
        "lines": {"status": lines.status, "n_quotes": len(lines.rows),
                  "n_unusable": sum(1 for q in lines.rows if q["unusable"])},
        "rung_cal": rung,
        "line_cal": line_cal,
        "game_lines": {"status": glines.status, "n_rows": len(glines.rows),
                       "excluded_post_tip": glines.excluded_post_tip,
                       "excluded_after_made_at": glines.excluded_after_made_at,
                       "unknown_books": game_lines.unknown_books(glines.rows),
                       "markets": game_lines.summary(glines.rows)},
        "team_game_factors": factors_info,
        "teammate_sits": sits_info,
        "game_scripts": scripts_info,
        "primary_sources": _primary_counts(fwd.prop_grids),
        "parlay": {"status": parlay["status"], "verdict": parlay["verdict"],
                   "n_evaluated": parlay["n_evaluated"]},
        "files": {
            n: {"sha256": sha256_file(out_dir / n), "bytes": (out_dir / n).stat().st_size}
            for n in (DB_NAME, PARLAY_NAME)
        },
    }  # fmt: skip
    _write_json_atomic(out_dir / MANIFEST_NAME, manifest)
    return manifest
