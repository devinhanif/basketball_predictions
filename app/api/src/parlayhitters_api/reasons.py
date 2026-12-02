# ruff: noqa: E501
"""What the forecast is looking at: up to three facts about one prop, from a fixed list of templates, filled only from stored data.

Not a ranking and not an account of the model. The templates run in one fixed order (minutes, role, a teammate out, the opponent's
pace) and the first three that can be filled are shown; none is ordered by how much it matters. There is no free text: every sentence below
is one of four templates with stored numbers put in. No percent and no hit count ("N of his last M" about a stat) can come out of
them; the one count is the role fact (games started), which is not a stat line.

Rules this module keeps:
  * a prop with no checked chance at its posted line has no block (the answer is "not available", never an error);
  * known-at: every item carries the time its fact was known, and an item known after the forecast's own made-at is dropped;
  * no season-2025 game is in any average: only games of the same season as the game being forecast are counted, and the holdout season
    is refused by name as well (the box history holds 2025 rows for display; they are display only);
  * a teammate who is out gets a direction (and nothing else) only where the export's ``teammate_sits`` row for that pair and stat
    carries a rule word that allows it: the frozen word is HELPS, only for points and rebounds, and rebounds say "uncertain size".
    Assists and threes never get one; no size is ever stated here (the team-level points bump stays on the Explore picker).
Built here, in one function (``build_reasons``); the route and both screens only carry it.
"""

from __future__ import annotations

import re
from datetime import date, datetime, timedelta
from typing import Any, Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel

from .breakdown import AVAIL_LEAD, MAX_TEAMMATES, ROTATION_MIN, Context
from .export_verify import HOLDOUT_SEASON
from .forecast import shown_probs
from .knows import _when, pre_tip_reports, pre_tip_snapshots
from .scenarios import FLAT_BELOW
from .trackrecord import MODEL_LOCK_FROM

Json = dict[str, Any]
Kind = Literal["minutes", "role", "teammate_out", "pace"]

HEADING = "What the forecast is looking at"
NOTE = (
    "These are the inputs we can show, not a full account. Most of what moves a player's night is "
    "minutes, and nobody knows those before tip."
)
#: The fixed order of the templates, and the most that are shown.
ORDER: tuple[Kind, ...] = ("minutes", "role", "teammate_out", "pace")
MAX_ITEMS = 3
#: Fewer games than this and an average or a count of starts is not worth a sentence.
MIN_GAMES = 5
LAST_N = 10
#: The only rule word that lets a direction be said, and the stats it holds for (T526 / T526-a: points survived, rebounds wounded).
SAYS_DIRECTION = "HELPS"
DIRECTION_STATS = ("pts", "reb")
#: The picker's words (web/src/sits.ts DIR_WORD).
DIR_WORD = {"up": "higher", "down": "lower", "flat": "about the same"}
STAT_WORD = {"pts": "points", "reb": "rebounds"}
ET = ZoneInfo("America/New_York")


class Reason(BaseModel):
    kind: Kind
    text: str
    #: When the fact was known: an instant (UTC, with a "T") or, for facts about games already played, the date of the last game counted.
    known_at: str
    #: The export tables the fact was read from.
    source: str


class Reasons(BaseModel):
    game_id: str
    player_id: int
    stat: str
    available: bool
    heading: str
    note: str
    #: When the forecast beside these facts was made (None where the data does not say).
    made_at: str | None
    items: list[Reason]


def _ordinal(n: int) -> str:
    if 10 <= n % 100 <= 20:
        return f"{n}th"
    return f"{n}{ {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th') }"


def _clock(utc: str) -> str:
    """ "6:15 pm ET" from an ISO UTC time."""
    t = datetime.fromisoformat(utc.replace("Z", "+00:00")).astimezone(ET)
    return f"{t.hour % 12 or 12}:{t:%M} {'am' if t.hour < 12 else 'pm'} ET"


def _end_of_day(d: str) -> datetime:
    """The end of an Eastern date, in UTC: games played on that date were over by then."""
    nxt = date.fromisoformat(d) + timedelta(days=1)
    return datetime(nxt.year, nxt.month, nxt.day, tzinfo=ET).astimezone(ZoneInfo("UTC"))


def known_by(known_at: str, made: datetime | None) -> bool:
    """False when the fact was only known after the forecast was made. A date means the end of that Eastern day. Unreadable is not known."""
    if "T" in known_at:
        t = _when(known_at)
    else:
        try:
            t = _end_of_day(known_at)
        except ValueError:
            return False
    return t is not None and (made is None or t <= made)


def made_at(store: Any, g: Json, pl: Json, stat: str) -> str | None:
    """When the shown forecast was made: its stored snapshot, else the stamp's own "made ...Z", else not known."""
    for s in pre_tip_snapshots(store, (g["game_id"], int(pl["player_id"]), stat))[0]:
        if s.get("shown"):
            return str(s["made_at"])
    m = re.search(
        r"\bmade (\d{4}-\d\d-\d\dT[\d:]+Z)", str(pl["props"][stat]["forecast"].get("stamp", ""))
    )
    return m.group(1) if m else None


def has_checked_chance(prop: Json, stat: str) -> bool:
    """A checked chance at the posted line: the calibrated number (line_cal at its line, or a rung_cal entry), not the model's own."""
    return shown_probs(prop, float(prop["line"]), stat).source in ("line_cal", "rung_cal")


def recent_rows(ctx: Context) -> list[Any]:
    """The games he played this season before tonight, newest last, at most LAST_N. Season 2025 is never in it."""
    rows = [r for r in ctx.all_prior if r.season == ctx.season and r.season != HOLDOUT_SEASON]
    return rows[-LAST_N:]


def _minutes(ctx: Context, prop: Json, made: str | None, rows: list[Any]) -> Reason | None:
    proj = prop["forecast"].get("proj_minutes")
    if proj is None or float(proj) <= 0 or made is None or len(rows) < MIN_GAMES:
        return None
    avg = sum(r.minutes for r in rows) / len(rows)
    span = (
        f"his last {LAST_N} games" if len(rows) == LAST_N else f"his {len(rows)} games this season"
    )
    return Reason(
        kind="minutes",
        text=f"Projected for {round(float(proj))} minutes tonight; he has averaged {round(avg)} over {span}.",
        known_at=made,
        source="prop_grids.proj_minutes, box_scores",
    )


def _role(ctx: Context, prop: Json, made: str | None, rows: list[Any]) -> Reason | None:
    if len(rows) < MIN_GAMES:
        return None
    started = sum(1 for r in rows if r.starter)
    return Reason(
        kind="role",
        text=f"Started {started} of his last {len(rows)} games.",
        known_at=rows[-1].date,
        source="box_scores",
    )


def _list(names: list[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


def _direction_clause(
    store: Any, g: Json, ctx: Context, stat: str, mate: int, name: str
) -> str | None:
    """The export's own word for this teammate and stat: a direction (and "uncertain size" for rebounds), only where the rule word allows it."""
    if stat not in DIRECTION_STATS or (bool(g.get("final")) and str(g["date"]) >= MODEL_LOCK_FROM):
        return None
    for r in getattr(store, "sits_rows", {}).get(str(g["game_id"]), []):
        if (
            int(r["sitter_id"]) == mate
            and int(r["player_id"]) == ctx.pid
            and r["stat"] == stat
            and r.get("rule_word") == SAYS_DIRECTION
            and r.get("delta_mean") is not None
        ):
            d = float(r["delta_mean"])
            word = DIR_WORD["up" if d >= FLAT_BELOW else "down" if d <= -FLAT_BELOW else "flat"]
            size = " (uncertain size)" if stat == "reb" else ""
            return (
                f"With {name} out, the model's {STAT_WORD[stat]} forecast for him is {word}{size}."
            )
    return None


def _teammates(
    store: Any, g: Json, ctx: Context, stat: str, made: datetime | None
) -> Reason | None:
    tip = _when(g["tip_utc"])
    if tip is None:
        return None
    cutoff = tip - AVAIL_LEAD
    if made is not None and made < cutoff:
        cutoff = made  # only what the shown forecast could have seen
    latest: dict[int, Json] = {}
    for r in pre_tip_reports(store, g)[0]:
        at = _when(r["at_utc"])
        if at is None or at > cutoff or int(r["player_id"]) == ctx.pid:
            continue
        prev = latest.get(int(r["player_id"]))
        if prev is None or r["at_utc"] >= prev["at_utc"]:
            latest[int(r["player_id"])] = r
    out: list[tuple[int, str, str]] = []
    for pid in sorted(latest):
        rep = latest[pid]
        if rep["status"] != "out":
            continue
        rows = [r for r in ctx.h.logs.get(pid, []) if r.date < ctx.date and r.season == ctx.season]
        if not rows or rows[-1].team != ctx.team:
            continue  # not (known to be) a teammate of his this season
        recent = rows[-LAST_N:]
        name = ctx.h.name(pid)
        if sum(r.minutes for r in recent) / len(recent) < ROTATION_MIN or name is None:
            continue
        out.append((pid, name, rep["at_utc"]))
    out = out[:MAX_TEAMMATES]
    if not out:
        return None
    report_at = max(o[2] for o in out)
    names = [o[1] for o in out]
    text = f"{_list(names)} {'is' if len(names) == 1 else 'are'} out tonight, per the {_clock(report_at)} report."
    for pid, name, _ in out:
        extra = _direction_clause(store, g, ctx, stat, pid, name)
        if extra is not None:
            text += f" {extra}"
    return Reason(
        kind="teammate_out", text=text, known_at=report_at, source="injury_report, teammate_sits"
    )


def _pace(store: Any, g: Json, pl: Json) -> Reason | None:
    opp = g["away"] if pl["side"] == "home" else g["home"]
    day = str(g["date"])
    pr = getattr(store, "team_tables", None)
    row = None if pr is None else pr.pace_rank(day, int(opp["id"]))
    if row is None or row["n_games"] < MIN_GAMES or row["rank"] < 1:
        return None
    through = (date.fromisoformat(day) - timedelta(days=1)).isoformat()
    return Reason(
        kind="pace",
        text=(
            f"{opp['abbr']} has played the {_ordinal(row['rank'])}-fastest pace of {row['of']} teams "
            f"this season, over {row['n_games']} games."
        ),
        known_at=through,
        source="team_game_factors",
    )


def build_reasons(store: Any, g: Json, pl: Json, stat: str) -> Reasons:
    """The block for one prop: at most MAX_ITEMS facts from the fixed templates, or none (``available`` False)."""
    prop = pl["props"][stat]
    made = made_at(store, g, pl, stat)
    out = Reasons(
        game_id=str(g["game_id"]),
        player_id=int(pl["player_id"]),
        stat=stat,
        available=False,
        heading=HEADING,
        note=NOTE,
        made_at=made,
        items=[],
    )
    if not has_checked_chance(prop, stat):
        return out
    hist = getattr(store, "history", None)
    ctx = Context(hist, g, pl, None) if hist is not None else None
    made_t = None if made is None else _when(made)
    rows = [] if ctx is None else recent_rows(ctx)
    items: list[Reason | None] = []
    for kind in ORDER:
        if kind == "pace":
            items.append(_pace(store, g, pl))
        elif ctx is None:
            items.append(None)
        elif kind == "minutes":
            items.append(_minutes(ctx, prop, made, rows))
        elif kind == "role":
            items.append(_role(ctx, prop, made, rows))
        else:
            items.append(_teammates(store, g, ctx, stat, made_t))
    kept = [i for i in items if i is not None and known_by(i.known_at, made_t)]
    out.items = kept[:MAX_ITEMS]
    out.available = bool(out.items)
    return out
