"""One-off sportsbook BACKFILL (the-odds-api.com historical) of the season-2026 games the live
capture missed.

``python -m nba.odds.backfill {targets,plan,run} [--data-root DIR]``

* ``targets`` reads the live stores READ-ONLY (``game_tips``, ``live_book_odds``, ``games`` team
  ids; counts and times only, no outcome, no forecast) and writes the reviewable target list.
* ``plan`` (the dry run) prices every request with the vendor's formula and prints requests, credits
  by market, by date and the total. It never builds a client and never reads the key.
* ``run`` fetches, at most one request per second, into a NEW store.

Standing rule (DECISIONS 2026-12-02), enforced here:

* rows go to ``odds_backfill.duckdb`` table ``book_odds_backfill`` only, with ``capture_mode =
  'backfill'``, the vendor's ``snapshot_ts`` and our ``fetched_at``; :func:`assert_backfill_db`
  refuses ``market_asof.duckdb``, ``odds_history.duckdb``, ``nba.duckdb`` and every store of a live
  writer, and nothing in this module names ``live_book_odds`` in a write;
* season 2026 regular-season game ids only (``00226...``); the frozen holdout 2025 is refused;
* the run stops at once on HTTP 401/403, on the credit cap (own ledger, events calls included), and
  after ``max_consecutive_failures`` failed items in a row; HTTP 429 backs off (client schedule).

Read-only with respect to the vendor: GET on ``/historical/sports/{sport}/events`` and
``/historical/sports/{sport}/events/{id}/odds`` only, through :class:`HistoricalClient`.
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
import time
from collections import Counter
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import duckdb
import polars as pl
import yaml

from nba.odds.history_pull import PullState
from nba.odds.the_odds_api import (
    HOLDOUT_SEASON,
    ROOT,
    ROW_SCHEMA,
    AuthError,
    CreditBudgetExceeded,
    EventMatchError,
    GameRef,
    HistoricalClient,
    HistoryConfig,
    HistoryError,
    HoldoutRefused,
    KeyMissingError,
    RequestRejected,
    UnreachableError,
    default_resolver,
    load_config,
    load_raw,
    match_event,
    parse_event_odds,
    parse_events,
)
from nba.odds.theoddsapi import NameResolver

log = logging.getLogger("nba.odds.backfill")

CONFIG_PATH = ROOT / "configs" / "odds_backfill.yaml"
TABLE = "book_odds_backfill"
CAPTURE_MODE = "backfill"
REGULAR_SEASON_PREFIX = "00226"
PROP_MARKETS = ("player_points", "player_rebounds", "player_assists", "player_threes")
CORE_MARKETS = ("h2h", "spreads", "totals")
#: stores owned by another writer (or frozen): never opened for writing by this module
FORBIDDEN_DB_NAMES = frozenset(
    {"market_asof.duckdb", "odds_history.duckdb", "nba.duckdb", "kalshi.duckdb", "lineups.duckdb"}
)
DDL = f"""
CREATE TABLE IF NOT EXISTS {TABLE} (
    source VARCHAR, season INTEGER, game_id VARCHAR, event_id VARCHAR, snapshot_kind VARCHAR,
    requested_at TIMESTAMP, snapshot_ts TIMESTAMP, book VARCHAR, market VARCHAR,
    outcome_name VARCHAR, player_name VARCHAR, player_id BIGINT, side VARCHAR, point DOUBLE,
    price_american INTEGER, implied_prob_raw DOUBLE, implied_prob DOUBLE, last_update TIMESTAMP,
    raw_file VARCHAR, capture_mode VARCHAR NOT NULL CHECK (capture_mode = 'backfill'),
    fetched_at TIMESTAMP NOT NULL, request_scope VARCHAR, tipoff TIMESTAMP
)
"""

#: survey causes (docs/reviews/capture_gaps_backfill_survey_2026-12-02.md), by game_date range
CAUSES: tuple[tuple[date, date, str], ...] = (
    (date(2026, 10, 20), date(2026, 10, 26), "opening week: store-lock fights, OOM kills, "
     "unmatched events"),
    (date(2026, 11, 1), date(2026, 11, 12), "not traced: one missed 5-minute close tick"),
    (date(2026, 11, 14), date(2026, 11, 16), "vendor key deactivated (HTTP 401 DEACTIVATED_KEY)"),
    (date(2026, 11, 24), date(2026, 11, 30), "Mac asleep on battery"),
)  # fmt: skip


def cause_for(d: date) -> str:
    for lo, hi, why in CAUSES:
        if lo <= d <= hi:
            return why
    return "not traced"


class BackfillRefused(HistoryError):
    """A target, store or plan broke the backfill rules; nothing was requested."""


# ----------------------------------------------------------------------------------------------
# Config
# ----------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class SnapSpec:
    kind: str
    minutes_before_tip: int
    markets: tuple[str, ...]
    regions: tuple[str, ...] = ()
    #: named books instead of regions; the vendor bills each group of up to 10 books as ONE region
    bookmakers: tuple[str, ...] = ()

    def __post_init__(self) -> None:
        if bool(self.regions) == bool(self.bookmakers):
            raise ValueError(f"snapshot {self.kind}: give exactly one of regions or bookmakers")

    @property
    def billing_units(self) -> int:
        return -(-len(self.bookmakers) // 10) if self.bookmakers else len(self.regions)

    @property
    def label(self) -> str:
        return (
            "books=" + "+".join(self.bookmakers)
            if self.bookmakers
            else "regions=" + "+".join(self.regions)
        )


@dataclass(frozen=True)
class BackfillConfig:
    snapshots: tuple[SnapSpec, ...]
    targets_file: Path
    out_db: Path
    raw_dir: Path
    state_path: Path
    ledger_path: Path
    max_credits: int = 30_000
    min_server_remaining: int = 100_000
    cost_per_market_region: int = 10
    cost_events_list: int = 1
    min_interval_s: float = 1.0
    max_consecutive_failures: int = 3
    max_429_waits: int = 6
    backoff_429_s: float = 5.0
    close_skip_if_live_lead_le_min: float = 10.0
    season: int = 2026

    def spec(self, kind: str) -> SnapSpec:
        for s in self.snapshots:
            if s.kind == kind:
                return s
        raise ValueError(f"unknown backfill snapshot kind {kind!r}")

    def history_config(self, base: HistoryConfig | None = None) -> HistoryConfig:
        """The shared client's config pointed at THIS backfill's raw dir, ledger and cap."""
        return replace(
            base or load_config(),
            raw_dir=self.raw_dir,
            ledger_path=self.ledger_path,
            state_path=self.state_path,
            out_db=self.out_db,
            max_credits=self.max_credits,
            min_server_remaining=self.min_server_remaining,
            cost_per_market_region=self.cost_per_market_region,
            cost_events_list=self.cost_events_list,
            min_interval_s=self.min_interval_s,
            max_429_waits=self.max_429_waits,
            backoff_429_s=self.backoff_429_s,
            us_ex_from=None,
        )


def load_backfill_config(path: Path | None = None, data_root: Path | None = None) -> BackfillConfig:
    """``configs/odds_backfill.yaml``; data paths resolve against ``data_root`` (default: the repo
    root).

    ``targets_file`` is a repo file and always resolves against the repo root.
    """
    raw: dict[str, Any] = yaml.safe_load((path or CONFIG_PATH).read_text()) or {}
    droot = data_root or ROOT

    def dpath(v: str) -> Path:
        p = Path(v)
        return p if p.is_absolute() else droot / p

    snaps = tuple(
        SnapSpec(
            str(k),
            int(v["minutes_before_tip"]),
            tuple(str(m) for m in v["markets"]),
            tuple(str(r) for r in v.get("regions") or ()),
            tuple(str(b) for b in v.get("bookmakers") or ()),
        )
        for k, v in (raw.get("snapshots") or {}).items()
    )
    tf = Path(str(raw.get("targets_file", "configs/odds_backfill_targets.json")))
    cfg = BackfillConfig(
        snapshots=snaps,
        targets_file=tf if tf.is_absolute() else ROOT / tf,
        out_db=dpath(str(raw["out_db"])),
        raw_dir=dpath(str(raw["raw_dir"])),
        state_path=dpath(str(raw["state_path"])),
        ledger_path=dpath(str(raw["ledger_path"])),
        **{
            k: type(getattr(BackfillConfig, k))(raw[k])
            for k in (
                "max_credits",
                "min_server_remaining",
                "cost_per_market_region",
                "cost_events_list",
                "min_interval_s",
                "max_consecutive_failures",
                "max_429_waits",
                "backoff_429_s",
                "close_skip_if_live_lead_le_min",
                "season",
            )
            if k in raw
        },
    )
    if cfg.season == HOLDOUT_SEASON:
        raise HoldoutRefused(
            f"season {HOLDOUT_SEASON} is the frozen holdout and is never requested"
        )
    return cfg


def assert_backfill_db(path: Path) -> Path:
    """Refuse any store another writer owns (or a frozen rule reads). Returns the resolved path."""
    p = Path(path).expanduser().resolve()
    if p.name in FORBIDDEN_DB_NAMES:
        raise BackfillRefused(f"refusing to write {p.name}: it belongs to another writer")
    if p.suffix != ".duckdb" or "backfill" not in p.name:
        raise BackfillRefused(f"backfill store must be a *backfill*.duckdb file, not {p.name}")
    why = _hard_link_problem(p)
    if why:
        raise BackfillRefused(f"refusing to write {why}")
    return p


#: stores of other writers by path, for the inode check (a hard link defeats a name check)
FORBIDDEN_DB_PATHS: tuple[Path, ...] = (
    ROOT / "data" / "markets" / "market_asof.duckdb",
    ROOT / "data" / "odds" / "odds_history.duckdb",
    ROOT / "nba.duckdb",
    ROOT / "data" / "kalshi" / "kalshi.duckdb",
    ROOT / "data" / "lineups" / "lineups.duckdb",
)


def _hard_link_problem(p: Path, forbidden: Sequence[Path] = FORBIDDEN_DB_PATHS) -> str | None:
    """Adversary 2026-12-02, minor 1: an existing target with more than one link, or with the
    (device, inode) of another writer's store, is refused. A missing target is fine."""
    try:
        st = p.stat()
    except OSError:
        return None
    if st.st_nlink > 1:
        return f"{p.name}: it has {st.st_nlink} hard links (a backfill store has exactly one)"
    for q in forbidden:
        try:
            sq = q.stat()
        except OSError:
            continue
        if (sq.st_dev, sq.st_ino) == (st.st_dev, st.st_ino):
            return f"{p.name}: it is the same file as {q}"
    return None


# ----------------------------------------------------------------------------------------------
# Targets (read-only on the live stores)
# ----------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Target:
    game_id: str
    season: int
    game_date: date
    tipoff_utc: datetime
    home_team: int
    away_team: int
    need_t60: bool
    need_close: bool
    live_last_core_lead_min: float | None  # last pre-tip core-market capture, minutes before tip
    cause: str

    @property
    def game(self) -> GameRef:
        return GameRef(self.game_id, self.season, self.home_team, self.away_team, self.tipoff_utc)

    def to_json(self) -> dict[str, Any]:
        return {
            "game_id": self.game_id,
            "season": self.season,
            "game_date": self.game_date.isoformat(),
            "tipoff_utc": self.tipoff_utc.isoformat(),
            "home_team": self.home_team,
            "away_team": self.away_team,
            "need_t60": self.need_t60,
            "need_close": self.need_close,
            "live_last_core_lead_min": self.live_last_core_lead_min,
            "cause": self.cause,
        }

    @staticmethod
    def from_json(d: dict[str, Any]) -> Target:
        lead = d.get("live_last_core_lead_min")
        return Target(
            str(d["game_id"]),
            int(d["season"]),
            date.fromisoformat(str(d["game_date"])),
            datetime.fromisoformat(str(d["tipoff_utc"])),
            int(d["home_team"]),
            int(d["away_team"]),
            bool(d["need_t60"]),
            bool(d["need_close"]),
            None if lead is None else float(lead),
            str(d.get("cause", "")),
        )


def _connect_ro(path: Path, tries: int = 60) -> duckdb.DuckDBPyConnection:
    last: Exception | None = None
    for _ in range(tries):
        try:
            return duckdb.connect(str(path), read_only=True)
        except duckdb.IOException as exc:  # a live writer holds it for a moment
            last = exc
            time.sleep(2.0)
    raise HistoryError(f"could not open {path.name} read-only: {type(last).__name__}")


TARGET_SQL = """
WITH pin_t60_ok AS (
  SELECT b.game_id FROM live_book_odds b JOIN g USING (game_id)
  WHERE b.book = 'pinnacle' AND b.snapshot_kind = 't60' AND b.market IN ({props})
    AND b.received_at < g.tipoff AND g.tipoff - b.received_at >= INTERVAL 55 MINUTE
  GROUP BY 1),
close_ok AS (
  SELECT b.game_id FROM live_book_odds b JOIN g USING (game_id)
  WHERE b.snapshot_kind = 'close' AND b.market IN ({core}) AND b.received_at < g.tipoff
  GROUP BY 1),
last_core AS (
  SELECT b.game_id, max(b.received_at) AS lr FROM live_book_odds b JOIN g USING (game_id)
  WHERE b.market IN ({core}) AND b.received_at < g.tipoff GROUP BY 1)
SELECT g.game_id, g.game_date, g.tipoff,
       p.game_id IS NULL AS need_t60, c.game_id IS NULL AS need_close,
       epoch(g.tipoff - l.lr) / 60.0 AS lead_min
FROM g LEFT JOIN pin_t60_ok p USING (game_id) LEFT JOIN close_ok c USING (game_id)
LEFT JOIN last_core l USING (game_id)
ORDER BY g.tipoff, g.game_id
"""


def build_targets(
    lineups_db: Path, market_db: Path, games_db: Path, now_utc: datetime, season: int = 2026
) -> list[Target]:
    """Every tipped season-``season`` regular-season game missing the Pinnacle T-60 props window
    (frozen-rule shape: t60, received before tip with >= 55 minutes' lead) or a pre-tip ``close``
    core-market capture. All three stores are opened ``read_only=True`` and closed at once."""
    if season == HOLDOUT_SEASON:
        raise HoldoutRefused(f"season {HOLDOUT_SEASON} is the frozen holdout")
    prefix = f"002{season % 100:02d}"
    lc = _connect_ro(lineups_db)
    try:
        tips = lc.execute(
            "SELECT game_id, game_date, tipoff FROM game_tips "
            "WHERE starts_with(game_id, ?) AND tipoff < ? ORDER BY tipoff",
            [prefix, now_utc],
        ).fetchall()
    finally:
        lc.close()
    gc = _connect_ro(games_db)
    try:
        teams = {
            str(r[0]): (int(r[1]), int(r[2]), int(r[3]))
            for r in gc.execute(
                "SELECT game_id, season, home_team, away_team FROM games WHERE season = ?",
                [season],
            ).fetchall()
        }
    finally:
        gc.close()
    mc = _connect_ro(market_db)
    try:
        mc.execute("CREATE TEMP TABLE g (game_id VARCHAR, game_date DATE, tipoff TIMESTAMP)")
        if tips:
            mc.executemany("INSERT INTO g VALUES (?, ?, ?)", tips)
        q = TARGET_SQL.format(
            props=",".join(f"'{m}'" for m in PROP_MARKETS),
            core=",".join(f"'{m}'" for m in CORE_MARKETS),
        )
        rows = mc.execute(q).fetchall()
    finally:
        mc.close()
    out: list[Target] = []
    for gid, gdate, tip, need_t60, need_close, lead in rows:
        if not (need_t60 or need_close):
            continue
        if gid not in teams:
            raise BackfillRefused(f"game {gid} has no season-{season} row with team ids")
        s, home, away = teams[gid]
        out.append(
            Target(
                str(gid),
                s,
                gdate,
                tip,
                home,
                away,
                bool(need_t60),
                bool(need_close),
                None if lead is None else round(float(lead), 1),
                cause_for(gdate),
            )  # fmt: skip
        )
    return out


def write_targets(path: Path, targets: Sequence[Target], meta: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps({"meta": meta, "targets": [t.to_json() for t in targets]}, indent=1) + "\n"
    )


def read_targets(path: Path, season: int = 2026) -> list[Target]:
    blob = json.loads(path.read_text())
    out = [Target.from_json(d) for d in blob["targets"]]
    prefix = f"002{season % 100:02d}"
    for t in out:
        if t.season == HOLDOUT_SEASON:
            raise HoldoutRefused(f"target {t.game_id} is season {HOLDOUT_SEASON} (frozen holdout)")
        if t.season != season or not t.game_id.startswith(prefix):
            raise BackfillRefused(
                f"target {t.game_id} (season {t.season}) is not a season-{season} "
                "regular-season game"
            )
    return out


# ----------------------------------------------------------------------------------------------
# Plan (the dry run)
# ----------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Request:
    target: Target
    spec: SnapSpec

    @property
    def at(self) -> datetime:
        return self.target.tipoff_utc - timedelta(minutes=self.spec.minutes_before_tip)

    @property
    def key(self) -> str:
        return f"{self.target.game_id}|{self.spec.kind}|backfill"

    def odds_cost(self, cfg: BackfillConfig) -> int:
        return cfg.cost_per_market_region * len(self.spec.markets) * self.spec.billing_units


def plan_requests(
    cfg: BackfillConfig, targets: Sequence[Target]
) -> tuple[list[Request], list[str]]:
    """``(requests, skipped notes)``: t60 for every ``need_t60`` game; close for every
    ``need_close`` game whose live capture has no core row within
    ``close_skip_if_live_lead_le_min`` of tip."""
    reqs: list[Request] = []
    skipped: list[str] = []
    kinds = {s.kind for s in cfg.snapshots}
    for t in sorted(targets, key=lambda x: (x.tipoff_utc, x.game_id)):
        if t.need_t60 and "t60" in kinds:
            reqs.append(Request(t, cfg.spec("t60")))
        if t.need_close and "close" in kinds:
            lead = t.live_last_core_lead_min
            if lead is not None and lead <= cfg.close_skip_if_live_lead_le_min:
                skipped.append(f"{t.game_id} close: live core capture {lead:.1f} min before tip")
            else:
                reqs.append(Request(t, cfg.spec("close")))
    return reqs, skipped


@dataclass
class PlanSummary:
    n_requests: int = 0
    n_odds_calls: int = 0
    n_events_calls: int = 0
    credits_odds: int = 0
    credits_events: int = 0
    by_market: Counter[str] = field(default_factory=Counter)
    by_date: Counter[str] = field(default_factory=Counter)
    by_kind: Counter[str] = field(default_factory=Counter)
    games: int = 0

    @property
    def total(self) -> int:
        return self.credits_odds + self.credits_events


def price_plan(
    cfg: BackfillConfig, reqs: Sequence[Request], state: PullState | None = None
) -> PlanSummary:
    """Exact vendor formula: 10 x markets x regions per odds call (an upper bound: a market the
    vendor does not return is not charged) + 1 per events call (one per game: the event id is
    reused for the game's second snapshot). Items already done in ``state`` cost 0."""
    s = PlanSummary()
    games_with_events: set[str] = set()
    for r in reqs:
        if state is not None and state.done(r.key):
            continue
        c = r.odds_cost(cfg)
        s.n_requests += 1
        s.n_odds_calls += 1
        s.credits_odds += c
        per_market = cfg.cost_per_market_region * r.spec.billing_units
        for m in r.spec.markets:
            s.by_market[m] += per_market
        s.by_kind[r.spec.kind] += c
        d = r.target.game_date.isoformat()
        s.by_date[d] += c
        if r.target.game_id not in games_with_events:
            games_with_events.add(r.target.game_id)
            s.n_events_calls += 1
            s.credits_events += cfg.cost_events_list
            s.by_date[d] += cfg.cost_events_list
            s.by_kind["events"] += cfg.cost_events_list
    s.games = len(games_with_events)
    return s


def plan_lines(
    cfg: BackfillConfig, reqs: Sequence[Request], skipped: Sequence[str], s: PlanSummary
) -> list[str]:
    out = [
        f"odds-backfill PLAN (dry run, no request made) season={cfg.season} store={cfg.out_db}",
        f"raw={cfg.raw_dir} state={cfg.state_path} ledger={cfg.ledger_path}",
    ]
    for r in reqs:
        out.append(
            f"REQ {r.target.game_id} {r.target.game_date} {r.spec.kind:<5} "
            f"at={r.at:%Y-%m-%dT%H:%MZ} "
            f"tip={r.target.tipoff_utc:%H:%MZ} markets={len(r.spec.markets)} "
            f"{r.spec.label} credits={r.odds_cost(cfg)}"
        )
    out += [f"SKIP {x}" for x in skipped]
    out.append(
        "credits by snapshot: " + ", ".join(f"{k}={v:,}" for k, v in sorted(s.by_kind.items()))
    )
    out.append(
        "credits by market: " + ", ".join(f"{k}={v:,}" for k, v in sorted(s.by_market.items()))
    )
    out.append("credits by date: " + ", ".join(f"{k}={v:,}" for k, v in sorted(s.by_date.items())))
    out.append(
        f"TOTAL games={s.games} odds_calls={s.n_odds_calls} events_calls={s.n_events_calls} "
        f"credits_odds={s.credits_odds:,} credits_events={s.credits_events:,} "
        f"credits_total={s.total:,} cap={cfg.max_credits:,} "
        f"{'WITHIN CAP' if s.total <= cfg.max_credits else 'OVER CAP: run refuses'}"
    )
    return out


# ----------------------------------------------------------------------------------------------
# Store
# ----------------------------------------------------------------------------------------------


class BackfillStore:
    """``odds_backfill.duckdb``; short-lived connections; the only table written is ``TABLE``."""

    def __init__(self, path: Path) -> None:
        self.path = assert_backfill_db(path)

    def _connect(self, read_only: bool = False) -> duckdb.DuckDBPyConnection:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        con = duckdb.connect(str(self.path), read_only=read_only)
        if not read_only:
            con.execute(DDL)
        return con

    def replace(self, game_id: str, kind: str, rows: pl.DataFrame) -> int:
        con = self._connect()
        try:
            con.execute(
                f"DELETE FROM {TABLE} WHERE game_id = ? AND snapshot_kind = ?", [game_id, kind]
            )
            if rows.height:
                con.register("new_rows", rows.to_arrow())
                con.execute(f"INSERT INTO {TABLE} SELECT * FROM new_rows")
                con.unregister("new_rows")
            return rows.height
        finally:
            con.close()


def backfill_rows(
    parsed: pl.DataFrame, *, fetched_at: datetime, regions: Sequence[str], tipoff: datetime
) -> pl.DataFrame:
    """Parsed vendor rows plus the backfill marks, in the table's column order."""
    base = parsed.select(list(ROW_SCHEMA))
    return base.with_columns(
        pl.lit(CAPTURE_MODE).alias("capture_mode"),
        pl.lit(fetched_at).cast(pl.Datetime("us")).alias("fetched_at"),
        pl.lit("+".join(regions)).alias("request_scope"),
        pl.lit(tipoff).cast(pl.Datetime("us")).alias("tipoff"),
    )


# ----------------------------------------------------------------------------------------------
# Run
# ----------------------------------------------------------------------------------------------


@dataclass
class RunReport:
    done: int = 0
    empty: int = 0
    skipped_done: int = 0
    failures: list[str] = field(default_factory=list)
    rows: int = 0
    credits: int = 0
    requests: int = 0
    aborted: str | None = None
    refused: str | None = None
    books: Counter[str] = field(default_factory=Counter)

    def lines(self) -> list[str]:
        out = [
            f"done={self.done} (empty={self.empty}) skipped_already_done={self.skipped_done} "
            f"failures={len(self.failures)} rows={self.rows:,} requests={self.requests} "
            f"credits_spent_this_run={self.credits:,}",
            "books (rows): " + ", ".join(f"{k}={v}" for k, v in self.books.most_common(12)),
        ]
        out += [f"FAILURE: {f}" for f in self.failures[:20]]
        if self.refused:
            out.append(f"REFUSED: {self.refused}")
        if self.aborted:
            out.append(f"ABORTED: {self.aborted}")
        return out


def run_backfill(
    cfg: BackfillConfig,
    targets: Sequence[Target],
    *,
    client: HistoricalClient | None = None,
    resolver: NameResolver | None = None,
    base_history: HistoryConfig | None = None,
    deadline: float | None = None,
    monotonic: Callable[[], float] = time.monotonic,
) -> RunReport:
    """Fetch every planned request not yet done. Refuses before any call when the plan (minus what
    the own ledger already spent) exceeds the cap. With ``deadline`` (a ``monotonic`` value) no
    new item starts after it (the run reports ``aborted``; done items are in the state)."""
    store = BackfillStore(cfg.out_db)  # refuses a foreign store before anything else
    state = PullState(cfg.state_path)
    reqs, _ = plan_requests(cfg, targets)
    summary = price_plan(cfg, reqs, state)
    hcfg = cfg.history_config(base_history)
    rep = RunReport(skipped_done=sum(1 for r in reqs if state.done(r.key)))
    cli = client or HistoricalClient(hcfg)
    spent = cli.ledger.spent()
    if spent + summary.total > cfg.max_credits:
        rep.refused = (
            f"plan {summary.total:,} + already spent {spent:,} exceeds the cap {cfg.max_credits:,}"
        )
        return rep
    res = resolver or default_resolver()
    event_ids: dict[str, str] = {}
    for r in reqs:
        if state.done(r.key) and "event_id" in state.items[r.key]:
            event_ids[r.target.game_id] = str(state.items[r.key]["event_id"])
    consecutive = 0
    start_credits, start_requests = cli.credits_spent, cli.requests_made
    try:
        for r in reqs:
            if state.done(r.key):
                continue
            if deadline is not None and monotonic() >= deadline:
                rep.aborted = "time limit: no new request after the run deadline"
                break
            ok = _one(r, cfg, hcfg, cli, res, store, state, rep, event_ids)
            consecutive = 0 if ok else consecutive + 1
            if consecutive >= cfg.max_consecutive_failures:
                rep.aborted = f"{consecutive} consecutive failures; stopping"
                break
    except (CreditBudgetExceeded, AuthError, KeyMissingError) as exc:
        rep.aborted = f"{type(exc).__name__}: {exc}"
    rep.credits = cli.credits_spent - start_credits
    rep.requests = cli.requests_made - start_requests
    if rep.aborted:
        log.error("backfill aborted: %s", rep.aborted)
    return rep


def _one(
    r: Request,
    cfg: BackfillConfig,
    hcfg: HistoryConfig,
    cli: HistoricalClient,
    res: NameResolver,
    store: BackfillStore,
    state: PullState,
    rep: RunReport,
    event_ids: dict[str, str],
) -> bool:
    t, spec, at = r.target, r.spec, r.at
    if spec.regions:  # this request's regions (same raw dir and ledger)
        cli.config = replace(hcfg, regions=spec.regions)
    before = cli.credits_spent
    try:
        eid = event_ids.get(t.game_id)
        if eid is None:
            ev = cli.events(season=t.season, game_id=t.game_id, snapshot_kind=spec.kind, at=at)
            eid = match_event(
                parse_events(ev.body), t.game, res, hcfg.event_match_window_h
            ).event_id
            event_ids[t.game_id] = eid
        od = cli.event_odds(
            season=t.season, game_id=t.game_id, snapshot_kind=spec.kind, at=at,
            event_id=eid, markets=spec.markets, bookmakers=spec.bookmakers,
        )  # fmt: skip
        blob_fetched = load_raw(od.path).get("fetched_at")
        fetched_at = (
            datetime.fromisoformat(str(blob_fetched)).astimezone(UTC).replace(tzinfo=None)
            if blob_fetched
            else datetime.now(UTC).replace(tzinfo=None)
        )
        pr = parse_event_odds(
            od.body, season=t.season, game_id=t.game_id, snapshot_kind=spec.kind,
            requested_at=at, raw_file=str(od.path.relative_to(cfg.raw_dir)), resolver=res,
        )  # fmt: skip
        rows = backfill_rows(
            pr.rows, fetched_at=fetched_at, regions=spec.regions or spec.bookmakers,
            tipoff=t.tipoff_utc,
        )  # fmt: skip
        n = store.replace(t.game_id, spec.kind, rows)
    except (EventMatchError, RequestRejected, UnreachableError) as exc:
        msg = f"{t.game_id} {spec.kind}: {type(exc).__name__}: {exc}"
        log.error("backfill item failed %s", msg)
        rep.failures.append(msg)
        state.set(r.key, "error", detail=str(exc))
        return False
    state.set(
        r.key,
        "done" if n else "done_empty",
        rows=n,
        event_id=eid,
        credits=cli.credits_spent - before,
    )
    rep.done += 1
    rep.empty += 0 if n else 1
    rep.rows += n
    rep.books.update(pr.books)
    log.info(
        "%s %s %s: rows=%d books=%d credits=%d", t.game_id, t.game_date, spec.kind, n,
        len(pr.books), cli.credits_spent - before,
    )  # fmt: skip
    return True


# ----------------------------------------------------------------------------------------------
# Verify (read-only)
# ----------------------------------------------------------------------------------------------


def verify_lines(
    cfg: BackfillConfig, targets: Sequence[Target], market_db: Path | None = None
) -> list[str]:
    """After a run: rows by date and book, share of target games recovered per snapshot, vendor
    staleness (requested time minus snapshot time), and the live table's row count for the target
    games (read-only; it must equal the count taken before the run)."""
    out: list[str] = []
    ids = [t.game_id for t in targets]
    need = {"t60": {t.game_id for t in targets if t.need_t60}}
    need["close"] = {
        r.target.game_id for r in plan_requests(cfg, targets)[0] if r.spec.kind == "close"
    }
    if cfg.out_db.exists():
        con = _connect_ro(cfg.out_db)
        try:
            for kind, n, ng, nb in con.execute(
                f"SELECT snapshot_kind, count(*), count(DISTINCT game_id), count(DISTINCT book) "
                f"FROM {TABLE} GROUP BY 1 ORDER BY 1"
            ).fetchall():
                out.append(f"rows {kind}: rows={n:,} games={ng} books={nb}")
            for kind, want in sorted(need.items()):
                got = {
                    str(r[0])
                    for r in con.execute(
                        f"SELECT DISTINCT game_id FROM {TABLE} WHERE snapshot_kind = ?"
                        + (
                            " AND book = 'pinnacle' AND market LIKE 'player_%'"
                            if kind == "t60"
                            else ""
                        ),
                        [kind],
                    ).fetchall()
                }
                label = "pinnacle props" if kind == "t60" else "any core row"
                out.append(
                    f"recovered {kind} ({label}): {len(got & want)}/{len(want)} target games"
                )
            for kind, lo, med, hi in con.execute(
                f"SELECT snapshot_kind, min(epoch(requested_at - snapshot_ts)) / 60, "
                f"median(epoch(requested_at - snapshot_ts)) / 60, "
                f"max(epoch(requested_at - snapshot_ts)) / 60 FROM {TABLE} GROUP BY 1 ORDER BY 1"
            ).fetchall():
                out.append(
                    f"staleness {kind} (requested - snapshot, min): min={lo:.1f} "
                    f"median={med:.1f} max={hi:.1f}"
                )
            bad = con.execute(
                f"SELECT count(*) FROM {TABLE} WHERE snapshot_ts > requested_at "
                f"OR snapshot_ts >= tipoff OR capture_mode <> 'backfill' OR fetched_at IS NULL"
            ).fetchone()
            out.append(
                "rows violating snapshot<=requested<tip or capture_mode/fetched_at: "
                f"{bad[0] if bad else 0}"
            )
            for d, kind, book, n in con.execute(
                f"SELECT CAST(tipoff AS DATE), snapshot_kind, book, count(*) FROM {TABLE} "
                f"GROUP BY 1, 2, 3 ORDER BY 1, 2, 4 DESC"
            ).fetchall():
                out.append(f"  {d} {kind} {book}: {n}")
        finally:
            con.close()
    else:
        out.append(f"{cfg.out_db} does not exist yet (no run)")
    if market_db is not None and market_db.exists():
        mc = _connect_ro(market_db)
        try:
            ph = ",".join("?" for _ in ids)
            n = mc.execute(
                f"SELECT count(*) FROM live_book_odds WHERE game_id IN ({ph})", ids
            ).fetchone()
            out.append(
                f"live_book_odds rows for the {len(ids)} target games (must not change): "
                f"{n[0] if n else 0}"
            )
        finally:
            mc.close()
    return out


# ----------------------------------------------------------------------------------------------
# CLI
# ----------------------------------------------------------------------------------------------


def main(argv: Sequence[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m nba.odds.backfill")
    ap.add_argument("cmd", choices=("targets", "plan", "run", "verify"))
    ap.add_argument(
        "--data-root", type=Path, default=None, help="where data/ lives (main checkout)"
    )
    ap.add_argument("--config", type=Path, default=None)
    ap.add_argument("--now", default=None, help="targets: UTC cut-off (ISO), default now")
    a = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    cfg = load_backfill_config(a.config, a.data_root)
    droot = a.data_root or ROOT
    try:
        if a.cmd == "targets":
            now = (
                datetime.fromisoformat(a.now).replace(tzinfo=None)
                if a.now
                else datetime.now(UTC).replace(tzinfo=None)
            )
            tg = build_targets(
                droot / "data" / "lineups" / "lineups.duckdb",
                droot / "data" / "markets" / "market_asof.duckdb",
                droot / "nba.duckdb",
                now,
                cfg.season,
            )
            meta = {"built_at_utc": datetime.now(UTC).isoformat(), "cutoff_utc": now.isoformat(),
                    "season": cfg.season, "n": len(tg),
                    "n_need_t60": sum(t.need_t60 for t in tg),
                    "n_need_close": sum(t.need_close for t in tg)}  # fmt: skip
            write_targets(cfg.targets_file, tg, meta)
            print(json.dumps(meta))
            return 0
        targets = read_targets(cfg.targets_file, cfg.season)
        assert_backfill_db(cfg.out_db)
        if a.cmd == "plan":
            reqs, skipped = plan_requests(cfg, targets)
            s = price_plan(cfg, reqs, PullState(cfg.state_path))
            for line in plan_lines(cfg, reqs, skipped, s):
                print(line, flush=True)
            return 0 if s.total <= cfg.max_credits else 4
        if a.cmd == "verify":
            for line in verify_lines(
                cfg, targets, droot / "data" / "markets" / "market_asof.duckdb"
            ):
                print(line, flush=True)
            return 0
        reqs, _ = plan_requests(cfg, targets)
        s = price_plan(cfg, reqs, PullState(cfg.state_path))
        print(
            f"odds-backfill RUN store={cfg.out_db} pending_odds_calls={s.n_odds_calls} "
            f"events_calls={s.n_events_calls} planned_credits={s.total:,} cap={cfg.max_credits:,}",
            flush=True,
        )
        rep = run_backfill(cfg, targets)
        for line in rep.lines():
            print(line, flush=True)
        return 4 if (rep.aborted or rep.refused) else 0
    except HistoryError as exc:
        print(f"odds-backfill: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 4


if __name__ == "__main__":
    raise SystemExit(main())
