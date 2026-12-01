"""Team (game-level) market quotes for the app: the ``game_lines`` export table.

docs/contracts/game_lines_export_v1.md is the contract. In short:

* Source: ``live_book_odds`` in the live capture store (``data/markets/market_asof.duckdb``), opened
  read-only by the caller; this module does one filtered read and then works on in-memory rows.
* Markets: full game (``h2h``, ``spreads``, ``totals``), first half (``h2h_h1``, ``h2h_3_way_h1``,
  ``spreads_h1``, ``totals_h1``) and second half (``h2h_h2``, ``spreads_h2``, ``totals_h2``).
* Known-at: a quote is kept only if it was received before the real tip, before the vendor's start
  time, and at or before ``through`` (the export's ``made_at``). Nothing after tip, ever.
* One book row per (game, market, book, side, point, snapshot kind): the newest quote of that key.
  ``is_latest`` marks the rows of each (game, market, book)'s newest pre-tip snapshot.
* ``p_devig``: proportional de-vig within one book's one snapshot of one market at one pairing
  point (two-way: home/away or over/under; three-way: home/away/draw). Unusable quotes (a Polymarket
  price beyond -1000, a no-bid placeholder) are kept, flagged, and never enter a de-vig.
* One consensus row set per (game, market) from SPORTSBOOKS only (exchanges keep their own rows and
  are never pooled), built like the props consensus of ``nba.forward.scorecard.load_closing_lines``
  with one stated difference: each book contributes only its latest pre-tip snapshot.

No model number is here: these are market prices and the market's own de-vigged chance. No network,
no credential, no write anywhere.
"""

from __future__ import annotations

import statistics
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import duckdb

from nba.export import guard

LINES_TABLE = "live_book_odds"

#: vendor market key -> (period, kind, n_outcomes). ``kind`` is moneyline | spread | total.
MARKETS: dict[str, tuple[str, str, int]] = {
    "h2h": ("game", "moneyline", 2),
    "spreads": ("game", "spread", 2),
    "totals": ("game", "total", 2),
    "h2h_h1": ("h1", "moneyline", 2),
    "h2h_3_way_h1": ("h1", "moneyline_3way", 3),
    "spreads_h1": ("h1", "spread", 2),
    "totals_h1": ("h1", "total", 2),
    "h2h_h2": ("h2", "moneyline", 2),
    "spreads_h2": ("h2", "spread", 2),
    "totals_h2": ("h2", "total", 2),
}

#: Sides each market kind must show, all of them, for a de-vig.
SIDES: dict[str, frozenset[str]] = {
    "moneyline": frozenset({"home", "away"}),
    "moneyline_3way": frozenset({"home", "away", "draw"}),
    "spread": frozenset({"home", "away"}),
    "total": frozenset({"over", "under"}),
}

#: Exchanges and prediction markets (peer-to-peer prices, not a bookmaker's line). Listed with
#: their own rows; never pooled into the sportsbook consensus.
EXCHANGES = frozenset({
    "kalshi", "polymarket", "polymarket_us", "novig", "prophetx", "betopenly", "betfair_ex_eu",
    "matchbook", "limitless",
})  # fmt: skip

#: Sportsbooks by allow-list: the 33 bookmaker keys seen in season 2026's capture (2026-12-01).
#: Only these enter the consensus; a key on neither list is ``unknown`` (see ``book_type``).
SPORTSBOOKS = frozenset({
    "betanysports", "betclic_fr", "betmgm", "betonlineag", "betrivers", "betsson", "betus",
    "bovada", "circasports", "codere_it", "coolbet", "draftkings", "everygame", "fanatics",
    "fanduel", "gtbets", "leovegas_se", "lowvig", "marathonbet", "mybookieag", "nordicbet",
    "onexbet", "pinnacle", "pmu_fr", "sport888", "tipico_de", "unibet_fr", "unibet_nl",
    "unibet_se", "williamhill", "williamhill_us", "winamax_de", "winamax_fr",
})  # fmt: skip

#: Second-half markets are posted pre-game by very few books (DraftKings and FanDuel in season
#: 2026); the real 2nd-half market opens at halftime and is not captured.
FEW_BOOKS_PERIODS = frozenset({"h2"})

#: Polymarket prices beyond this are a no-bid placeholder (nba.export.reader, the same floor).
POLYMARKET_FLOOR = -1000
UNUSABLE_PM = "polymarket_placeholder"
#: the other side(s) of a pairing that holds a placeholder: not a live two-sided price either
PARTNER_PM = "partner_placeholder"

CONSENSUS_BOOK = "consensus"

COLUMNS: list[tuple[str, str]] = [
    ("game_id", "VARCHAR"),
    ("tipoff", "TIMESTAMP"),
    ("market", "VARCHAR"),  # vendor key, e.g. spreads_h1
    ("period", "VARCHAR"),  # game | h1 | h2
    ("market_kind", "VARCHAR"),  # moneyline | moneyline_3way | spread | total
    ("book", "VARCHAR"),  # vendor book key, or 'consensus'
    ("book_type", "VARCHAR"),  # sportsbook | exchange | unknown | consensus
    ("side", "VARCHAR"),  # home | away | draw | over | under
    ("point", "DOUBLE"),  # as stored: spread from this side's view; total line; NULL moneyline
    ("pair_point", "DOUBLE"),  # spreads: the HOME side's point; totals: the line; else NULL
    ("price_american", "INTEGER"),  # NULL on consensus rows
    ("implied_prob_raw", "DOUBLE"),  # vigged; consensus: median of the books' raw
    ("p_devig", "DOUBLE"),  # the market's chance after removing the margin; NULL if not pairable
    ("devig_outcomes", "INTEGER"),  # 2 or 3 when p_devig is set, else NULL
    ("snapshot_ts", "TIMESTAMP"),  # known-at: our clock when the quote arrived (naive UTC)
    ("snapshot_kind", "VARCHAR"),  # morning | t480 .. t5 | close | ondemandN; NULL on consensus
    ("last_update", "TIMESTAMP"),  # the book's own stamp when given
    ("minutes_before_tip", "DOUBLE"),
    ("is_latest", "BOOLEAN"),  # row of this (game, market, book)'s newest pre-tip snapshot
    ("n_books", "INTEGER"),  # consensus rows: books with every side at the consensus point
    ("few_books_pregame", "BOOLEAN"),  # second-half markets: pre-game quotes from few books
    ("unusable", "BOOLEAN"),
    ("unusable_reason", "VARCHAR"),
    ("paired_through", "TIMESTAMP"),  # cutoff used: min(export made_at, tip)
]


@dataclass(frozen=True)
class GameLinesBundle:
    rows: list[dict[str, Any]]
    #: quotes of these games/markets received at/after tip: by the capture's own stamps (SQL) plus
    #: those our own scheduled-tip gate drops
    excluded_post_tip: int
    status: str  # ok | absent | no_table | locked | not_requested | disabled | error:<type>
    excluded_after_made_at: int = 0  # pre-tip quotes received after the export's made_at


def american_to_prob(price: int) -> float:
    """Vigged implied probability of an American price."""
    return -price / (-price + 100.0) if price < 0 else 100.0 / (price + 100.0)


def devig(raw: Sequence[float]) -> list[float] | None:
    """Proportional de-vig: each raw probability over their sum; None unless the sum is > 0."""
    s = float(sum(raw))
    if s <= 0:
        return None
    return [float(p) / s for p in raw]


def book_type(book: str) -> str:
    """``exchange`` / ``sportsbook`` by the two allow-lists; any other key is ``unknown`` (kept as
    a row, never pooled into the consensus, counted in the manifest): a new vendor key fails
    closed (adversary m2, 2026-12-01)."""
    if book in EXCHANGES:
        return "exchange"
    if book in SPORTSBOOKS:
        return "sportsbook"
    return "unknown"


def unknown_books(rows: Sequence[dict[str, Any]]) -> dict[str, int]:
    """Rows per book key on neither list (manifest ``game_lines.unknown_books``)."""
    out: dict[str, int] = defaultdict(int)
    for r in rows:
        if r["book_type"] == "unknown":
            out[r["book"]] += 1
    return dict(sorted(out.items()))


def unusable_reason(book: str, price: int) -> str | None:
    if book.startswith("polymarket") and price < POLYMARKET_FLOOR:
        return UNUSABLE_PM
    return None


def pair_point(kind: str, side: str, point: float | None) -> float | None:
    """The point both sides of one pairing share: the home side's spread (home -6 pairs with away
    +6, so the away row's pair_point is -(+6) = -6), the total line, None for a moneyline."""
    if point is None or kind in ("moneyline", "moneyline_3way"):
        return None
    if kind == "spread":
        return float(point) if side == "home" else -float(point)
    return float(point)


def fetch_raw(
    odds: duckdb.DuckDBPyConnection | None, game_ids: Iterable[str]
) -> tuple[list[tuple[Any, ...]], int, str]:
    """The one read of the capture store: every quote of ``game_ids`` in the markets above.
    Returns (rows, n_post_tip, status). Rows: (game_id, market, book, side, point, price,
    received_at, snapshot_kind, last_update, tipoff, commence_time)."""
    if odds is None:
        return [], 0, "absent"
    exists = odds.execute(
        "SELECT count(*) FROM information_schema.tables WHERE table_name = ?", [LINES_TABLE]
    ).fetchone()
    if not exists or not exists[0]:
        return [], 0, "no_table"
    gids = sorted({g for g in game_ids if guard.game_id_allowed(g)})
    seasons = {guard.season_of_game_id(g) for g in gids}
    if guard.HOLDOUT_SEASON in seasons:
        raise guard.ExportRefused(f"game_lines: season {guard.HOLDOUT_SEASON} is never exported")
    if not gids:
        return [], 0, "ok"
    gm = ",".join("?" for _ in gids)
    mm = ",".join("?" for _ in MARKETS)
    where = f"game_id IN ({gm}) AND market IN ({mm})"
    params: list[Any] = [*gids, *MARKETS]
    post = odds.execute(
        f"SELECT count(*) FROM {LINES_TABLE} WHERE {where} "  # noqa: S608
        "AND NOT (received_at < tipoff AND received_at < commence_time)",
        params,
    ).fetchone()
    rows = odds.execute(
        "SELECT game_id, market, book, side, point, price_american, received_at, snapshot_kind, "  # noqa: S608
        f"last_update, tipoff, commence_time FROM {LINES_TABLE} WHERE {where} "
        "AND received_at < tipoff AND received_at < commence_time "
        "AND price_american IS NOT NULL AND side IS NOT NULL "
        "ORDER BY game_id, market, book, received_at, snapshot_kind, side, point",
        params,
    ).fetchall()
    return rows, int(post[0]) if post else 0, "ok"


def build_rows(
    raw: Sequence[tuple[Any, ...]],
    tips: dict[str, datetime],
    made_at: datetime,
    gate: dict[str, int] | None = None,
) -> list[dict[str, Any]]:
    """Book rows and consensus rows from :func:`fetch_raw` rows. ``tips``: our real tip per game
    (the export's ``games.tipoff``); a game not in ``tips`` is dropped. ``gate`` (optional) gets
    the counts this function's own known-at gate drops: ``tip_gate`` (at/after our tip or the
    row's own tip/start stamps) and ``after_made_at`` (pre-tip, after the export's made_at).
    No database access."""
    counts = gate if gate is not None else {}
    counts.setdefault("tip_gate", 0)
    counts.setdefault("after_made_at", 0)
    # newest quote per (game, market, book, side, point, kind), within the known-at cutoff
    newest: dict[tuple[Any, ...], tuple[Any, ...]] = {}
    for r in raw:
        gid, market, book, side, point, price, recv, kind, _lu, tip, start = r
        if gid not in tips or market not in MARKETS:
            continue
        if not (recv < tips[gid] and recv < tip and recv < start):
            counts["tip_gate"] += 1
            continue
        if recv > made_at:
            counts["after_made_at"] += 1
            continue
        if side not in SIDES[MARKETS[market][1]]:
            continue
        key = (gid, market, book, side, None if point is None else float(point), kind)
        if key not in newest or recv >= newest[key][6]:
            newest[key] = r
    # latest snapshot time per (game, market, book)
    latest: dict[tuple[str, str, str], datetime] = {}
    for (gid, market, book, *_), r in newest.items():
        k = (gid, market, book)
        if k not in latest or r[6] > latest[k]:
            latest[k] = r[6]
    rows: list[dict[str, Any]] = []
    for (gid, market, book, side, point, kind), r in newest.items():
        period, mkind, _n = MARKETS[market]
        price = int(r[5])
        reason = unusable_reason(book, price)
        tip = tips[gid]
        rows.append({
            "game_id": gid, "tipoff": tip, "market": market, "period": period,
            "market_kind": mkind, "book": book, "book_type": book_type(book), "side": side,
            "point": point, "pair_point": pair_point(mkind, side, point),
            "price_american": price, "implied_prob_raw": american_to_prob(price),
            "p_devig": None, "devig_outcomes": None, "snapshot_ts": r[6], "snapshot_kind": kind,
            "last_update": r[8], "minutes_before_tip": (tip - r[6]).total_seconds() / 60.0,
            "is_latest": r[6] == latest[(gid, market, book)], "n_books": None,
            "few_books_pregame": period in FEW_BOOKS_PERIODS,
            "unusable": reason is not None, "unusable_reason": reason,
            "paired_through": min(tip, made_at),
        })  # fmt: skip
    _fill_devig(rows)
    rows.extend(consensus_rows(rows))
    rows.sort(key=_order)
    return rows


def _order(r: dict[str, Any]) -> tuple[Any, ...]:
    return (
        r["game_id"], list(MARKETS).index(r["market"]), r["book_type"] == "consensus", r["book"],
        r["snapshot_ts"], r["snapshot_kind"] or "",
        r["pair_point"] if r["pair_point"] is not None else 0.0, r["side"],
    )  # fmt: skip


def _fill_devig(rows: list[dict[str, Any]]) -> None:
    """``p_devig`` per group (game, market, book, snapshot_ts, snapshot_kind, pair_point) that holds
    every side of its market exactly once and no unusable quote."""
    groups: dict[tuple[Any, ...], list[dict[str, Any]]] = defaultdict(list)
    for r in rows:
        groups[(r["game_id"], r["market"], r["book"], r["snapshot_ts"], r["snapshot_kind"],
                r["pair_point"])].append(r)  # fmt: skip
    for grp in groups.values():
        need = SIDES[grp[0]["market_kind"]]
        sides = [g["side"] for g in grp]
        if any(g["unusable"] for g in grp):
            for g in grp:  # adversary m3: a placeholder's partner is not a live price either
                if not g["unusable"]:
                    g["unusable"], g["unusable_reason"] = True, PARTNER_PM
            continue
        if len(sides) != len(need) or set(sides) != need:
            continue
        p = devig([g["implied_prob_raw"] for g in grp])
        if p is None:
            continue
        for g, v in zip(grp, p, strict=True):
            g["p_devig"], g["devig_outcomes"] = v, len(need)


def consensus_rows(rows: Sequence[dict[str, Any]]) -> list[dict[str, Any]]:
    """Per (game, market), sportsbooks only, each book's latest pre-tip snapshot:

    1. per pairing point, the books that quote every side there (usable quotes only);
    2. consensus point = the one with the most such books (tie: smaller spread between the sides'
       median raw probabilities, then the lower point); moneylines have one point (None);
    3. per side, the MEDIAN of those books' raw implied probabilities;
    4. proportional de-vig of the side medians.

    ``snapshot_ts`` = the newest snapshot that went in (its known-at)."""
    pool: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for r in rows:
        if r["book_type"] == "sportsbook" and r["is_latest"] and not r["unusable"]:
            pool[(r["game_id"], r["market"])].append(r)
    out: list[dict[str, Any]] = []
    for (gid, market), rs in sorted(pool.items()):
        mkind = MARKETS[market][1]
        need = sorted(SIDES[mkind])
        by_pt: dict[float | None, dict[str, dict[str, dict[str, Any]]]] = defaultdict(
            lambda: defaultdict(dict)
        )
        for r in rs:
            by_pt[r["pair_point"]][r["book"]][r["side"]] = r
        cands = []
        for pt, books in by_pt.items():
            full = {b: s for b, s in books.items() if set(s) == set(need)}
            if not full:
                continue
            med = {sd: statistics.median(full[b][sd]["implied_prob_raw"] for b in full)
                   for sd in need}  # fmt: skip
            gap = max(med.values()) - min(med.values())
            cands.append((-len(full), gap, pt if pt is not None else 0.0, pt, full, med))
        if not cands:
            continue
        _nb, _gap, _sort_pt, pt, full, med = min(cands, key=lambda c: c[:3])
        probs = devig([med[sd] for sd in need])
        used = [full[b][sd] for b in full for sd in need]
        ts = max(u["snapshot_ts"] for u in used)
        tip = used[0]["tipoff"]
        shown: list[float | None] = list(probs) if probs is not None else [None] * len(need)
        for sd, pd in zip(need, shown, strict=True):
            point = None
            if pt is not None:
                point = pt if (mkind != "spread" or sd == "home") else -pt
            out.append({
                "game_id": gid, "tipoff": tip, "market": market, "period": MARKETS[market][0],
                "market_kind": mkind, "book": CONSENSUS_BOOK, "book_type": "consensus",
                "side": sd, "point": point, "pair_point": pt, "price_american": None,
                "implied_prob_raw": med[sd], "p_devig": pd,
                "devig_outcomes": len(need) if probs is not None else None,
                "snapshot_ts": ts, "snapshot_kind": None, "last_update": None,
                "minutes_before_tip": (tip - ts).total_seconds() / 60.0, "is_latest": True,
                "n_books": len(full), "few_books_pregame": MARKETS[market][0] in FEW_BOOKS_PERIODS,
                "unusable": False, "unusable_reason": None,
                "paired_through": used[0]["paired_through"],
            })  # fmt: skip
    return out


def summary(rows: Sequence[dict[str, Any]]) -> dict[str, Any]:
    """Manifest block: games and books per market (latest snapshot), consensus coverage."""
    games: dict[str, set[str]] = defaultdict(set)
    books: dict[str, set[str]] = defaultdict(set)
    cons: dict[str, set[str]] = defaultdict(set)
    for r in rows:
        if r["book_type"] == "consensus":
            cons[r["market"]].add(r["game_id"])
            continue
        games[r["market"]].add(r["game_id"])
        if r["is_latest"]:
            books[r["market"]].add(r["book"])
    return {
        m: {"games": len(games[m]), "books": len(books[m]), "consensus_games": len(cons[m])}
        for m in MARKETS
        if games[m] or cons[m]
    }
