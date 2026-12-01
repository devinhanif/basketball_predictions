"""Four factors and pace per team: the ``team_game_factors`` export table.

docs/contracts/team_game_factors_export_v1.md is the contract. Source: production ``nba.duckdb``
(read-only connection from the caller), tables ``games``, ``player_game_stats`` and
``possessions``, season ``guard.LIVE_SEASON`` only; the holdout season is never read (every query
filters ``season = 2026`` in SQL and the game ids are re-checked).

Two kinds of row:

* ``row_kind = 'game'``: one per (game, team) for every regular-season or postseason game of the
  live season that is final (both scores stored) and dated before the export day.
* ``row_kind = 'season_to_date'``: one per (team, as_of_date) for every live-season game date up to
  and including the export day: totals over that team's final games dated strictly before
  ``as_of_date``, rates computed from the summed counts (never an average of game rates).

Definitions (Dean Oliver's four factors; Basketball-Reference / NBA.com conventions):

  eFG%   = (FGM + 0.5 * 3PM) / FGA
  TOV%   = TOV / (FGA + 0.44 * FTA + TOV)
  ORB%   = OREB / (OREB + opponent DREB)
  FT rate = FTA / FGA            (also FTM / FGA as ``ftm_per_fga``)
  possessions = play-by-play possessions of the team on offense (``possessions`` rows), else the
                box estimate FGA + 0.44 * FTA - OREB + TOV
  pace   = 48 * ((team poss + opponent poss) / 2) / (team player-minutes / 5)

Counts are the sums of player rows, so team turnovers and team rebounds (not credited to a player)
are not included. No model number; nothing fitted; no network.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Sequence
from datetime import date
from typing import Any

import duckdb

from nba.export import guard

COUNTS = ("fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "oreb", "dreb", "tov", "pts")

COLUMNS: list[tuple[str, str]] = [
    ("row_kind", "VARCHAR"),  # game | season_to_date
    ("season", "INTEGER"),
    ("as_of_date", "DATE"),  # season_to_date: games dated strictly before this; game rows: NULL
    ("game_id", "VARCHAR"),  # game rows only
    ("game_date", "DATE"),  # game rows only
    ("team_id", "INTEGER"),
    ("opp_team_id", "INTEGER"),  # game rows only
    ("is_home", "BOOLEAN"),  # game rows only
    ("n_games", "INTEGER"),
    ("minutes", "DOUBLE"),  # team player-minutes (240 per regulation game)
    *[(c, "INTEGER") for c in COUNTS],
    *[(f"opp_{c}", "INTEGER") for c in COUNTS],
    ("poss", "DOUBLE"),
    ("opp_poss", "DOUBLE"),
    ("poss_source", "VARCHAR"),  # pbp | box_estimate | mixed (season rows with both)
    ("pace", "DOUBLE"),
    ("efg_pct", "DOUBLE"),
    ("tov_pct", "DOUBLE"),
    ("oreb_pct", "DOUBLE"),
    ("ft_rate", "DOUBLE"),
    ("ftm_per_fga", "DOUBLE"),
    ("opp_efg_pct", "DOUBLE"),
    ("opp_tov_pct", "DOUBLE"),
    ("opp_oreb_pct", "DOUBLE"),
    ("opp_ft_rate", "DOUBLE"),
    ("opp_ftm_per_fga", "DOUBLE"),
]


def _div(a: float, b: float) -> float | None:
    return a / b if b else None


def efg(fgm: float, fg3m: float, fga: float) -> float | None:
    return _div(fgm + 0.5 * fg3m, fga)


def tov_pct(tov: float, fga: float, fta: float) -> float | None:
    return _div(tov, fga + 0.44 * fta + tov)


def oreb_pct(oreb: float, opp_dreb: float) -> float | None:
    return _div(oreb, oreb + opp_dreb)


def box_possessions(fga: float, fta: float, oreb: float, tov: float) -> float:
    return fga + 0.44 * fta - oreb + tov


def pace(poss: float, opp_poss: float, minutes: float) -> float | None:
    return _div(48.0 * (poss + opp_poss) / 2.0, minutes / 5.0)


def rates(c: dict[str, Any]) -> dict[str, Any]:
    """The rate columns from one row's counts (``c`` holds COUNTS, opp_COUNTS, poss, minutes)."""
    out: dict[str, Any] = {
        "pace": pace(c["poss"], c["opp_poss"], c["minutes"]) if c["minutes"] else None,
    }
    for pre, opp in (("", "opp_"), ("opp_", "")):
        out[f"{pre}efg_pct"] = efg(c[f"{pre}fgm"], c[f"{pre}fg3m"], c[f"{pre}fga"])
        out[f"{pre}tov_pct"] = tov_pct(c[f"{pre}tov"], c[f"{pre}fga"], c[f"{pre}fta"])
        out[f"{pre}oreb_pct"] = oreb_pct(c[f"{pre}oreb"], c[f"{opp}dreb"])
        out[f"{pre}ft_rate"] = _div(c[f"{pre}fta"], c[f"{pre}fga"])
        out[f"{pre}ftm_per_fga"] = _div(c[f"{pre}ftm"], c[f"{pre}fga"])
    return out


def read(src: duckdb.DuckDBPyConnection, day: date) -> list[dict[str, Any]]:
    """Game and season-to-date rows for the live season, as of ``day`` (strictly earlier games)."""
    season = guard.LIVE_SEASON
    if season == guard.HOLDOUT_SEASON:  # pragma: no cover - a constant; kept as a tripwire
        raise guard.ExportRefused("the live season may not be the holdout")
    games = src.execute(
        "SELECT game_id, game_date, home_team, away_team FROM games "
        "WHERE season = ? AND game_date < ? AND home_pts IS NOT NULL AND away_pts IS NOT NULL "
        "ORDER BY game_date, game_id",
        [season, day],
    ).fetchall()
    games = [g for g in games if guard.game_id_allowed(str(g[0]))]
    dates = [
        r[0]
        for r in src.execute(
            "SELECT DISTINCT game_date FROM games WHERE season = ? AND game_date <= ? ORDER BY 1",
            [season, day],
        ).fetchall()
    ]
    if not games:
        return season_rows([], dates, season)
    box = {
        (str(r[0]), int(r[1])): r[2:]
        for r in src.execute(
            "SELECT s.game_id, s.team_id, sum(coalesce(s.minutes, 0)), "
            + ", ".join(f"sum(s.{c})" for c in COUNTS)
            + ", count(*) FILTER (WHERE s.fga IS NULL) "
            "FROM player_game_stats s JOIN games g ON g.game_id = s.game_id "
            "WHERE g.season = ? AND g.game_date < ? AND s.team_id IS NOT NULL "
            "GROUP BY 1, 2",
            [season, day],
        ).fetchall()
    }
    poss: dict[tuple[str, int], int] = {}
    if _has(src, "possessions"):
        poss = {
            (str(r[0]), int(r[1])): int(r[2])
            for r in src.execute(
                "SELECT p.game_id, p.off_team, count(*) FROM possessions p "
                "JOIN games g ON g.game_id = p.game_id "
                "WHERE g.season = ? AND g.game_date < ? GROUP BY 1, 2",
                [season, day],
            ).fetchall()
        }
    rows = game_rows(games, box, poss, season)
    return rows + season_rows(rows, dates, season)


def _has(src: duckdb.DuckDBPyConnection, table: str) -> bool:
    r = src.execute(
        "SELECT count(*) FROM information_schema.tables WHERE table_name = ?", [table]
    ).fetchone()
    return bool(r and r[0])


def game_rows(
    games: Sequence[tuple[Any, ...]],
    box: dict[tuple[str, int], tuple[Any, ...]],
    poss: dict[tuple[str, int], int],
    season: int,
) -> list[dict[str, Any]]:
    """One row per (game, team) where both teams have box rows with shooting counts."""
    out: list[dict[str, Any]] = []
    for gid, gdate, home, away in games:
        gid = str(gid)
        sides = {int(home): int(away), int(away): int(home)}
        if any((gid, t) not in box for t in sides):
            continue
        if any(box[(gid, t)][-1] for t in sides):  # a player row with no shooting counts
            continue
        cnt = {t: dict(zip(("minutes", *COUNTS), box[(gid, t)][:-1], strict=True)) for t in sides}
        pbp = all((gid, t) in poss for t in sides)
        team_poss = {
            t: float(poss[(gid, t)]) if pbp else box_possessions(
                cnt[t]["fga"], cnt[t]["fta"], cnt[t]["oreb"], cnt[t]["tov"])
            for t in sides
        }  # fmt: skip
        for t, o in sides.items():
            c: dict[str, Any] = {
                "minutes": float(cnt[t]["minutes"]),
                **{k: int(cnt[t][k]) for k in COUNTS},
                **{f"opp_{k}": int(cnt[o][k]) for k in COUNTS},
                "poss": team_poss[t], "opp_poss": team_poss[o],
            }  # fmt: skip
            out.append({
                "row_kind": "game", "season": season, "as_of_date": None, "game_id": gid,
                "game_date": gdate, "team_id": t, "opp_team_id": o, "is_home": t == int(home),
                "n_games": 1, **c, "poss_source": "pbp" if pbp else "box_estimate", **rates(c),
            })  # fmt: skip
    return out


def season_rows(
    games: Sequence[dict[str, Any]], dates: Sequence[date], season: int
) -> list[dict[str, Any]]:
    """Season-to-date totals per (team, as_of_date): only game rows dated strictly earlier."""
    by_team: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for g in games:
        by_team[int(g["team_id"])].append(g)
    keys = ("minutes", *COUNTS, *(f"opp_{k}" for k in COUNTS), "poss", "opp_poss")
    out: list[dict[str, Any]] = []
    for d in dates:
        for team in sorted(by_team):
            prior = [g for g in by_team[team] if g["game_date"] < d]
            if not prior:
                continue
            c: dict[str, Any] = {k: sum(g[k] for g in prior) for k in keys}
            for k in (*COUNTS, *(f"opp_{k}" for k in COUNTS)):
                c[k] = int(c[k])
            srcs = {g["poss_source"] for g in prior}
            out.append({
                "row_kind": "season_to_date", "season": season, "as_of_date": d,
                "game_id": None, "game_date": None, "team_id": team, "opp_team_id": None,
                "is_home": None, "n_games": len(prior), **c,
                "poss_source": srcs.pop() if len(srcs) == 1 else "mixed", **rates(c),
            })  # fmt: skip
    return out
