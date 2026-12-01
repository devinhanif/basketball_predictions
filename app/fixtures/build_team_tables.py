"""Synthetic team tables for the fixtures: ``game_lines`` and ``team_game_factors`` in the nightly export's own row shape.

Every number here is SYNTHETIC (fixed seed) and says nothing about any real team, price or game; the games, dates (2024) and teams are
the committed fixtures'. Two outputs:

  * ``fixtures/team_tables.json``: read by the replay ``Store``; the winner's consensus chance is the fixture slate's own ``market_home``
    (so the page does not contradict the bar above it);
  * ``fixtures/export_small/export.duckdb``: the two tables appended (and the manifest resealed), so ``ExportStore`` can be exercised.

Plants, so the tests can show they are never served: an exchange (kalshi), a polymarket placeholder, an unknown book, an older snapshot
of a sportsbook (``is_latest`` false), and a quote stamped after tip.

Run from the repo root:  app/api/.venv/bin/python app/fixtures/build_team_tables.py   (needs duckdb). Re-running is safe.
Contracts: docs/contracts/game_lines_export_v1.md and docs/contracts/team_game_factors_export_v1.md (on main).
"""

from __future__ import annotations

import hashlib
import json
import random
import statistics
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

import duckdb

HERE = Path(__file__).resolve().parent
Json = dict[str, Any]
BOOKS = ("draftkings", "fanduel", "pinnacle", "betmgm", "williamhill_us")
TWO_BOOK = ("draftkings", "fanduel")
MARKETS = (
    ("h2h", "game", "moneyline", ("home", "away")),
    ("spreads", "game", "spread", ("home", "away")),
    ("totals", "game", "total", ("over", "under")),
    ("h2h_h1", "h1", "moneyline", ("home", "away")),
    ("h2h_3_way_h1", "h1", "moneyline_3way", ("home", "away", "draw")),
    ("spreads_h1", "h1", "spread", ("home", "away")),
    ("totals_h1", "h1", "total", ("over", "under")),
    ("h2h_h2", "h2", "moneyline", ("home", "away")),
    ("spreads_h2", "h2", "spread", ("home", "away")),
    ("totals_h2", "h2", "total", ("over", "under")),
)
LINE_TYPES = {
    "game_id": "VARCHAR", "tipoff": "TIMESTAMP", "market": "VARCHAR", "period": "VARCHAR", "market_kind": "VARCHAR",
    "book": "VARCHAR", "book_type": "VARCHAR", "side": "VARCHAR", "point": "DOUBLE", "pair_point": "DOUBLE",
    "price_american": "INTEGER", "implied_prob_raw": "DOUBLE", "p_devig": "DOUBLE", "devig_outcomes": "INTEGER",
    "snapshot_ts": "TIMESTAMP", "snapshot_kind": "VARCHAR", "last_update": "TIMESTAMP", "minutes_before_tip": "DOUBLE",
    "is_latest": "BOOLEAN", "n_books": "INTEGER", "few_books_pregame": "BOOLEAN", "unusable": "BOOLEAN",
    "unusable_reason": "VARCHAR", "paired_through": "TIMESTAMP",
}  # fmt: skip
COUNTS = ("fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "oreb", "dreb", "tov", "pts")
FACTOR_TYPES: dict[str, str] = {
    "row_kind": "VARCHAR", "season": "INTEGER", "as_of_date": "DATE", "game_id": "VARCHAR", "game_date": "DATE",
    "team_id": "INTEGER", "opp_team_id": "INTEGER", "is_home": "BOOLEAN", "n_games": "INTEGER", "minutes": "DOUBLE",
    **{c: "INTEGER" for c in COUNTS}, **{f"opp_{c}": "INTEGER" for c in COUNTS},
    "poss": "DOUBLE", "opp_poss": "DOUBLE", "poss_source": "VARCHAR", "pace": "DOUBLE",
    **{c: "DOUBLE" for c in ("efg_pct", "tov_pct", "oreb_pct", "ft_rate", "ftm_per_fga", "opp_efg_pct", "opp_tov_pct", "opp_oreb_pct", "opp_ft_rate", "opp_ftm_per_fga")},
}  # fmt: skip


# ------------------------------------------------------------------ factors


def _game_counts(rng: random.Random, tilt: float) -> Json:
    fga = round(rng.gauss(88, 4))
    fgm = round(fga * (0.46 + 0.02 * tilt + rng.gauss(0, 0.03)))
    fg3a = round(rng.gauss(35, 4))
    fg3m = round(fg3a * (0.36 + rng.gauss(0, 0.05)))
    fta = round(rng.gauss(22, 4))
    ftm = round(fta * (0.78 + rng.gauss(0, 0.06)))
    return {
        "fgm": fgm, "fga": fga, "fg3m": fg3m, "fg3a": fg3a, "ftm": ftm, "fta": fta,
        "oreb": round(rng.gauss(10, 2.5)), "dreb": round(rng.gauss(34, 4)), "tov": round(rng.gauss(13, 3)),
        "pts": 2 * (fgm - fg3m) + 3 * fg3m + ftm,
    }  # fmt: skip


def _add(a: Json, b: Json) -> Json:
    return {k: a[k] + b[k] for k in a}


def _rates(own: Json, opp: Json, poss: float, opp_poss: float, minutes: float) -> Json:
    def efg(c: Json) -> float:
        return (c["fgm"] + 0.5 * c["fg3m"]) / c["fga"]

    def tov(c: Json) -> float:
        return c["tov"] / (c["fga"] + 0.44 * c["fta"] + c["tov"])

    return {
        "pace": 48 * ((poss + opp_poss) / 2) / (minutes / 5),
        "efg_pct": efg(own), "tov_pct": tov(own), "oreb_pct": own["oreb"] / (own["oreb"] + opp["dreb"]),
        "ft_rate": own["fta"] / own["fga"], "ftm_per_fga": own["ftm"] / own["fga"],
        "opp_efg_pct": efg(opp), "opp_tov_pct": tov(opp), "opp_oreb_pct": opp["oreb"] / (opp["oreb"] + own["dreb"]),
        "opp_ft_rate": opp["fta"] / opp["fga"], "opp_ftm_per_fga": opp["ftm"] / opp["fga"],
    }  # fmt: skip


def _poss(c: Json) -> float:
    return c["fga"] + 0.44 * c["fta"] - c["oreb"] + c["tov"]


def _row(
    kind: str, team: int, own: Json, opp: Json, n: int, **extra: Any
) -> Json:
    minutes = 240.0 * n
    poss, opp_poss = float(sum(_poss(c) for c in own["games"])), float(sum(_poss(c) for c in opp["games"]))
    o, p = own["sum"], opp["sum"]
    return {
        "row_kind": kind, "season": 2024, "as_of_date": None, "game_id": None, "game_date": None, "team_id": team,
        "opp_team_id": None, "is_home": None, "n_games": n, "minutes": minutes,
        **o, **{f"opp_{k}": v for k, v in p.items()}, "poss": poss, "opp_poss": opp_poss, "poss_source": "pbp",
        **_rates(o, p, poss, opp_poss, minutes), **extra,
    }  # fmt: skip


def _sim(rng: random.Random, tilt: float, n: int) -> tuple[Json, Json]:
    own = [_game_counts(rng, tilt) for _ in range(n)]
    opp = [_game_counts(rng, -tilt) for _ in range(n)]
    pack = lambda gs: {"games": gs, "sum": {k: sum(g[k] for g in gs) for k in COUNTS}}  # noqa: E731
    return pack(own), pack(opp)


def factor_rows(games: list[Json]) -> list[Json]:
    rows: list[Json] = []
    days = sorted({g["date"] for g in games})
    teams = sorted({t for g in games for t in (g["home_id"], g["away_id"])})
    first = date.fromisoformat(days[0])
    for d in days:
        for t in teams:
            n = 8 + (date.fromisoformat(d) - first).days // 2 + t % 5  # synthetic: how many earlier games this team has
            rng = random.Random(f"std|{t}|{d}")
            own, opp = _sim(rng, ((t % 7) - 3) / 3, n)
            rows.append(_row("season_to_date", t, own, opp, n, as_of_date=d))
    for g in games:
        if not g["final"]:
            continue
        rng = random.Random(f"game|{g['game_id']}")
        h, a = _game_counts(rng, 0.0), _game_counts(rng, 0.0)
        for side, team, mine, theirs, other in (
            ("home", g["home_id"], h, a, g["away_id"]),
            ("away", g["away_id"], a, h, g["home_id"]),
        ):
            own = {"games": [mine], "sum": mine}
            opp = {"games": [theirs], "sum": theirs}
            rows.append(
                _row("game", team, own, opp, 1, game_id=g["game_id"], game_date=g["date"], opp_team_id=other, is_home=side == "home")
            )
    return rows


# ------------------------------------------------------------------ lines


def american(p: float) -> int:
    p = min(max(p, 0.02), 0.98)
    return round(-100 * p / (1 - p)) if p >= 0.5 else round(100 * (1 - p) / p)


def raw(price: int) -> float:
    return -price / (-price + 100) if price < 0 else 100 / (price + 100)


def _ts(t: datetime) -> str:
    return t.isoformat(timespec="seconds") + "Z"


def line_rows(games: list[Json]) -> list[Json]:
    out: list[Json] = []
    for g in games:
        rng = random.Random(f"lines|{g['game_id']}")
        tip = datetime.fromisoformat(g["tip_utc"].replace("Z", "+00:00")).replace(tzinfo=None)
        snap = tip - timedelta(minutes=60)
        p_home = g["market_home"] if g.get("market_home") else 0.4 + 0.2 * rng.random()
        spread = -round((p_home - 0.5) * 28 * 2) / 2  # home handicap
        total = 215.5 + float(rng.randrange(0, 20)) + 0.5 * rng.randrange(0, 2)
        for market, period, kind, sides in MARKETS:
            books = TWO_BOOK if period == "h2" else BOOKS
            fair: dict[str, float]
            if kind == "moneyline_3way":
                fair = {"home": p_home * 0.9, "away": (1 - p_home) * 0.9, "draw": 0.1}
            elif kind == "moneyline":
                fair = {"home": p_home, "away": 1 - p_home}
            else:
                fair = {sides[0]: 0.5, sides[1]: 0.5}
            scale = {"game": 1.0, "h1": 0.5, "h2": 0.5}[period]
            home_pt = round(spread * scale * 2) / 2 if period != "game" else spread
            tot_pt = round(total * scale * 2) / 2 if period != "game" else total
            per_book: dict[str, dict[str, Json]] = {}
            for book in books:
                jit = rng.uniform(-0.012, 0.012)
                off = 0.5 if (book == "pinnacle" and kind in ("spread", "total")) else 0.0  # one book a half-point off, as real books are
                prices: dict[str, int] = {}
                for s in sides:
                    pf = min(max(fair[s] + (jit if s == sides[0] else -jit / (len(sides) - 1)), 0.03), 0.97)
                    prices[s] = american(pf + 0.024 / len(sides) * 1.0)
                devig = {s: raw(prices[s]) for s in sides}
                tot_raw = sum(devig.values())
                per_book[book] = {}
                for s in sides:
                    point = None
                    if kind == "spread":
                        point = (home_pt - off) if s == "home" else -(home_pt - off)
                    elif kind == "total":
                        point = tot_pt + off
                    per_book[book][s] = {
                        "side": s, "point": point, "pair_point": (home_pt - off) if kind == "spread" else (tot_pt + off if kind == "total" else None),
                        "price_american": prices[s], "implied_prob_raw": devig[s], "p_devig": devig[s] / tot_raw,
                    }  # fmt: skip
            base = {
                "game_id": g["game_id"], "tipoff": _ts(tip), "market": market, "period": period, "market_kind": kind,
                "devig_outcomes": len(sides), "snapshot_ts": _ts(snap), "snapshot_kind": "t60",
                "last_update": None, "minutes_before_tip": 60.0, "is_latest": True, "n_books": None,
                "few_books_pregame": period == "h2", "unusable": False, "unusable_reason": None, "paired_through": _ts(snap),
            }  # fmt: skip
            for book, bs in per_book.items():
                for s in sides:
                    out.append({**base, "book": book, "book_type": "sportsbook", "side": s, **bs[s]})
            # consensus: median of the books' raw probabilities at the most common pairing point, then proportional de-vig
            pts = [bs[sides[0]]["pair_point"] for bs in per_book.values()]
            cons_pt = max(set(pts), key=lambda x: (pts.count(x), -(x or 0)))
            at = [bs for bs in per_book.values() if bs[sides[0]]["pair_point"] == cons_pt]
            med = {s: statistics.median(b[s]["implied_prob_raw"] for b in at) for s in sides}
            tot_med = sum(med.values())
            for s in sides:
                ref = at[0][s]
                out.append(
                    {
                        **base, "book": "consensus", "book_type": "consensus", "side": s, "point": ref["point"], "pair_point": cons_pt,
                        "price_american": None, "implied_prob_raw": med[s], "p_devig": med[s] / tot_med, "snapshot_kind": None, "n_books": len(at),
                    }  # fmt: skip
                )
            if market == "h2h" and "market_home" in g and g["market_home"]:
                for r in out:  # tie the winner's consensus to the slate's own market number exactly
                    if r["game_id"] == g["game_id"] and r["market"] == "h2h" and r["book"] == "consensus":
                        r["p_devig"] = g["market_home"] if r["side"] == "home" else 1 - g["market_home"]
            if market == "h2h":
                # plants: never shown
                ex = per_book["draftkings"]
                for s in sides:
                    out.append({**base, "book": "kalshi", "book_type": "exchange", "side": s, **{**ex[s], "price_american": ex[s]["price_american"] + 4}})
                    out.append({**base, "book": "polymarket", "book_type": "exchange", "side": s, **ex[s], "p_devig": None, "unusable": True, "unusable_reason": "polymarket_placeholder"})
                    out.append({**base, "book": "mystery_book", "book_type": "unknown", "side": s, **ex[s]})
                    older = {**base, "snapshot_ts": _ts(snap - timedelta(minutes=120)), "snapshot_kind": "t180", "minutes_before_tip": 180.0, "is_latest": False}
                    out.append({**older, "book": "draftkings", "book_type": "sportsbook", "side": s, **{**ex[s], "price_american": ex[s]["price_american"] - 10}})
                    late = {**base, "snapshot_ts": _ts(tip + timedelta(minutes=5)), "minutes_before_tip": -5.0}
                    out.append({**late, "book": "fanduel", "book_type": "sportsbook", "side": s, **{**ex[s], "price_american": 999}})
    return out


# ------------------------------------------------------------------ output


def slate_games() -> list[Json]:
    games: list[Json] = []
    for f in sorted((HERE / "slates").glob("*.json")):
        d = json.loads(f.read_text())
        for g in d["games"]:
            games.append(
                {
                    "game_id": g["game_id"], "date": d["date"], "tip_utc": g["tip_utc"], "home_id": g["home"]["id"], "away_id": g["away"]["id"],
                    "final": True, "market_home": g["win_probability"].get("market_home"),
                }  # fmt: skip
            )
    return games


def export_small_games() -> list[Json]:
    con = duckdb.connect(str(HERE / "export_small" / "export.duckdb"), read_only=True)
    try:
        rows = con.execute("SELECT game_id, game_date, tipoff, home_team, away_team, final FROM games ORDER BY game_date, game_id").fetchall()
    finally:
        con.close()
    return [
        {"game_id": r[0], "date": r[1].isoformat(), "tip_utc": r[2].isoformat() + "Z", "home_id": int(r[3]), "away_id": int(r[4]), "final": bool(r[5])}
        for r in rows
    ]  # fmt: skip


def _json_safe(rows: list[Json]) -> list[Json]:
    return [{k: (round(v, 6) if isinstance(v, float) else v) for k, v in r.items()} for r in rows]


def write_json() -> None:
    games = slate_games()
    doc = {
        "synthetic": True,
        "note": "SYNTHETIC rows in the export's own shape (fixtures/build_team_tables.py): every number is made up. Games, dates and the winner's market chance are the fixture slates'.",
        "game_lines": _json_safe(line_rows(games)),
        "team_game_factors": _json_safe(factor_rows(games)),
    }
    (HERE / "team_tables.json").write_text(json.dumps(doc, separators=(",", ":")))
    print("team_tables.json:", len(doc["game_lines"]), "line rows,", len(doc["team_game_factors"]), "factor rows")


def _create(con: duckdb.DuckDBPyConnection, table: str, types: dict[str, str], rows: list[Json]) -> None:
    con.execute(f"DROP TABLE IF EXISTS {table}")
    con.execute(f"CREATE TABLE {table} ({', '.join(f'{c} {t}' for c, t in types.items())})")
    cols = list(types)
    con.executemany(f"INSERT INTO {table} VALUES ({', '.join('?' for _ in cols)})", [[r.get(c) for c in cols] for r in rows])


def write_export_small() -> None:
    games = export_small_games()
    lines, factors = line_rows(games), factor_rows(games)
    path = HERE / "export_small" / "export.duckdb"
    con = duckdb.connect(str(path))
    try:
        _create(con, "game_lines", LINE_TYPES, lines)
        _create(con, "team_game_factors", FACTOR_TYPES, factors)
        con.execute("CHECKPOINT")
    finally:
        con.close()
    mp = HERE / "export_small" / "manifest.json"
    m = json.loads(mp.read_text())
    data = path.read_bytes()
    m["files"]["export.duckdb"] = {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
    m["row_counts"]["game_lines"], m["row_counts"]["team_game_factors"] = len(lines), len(factors)
    m["game_lines"] = {"status": "ok", "n_rows": len(lines)}
    m["team_game_factors"] = {"status": "ok", "season": 2024, "game_rows": sum(r["row_kind"] == "game" for r in factors)}
    m["fixture_note"] = str(m.get("fixture_note", "")) + "; game_lines and team_game_factors (synthetic) added by app/fixtures/build_team_tables.py"
    m["fixture_note"] = "; ".join(dict.fromkeys(m["fixture_note"].split("; ")))
    mp.write_text(json.dumps(m, indent=1, sort_keys=True))
    print("export_small: ", len(lines), "line rows,", len(factors), "factor rows")


if __name__ == "__main__":
    write_json()
    write_export_small()
