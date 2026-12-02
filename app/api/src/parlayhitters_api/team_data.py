# ruff: noqa: E501
"""Team markets (the ``game_lines`` export table) and how each team plays (``team_game_factors``).

Both tables are optional: an export built before they existed has neither, and then this module answers "not
available" and the screens leave the section out. Nothing here is a model number. The market chance is the
market's own (``p_devig``, the bookmaker margin removed). No game-level chance of ours is checked: the winner
number the page shows beside the market's is the game model's (``win_probs``, served elsewhere) and is not checked
against results. Spreads, totals and the half-game markets carry no number of ours at all, and this module has no
way to add one. Contracts: docs/contracts/game_lines_export_v1.md and
docs/contracts/team_game_factors_export_v1.md.
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any

from .export_verify import HOLDOUT_SEASON

Json = dict[str, Any]

PLAIN_MARKET_NOTE = (
    "These are the market's prices and what they imply, not ours. Beside the winner we show our game model's number, "
    "which is not checked against results; for the spread, the total and the halves we have no number of ours."
)


def second_half_note(n_books: int) -> str:
    """The real count for this market, never a fixed one: how many books posted it before tip."""
    return f"pre-game price; {n_books} {'book posts' if n_books == 1 else 'books post'} this market"


#: (market key, period, kind, title). Order is the order on the page.
MARKETS: tuple[tuple[str, str, str, str], ...] = (
    ("h2h", "game", "moneyline", "Winner"),
    ("spreads", "game", "spread", "Spread"),
    ("totals", "game", "total", "Total"),
    ("h2h_h1", "h1", "moneyline", "First half: winner"),
    ("h2h_3_way_h1", "h1", "moneyline_3way", "First half: winner, three ways"),
    ("spreads_h1", "h1", "spread", "First half: spread"),
    ("totals_h1", "h1", "total", "First half: total"),
    ("h2h_h2", "h2", "moneyline", "Second half: winner"),
    ("spreads_h2", "h2", "spread", "Second half: spread"),
    ("totals_h2", "h2", "total", "Second half: total"),
)
SIDE_ORDER = {"home": 0, "away": 1, "draw": 2, "over": 0, "under": 1}
BOOK_LABELS = {
    "draftkings": "DraftKings", "fanduel": "FanDuel", "betmgm": "BetMGM", "pinnacle": "Pinnacle", "williamhill_us": "Caesars",
    "betrivers": "BetRivers", "bovada": "Bovada", "kalshi": "Kalshi", "polymarket": "Polymarket", "novig": "Novig",
    "prophetx": "ProphetX", "betonlineag": "BetOnline", "fanatics": "Fanatics", "lowvig": "LowVig", "mybookieag": "MyBookie",
}  # fmt: skip

FACTOR_COLS = (
    "pace", "efg_pct", "tov_pct", "oreb_pct", "ft_rate",
    "opp_efg_pct", "opp_tov_pct", "opp_oreb_pct", "opp_ft_rate",
)  # fmt: skip
FACTOR_NOTES = (
    "Turnover rate reads about 0.6 points low, because team turnovers are not credited to a player and so are not counted.",
    "Pace comes from counted possessions, which runs about 3% below pace worked out from a formula (Basketball-Reference's, for example).",
)


def _label(book: str) -> str:
    return BOOK_LABELS.get(book) or book.replace("_", " ").title()


def _iso(x: Any) -> str | None:
    if x is None:
        return None
    if isinstance(x, datetime):
        return x.isoformat(timespec="seconds") + "Z"  # the table's timestamps are naive UTC
    if isinstance(x, date):
        return x.isoformat()
    return str(x)


def _f(x: Any) -> float | None:
    return None if x is None else float(x)


class TeamData:
    """Rows held in memory, already cut to what a screen may show: the newest snapshot per book and the consensus rows."""

    def __init__(
        self,
        lines: list[Json] | None = None,
        factors: list[Json] | None = None,
        game_ids: set[str] | None = None,
    ) -> None:
        """``game_ids`` (when given) is the games the store serves; a row of any other game is dropped, which keeps a holdout-season game out."""
        self.lines: dict[str, list[Json]] = {}
        for r in lines or []:
            gid = str(r["game_id"])
            if game_ids is not None and gid not in game_ids:
                continue
            ts, tip = r.get("snapshot_ts"), r.get("tipoff")
            if ts is not None and tip is not None and str(_iso(ts)) >= str(_iso(tip)):
                continue  # known-at: a quote that arrived at or after tip is never shown, whatever the export says
            self.lines.setdefault(gid, []).append(r)
        self.std: dict[tuple[str, int], Json] = {}
        self.game_rows: dict[tuple[str, int], Json] = {}
        for r in factors or []:
            if r.get("season") == HOLDOUT_SEASON:
                continue
            if r.get("row_kind") == "season_to_date" and r.get("as_of_date") is not None:
                self.std[(_iso(r["as_of_date"]) or "", int(r["team_id"]))] = r
            elif r.get("row_kind") == "game" and r.get("game_id") is not None:
                if game_ids is None or str(r["game_id"]) in game_ids:
                    self.game_rows[(str(r["game_id"]), int(r["team_id"]))] = r
        self.has_lines = bool(self.lines)
        self.has_factors = bool(self.std or self.game_rows)

    # ------------------------------------------------------------------ the winner's market chance (any lens: a chance, not a price)

    def consensus_home(self, game_id: str) -> Json | None:
        for r in self.lines.get(game_id, []):
            if (
                r.get("market") == "h2h"
                and r.get("book") == "consensus"
                and r.get("side") == "home"
                and r.get("p_devig") is not None
            ):
                p = float(r["p_devig"])
                if 0.0 < p < 1.0:
                    return {
                        "p": p,
                        "n_books": r.get("n_books"),
                        "snapshot_utc": _iso(r.get("snapshot_ts")),
                    }
        return None

    # ------------------------------------------------------------------ team markets (the sportsbooks' prices; the market lens shows them)

    def markets(self, game_id: str) -> Json:
        """Sportsbook rows only. Exchange and prediction-market rows (Kalshi, Polymarket, ...) are a venue board and are never part of this answer."""
        rows = self.lines.get(game_id, [])
        sections: list[Json] = []
        for key, period, kind, title in MARKETS:
            mrows = [r for r in rows if r.get("market") == key]
            if not mrows:
                continue
            cons = self._consensus(mrows)
            books = self._books(mrows)
            if cons is None and not books:
                continue
            sections.append(
                {
                    "market": key, "period": period, "kind": kind, "title": title,
                    "few_books": any(bool(r.get("few_books_pregame")) for r in mrows),
                    "few_books_note": second_half_note(len(books)) if period == "h2" else None,
                    "consensus": cons, "books": books,
                }
            )  # fmt: skip
        return {
            "game_id": game_id,
            "available": bool(sections),
            "note": PLAIN_MARKET_NOTE,
            "sections": sections,
        }

    @staticmethod
    def _usable(r: Json) -> bool:
        return not bool(r.get("unusable")) and r.get("unusable_reason") is None

    def _consensus(self, mrows: list[Json]) -> Json | None:
        c = [
            r
            for r in mrows
            if r.get("book") == "consensus" and r.get("p_devig") is not None and self._usable(r)
        ]
        if not c:
            return None
        c.sort(key=lambda r: SIDE_ORDER.get(str(r["side"]), 9))
        ts = max((r["snapshot_ts"] for r in c if r.get("snapshot_ts") is not None), default=None)
        return {
            "n_books": c[0].get("n_books"),
            "snapshot_utc": _iso(ts),
            "sides": [
                {"side": r["side"], "point": _f(r.get("point")), "p": float(r["p_devig"])}
                for r in c
            ],
        }

    def _books(self, mrows: list[Json]) -> list[Json]:
        by: dict[str, list[Json]] = {}
        for r in mrows:
            if (
                r.get("book") == "consensus"
                or r.get("book_type") != "sportsbook"
                or not self._usable(r)
            ):
                continue  # an exchange, an unknown book, a placeholder or a flagged row is never shown as a price
            by.setdefault(str(r["book"]), []).append(r)
        out: list[Json] = []
        for book in sorted(by, key=lambda b: (_label(b).lower(), b)):
            rs = sorted(by[book], key=lambda r: SIDE_ORDER.get(str(r["side"]), 9))
            ts = max(
                (r["snapshot_ts"] for r in rs if r.get("snapshot_ts") is not None), default=None
            )
            out.append(
                {
                    "book": book, "label": _label(book), "snapshot_utc": _iso(ts),
                    "sides": [
                        {"side": r["side"], "point": _f(r.get("point")), "price_american": r.get("price_american"), "p": _f(r.get("p_devig"))}
                        for r in rs
                    ],
                }
            )  # fmt: skip
        return out

    # ------------------------------------------------------------------ how each team plays (facts, both lenses)

    def factors(self, g: Json) -> Json:
        """The two teams' season-so-far rows (summed from games before the game's date, so known before tip), the league's value over the same
        games, and, when the game is final and its own rows are stored, how the game was played. All of it is description of games already
        played; none of it is a forecast."""
        gid, day = str(g["game_id"]), str(g["date"])
        final = bool(g.get("final", g.get("result") is not None))
        season = self._teams(g, lambda team: self.std.get((day, int(team["id"]))))
        played = (
            self._teams(g, lambda team: self.game_rows.get((gid, int(team["id"])))) if final else []
        )
        return {
            "game_id": gid,
            "available": bool(season) or bool(played),
            "before_date": day,
            "season": season,
            "league": self._league(day) if season else None,
            "final": final,
            "played": played if len(played) == 2 else [],
            "notes": list(FACTOR_NOTES),
        }

    def pace_rank(self, day: str, team_id: int) -> Json | None:
        """How fast one team has played season to date, as of the games before ``day``: rank among the teams with a row for that date (1 is the
        fastest), the number of teams, and the team's games. A fact about games already played; no season-2025 row is ever in ``std``."""
        rows = {t: r for (d, t), r in self.std.items() if d == day and r.get("pace") is not None}
        mine = rows.get(int(team_id))
        if mine is None or len(rows) < 2:
            return None
        pace = float(mine["pace"])
        return {
            "rank": 1 + sum(1 for r in rows.values() if float(r["pace"]) > pace),
            "of": len(rows),
            "n_games": int(mine.get("n_games") or 0),
            "as_of_date": day,
        }

    @staticmethod
    def _teams(g: Json, pick: Any) -> list[Json]:
        out: list[Json] = []
        for side in ("home", "away"):
            team = g[side]
            r = pick(team)
            if r is None:
                continue
            out.append(
                {
                    "side": side, "team": {"id": int(team["id"]), "abbr": team["abbr"]},
                    "n_games": int(r.get("n_games") or 0), "poss_source": r.get("poss_source"),
                    **{c: _f(r.get(c)) for c in FACTOR_COLS},
                }
            )  # fmt: skip
        return out

    def _league(self, day: str) -> Json | None:
        """The league's value for each factor over the same games: the sums of every team's season-so-far counts for that date (a rate of sums,
        never an average of team rates)."""
        rows = [r for (d, _t), r in self.std.items() if d == day]
        if len(rows) < 2:
            return None

        def tot(col: str) -> float:
            return float(sum(float(r.get(col) or 0) for r in rows))

        fga, fta, tov, oreb, dreb = tot("fga"), tot("fta"), tot("tov"), tot("oreb"), tot("dreb")
        minutes = tot("minutes")
        if min(fga, minutes) <= 0:
            return None
        return {
            "n_teams": len(rows),
            "efg_pct": (tot("fgm") + 0.5 * tot("fg3m")) / fga,
            "tov_pct": tov / (fga + 0.44 * fta + tov) if fga + 0.44 * fta + tov > 0 else None,
            "oreb_pct": oreb / (oreb + dreb) if oreb + dreb > 0 else None,
            "ft_rate": fta / fga,
            "pace": 48.0 * ((tot("poss") + tot("opp_poss")) / 2.0) / (minutes / 5.0),
        }


def read_team_tables(con: Any, have: set[str]) -> tuple[list[Json], list[Json]]:
    """Read the two optional tables from an open export connection: the newest snapshot of each (game, market, book), and the factor rows of
    every season but the holdout. Anything unreadable leaves that half empty, never an error."""
    lines: list[Json] = []
    factors: list[Json] = []
    try:
        if "game_lines" in have:
            cur = con.execute("SELECT * FROM game_lines WHERE is_latest")
            cols = [d[0] for d in cur.description]
            lines = [dict(zip(cols, r, strict=True)) for r in cur.fetchall()]
    except Exception:  # noqa: BLE001 - a damaged optional table must not refuse the export
        lines = []
    try:
        if "team_game_factors" in have:
            cur = con.execute(
                "SELECT * FROM team_game_factors WHERE season <> ?", [int(HOLDOUT_SEASON)]
            )
            cols = [d[0] for d in cur.description]
            factors = [dict(zip(cols, r, strict=True)) for r in cur.fetchall()]
    except Exception:  # noqa: BLE001
        factors = []
    return lines, factors
