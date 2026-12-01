# ruff: noqa: E501
"""Team markets (the ``game_lines`` export table) and how each team plays (``team_game_factors``).

Both tables are optional: an export built before they existed has neither, and then this module answers "not
available" and the screens leave the section out. Nothing here is a model number. The market chance is the
market's own (``p_devig``, the bookmaker margin removed); the only checked model chance is the game winner's
(``win_probs``), which is served elsewhere. Spreads, totals and the half-game markets carry no model chance at
all, and this module has no way to add one. Contracts: docs/contracts/game_lines_export_v1.md and
docs/contracts/team_game_factors_export_v1.md.
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any

Json = dict[str, Any]

PLAIN_MARKET_NOTE = (
    "These are the market's numbers. We have no checked chance for spreads or totals."
)
SECOND_HALF_NOTE = "pre-game price, 2 books"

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

    def __init__(self, lines: list[Json] | None = None, factors: list[Json] | None = None) -> None:
        self.lines: dict[str, list[Json]] = {}
        for r in lines or []:
            self.lines.setdefault(str(r["game_id"]), []).append(r)
        self.std: dict[tuple[str, int], Json] = {}
        self.game_rows: dict[tuple[str, int], Json] = {}
        for r in factors or []:
            if r.get("row_kind") == "season_to_date" and r.get("as_of_date") is not None:
                self.std[(_iso(r["as_of_date"]) or "", int(r["team_id"]))] = r
            elif r.get("row_kind") == "game" and r.get("game_id") is not None:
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

    # ------------------------------------------------------------------ team markets (prices: only served with the betting switch on)

    def markets(self, game_id: str, kalshi: list[Json]) -> Json:
        rows = self.lines.get(game_id, [])
        sections: list[Json] = []
        for key, period, kind, title in MARKETS:
            mrows = [r for r in rows if r.get("market") == key]
            if not mrows:
                continue
            cons = self._consensus(mrows)
            books = self._books(mrows, "sportsbook")
            exch = self._books(mrows, "exchange")
            if cons is None and not books and not exch:
                continue
            sections.append(
                {
                    "market": key, "period": period, "kind": kind, "title": title,
                    "few_books": any(bool(r.get("few_books_pregame")) for r in mrows),
                    "few_books_note": SECOND_HALF_NOTE if period == "h2" else None,
                    "consensus": cons, "books": books, "exchanges": exch,
                }
            )  # fmt: skip
        return {
            "game_id": game_id,
            "available": bool(sections) or bool(kalshi),
            "note": PLAIN_MARKET_NOTE,
            "sections": sections,
            "kalshi": kalshi,
        }

    @staticmethod
    def _usable(r: Json) -> bool:
        return not bool(r.get("unusable")) and r.get("unusable_reason") is None

    def _consensus(self, mrows: list[Json]) -> Json | None:
        c = [r for r in mrows if r.get("book") == "consensus" and r.get("p_devig") is not None]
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

    def _books(self, mrows: list[Json], book_type: str) -> list[Json]:
        by: dict[str, list[Json]] = {}
        for r in mrows:
            if (
                r.get("book") == "consensus"
                or r.get("book_type") != book_type
                or not self._usable(r)
            ):
                continue  # an unknown book, a placeholder or a flagged row is never shown as a price
            by.setdefault(str(r["book"]), []).append(r)
        out: list[Json] = []
        for book in sorted(by, key=lambda b: (str(BOOK_LABELS.get(b, b)).lower(), b)):
            rs = sorted(by[book], key=lambda r: SIDE_ORDER.get(str(r["side"]), 9))
            ts = max(
                (r["snapshot_ts"] for r in rs if r.get("snapshot_ts") is not None), default=None
            )
            out.append(
                {
                    "book": book, "label": BOOK_LABELS.get(book, book), "snapshot_utc": _iso(ts),
                    "sides": [
                        {"side": r["side"], "point": _f(r.get("point")), "price_american": r.get("price_american"), "p": _f(r.get("p_devig"))}
                        for r in rs
                    ],
                }
            )  # fmt: skip
        return out

    # ------------------------------------------------------------------ how each team plays (facts, both lenses)

    def factors(self, g: Json) -> Json:
        gid, day = str(g["game_id"]), str(g["date"])
        home, away = g["home"], g["away"]
        final = bool(g.get("final", g.get("result") is not None))
        picked: list[tuple[str, Json, Json]] = []
        kind: str | None = None
        for side, team in (("home", home), ("away", away)):
            r = (
                self.game_rows.get((gid, int(team["id"])))
                if final
                else self.std.get((day, int(team["id"])))
            )
            if r is not None:
                picked.append((side, team, r))
        if picked:
            kind = "game" if final else "season"
        teams = [
            {
                "side": side, "team": {"id": int(team["id"]), "abbr": team["abbr"]}, "n_games": int(r.get("n_games") or 0),
                "poss_source": r.get("poss_source"), **{c: _f(r.get(c)) for c in FACTOR_COLS},
            }
            for side, team, r in picked
        ]  # fmt: skip
        return {
            "game_id": gid,
            "available": bool(teams),
            "kind": kind,
            "as_of_date": day if kind == "season" else None,
            "teams": teams,
            "notes": list(FACTOR_NOTES),
        }


def load_from_connection(con: Any, have: set[str]) -> TeamData:
    """Read the two optional tables from an open export connection. Anything unreadable leaves that half empty, never an error."""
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
            cur = con.execute("SELECT * FROM team_game_factors")
            cols = [d[0] for d in cur.description]
            factors = [dict(zip(cols, r, strict=True)) for r in cur.fetchall()]
    except Exception:  # noqa: BLE001
        factors = []
    return TeamData(lines, factors)


KALSHI_KINDS = {"KXNBAGAME": "winner", "KXNBASPREAD": "spread", "KXNBATOTAL": "total"}


def kalshi_contracts(records: list[Json], game_id: str) -> list[Json]:
    """Kalshi's winner, spread and total contracts for a game from the stored parlay file: the ask (the YES price), the ask's distance from the
    bid and the fee. Never the model's chance or edge: spreads and totals have no checked chance."""
    out: list[Json] = []
    for r in records:
        t = str(r.get("ticker", ""))
        kind = KALSHI_KINDS.get(t.split("-")[0])
        legs = r.get("legs")
        if (
            kind is None
            or r.get("side") != "yes"
            or not isinstance(legs, list)
            or not legs
            or str(legs[0].get("game_id")) != game_id
        ):
            continue
        if r.get("price") is None:
            continue
        out.append(
            {
                "kind": kind, "ticker": t, "title": str(r.get("title", t)), "ask": float(r["price"]),
                "width": _f(r.get("spread")), "fee": _f(r.get("fees")), "as_of": r.get("price_ts"),
            }
        )  # fmt: skip
    out.sort(key=lambda c: (c["kind"], c["ticker"]))
    return out


def kalshi_rungs(records: list[Json], game_id: str, player_id: int, stat: str) -> list[Json]:
    """Every Kalshi rung of one player's stat that the stored parlay file prices: the threshold ("N+") and the ask (the YES price)."""
    out: list[Json] = []
    for r in records:
        legs = r.get("legs")
        if (
            r.get("side") != "yes"
            or r.get("price") is None
            or not isinstance(legs, list)
            or len(legs) != 1
        ):
            continue
        leg = legs[0]
        if (
            str(leg.get("game_id")) != game_id
            or int(leg.get("player_id", -1)) != player_id
            or leg.get("stat") != stat
            or leg.get("threshold") is None
        ):
            continue
        out.append(
            {
                "threshold": float(leg["threshold"]),
                "ask": float(r["price"]),
                "width": _f(r.get("spread")),
                "as_of": r.get("price_ts"),
            }
        )
    out.sort(key=lambda x: x["threshold"])
    return out
