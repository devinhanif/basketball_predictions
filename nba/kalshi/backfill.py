"""Kalshi gap backfill: detect, plan, fetch, load. Additive; never touches a live table.

Standing rule (DECISIONS 2026-12-02): backfilled market rows live in their own store
(``data/kalshi/kalshi_backfill.duckdb``, table ``kalshi_backfill_prices``), are marked
``capture_mode='backfill'`` with BOTH the vendor's timestamp (``vendor_ts``, the candle's
``end_period_ts``) and ours (``fetched_at``, read after the response arrived), are never written
to ``kalshi_prices``, ``kalshi_markets``, ``live_book_odds`` or any table a frozen rule reads, and
never enter a frozen rule's population. Uses: display, market-only comparisons, newly
pre-registered rules.

How this module keeps the rule:
  - The only writable DuckDB it ever opens goes through :func:`open_backfill_store`, which refuses
    any path that resolves to a live store (``kalshi.duckdb``, ``market_asof.duckdb``,
    ``nba.duckdb``, ``lineups.duckdb``) and any file whose name does not contain ``backfill``.
  - Every other ``duckdb.connect`` here is ``read_only=True`` (a test scans the AST for that).
  - The only table it creates or writes is ``kalshi_backfill_prices`` (a test scans its SQL).
  - ``capture_mode`` has a CHECK (= 'backfill') and ``fetched_at > vendor_ts`` is a CHECK too.

Network: public, unauthenticated GETs only, through ``KalshiClient._get`` (no key exists anywhere in
this package; no order, portfolio or execution route). Tests never call the network.

Vendor routes (docs.kalshi.com, read 2026-12-02; NOT yet confirmed by a live call from here):
  - batch ``GET /markets/candlesticks`` (``market_tickers`` comma list, at most 100; ``start_ts``,
    ``end_ts``, ``period_interval``; at most 10,000 periods in total = minutes / period x tickers;
    larger is a 400, never truncated). ``security: []`` but a 401 response is listed.
  - single ``GET /series/{s}/markets/{t}/candlesticks`` (live tier) and
    ``GET /historical/markets/{t}/candlesticks`` (markets settled before the historical cutoff).

Idempotent and resumable: each raw response is written once, gzipped, to
``<raw_root>/kalshi_backfill_<UTC date of the request's start_ts>/<request_id>.json.gz``, a pure
function of the request; an existing raw file is re-read and never re-fetched. A JSONL state file
records every request's outcome. ``reparse`` rebuilds the table from raw only.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import math
import os
import time
from collections import defaultdict
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import asdict, dataclass, field
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import duckdb

from nba.db.connect import is_lock_error
from nba.ingest.cache import DEFAULT_DATA_DIR
from nba.kalshi.client import DEFAULT_KALSHI_DB, KALSHI_DATA_DIR, LIVE_BASE_URL, KalshiClient

CAPTURE_MODE = "backfill"
TABLE = "kalshi_backfill_prices"
DEFAULT_BACKFILL_DB = KALSHI_DATA_DIR / "kalshi_backfill.duckdb"
DEFAULT_LINEUPS_DB = DEFAULT_DATA_DIR / "lineups" / "lineups.duckdb"
DEFAULT_RAW_ROOT = DEFAULT_DATA_DIR / "raw"
STATE_FILE_NAME = "kalshi_backfill_state.jsonl"

#: Files a backfill writer must never open for writing (live stores; stores frozen rules read).
PROTECTED_STORE_NAMES = frozenset(
    {"kalshi.duckdb", "market_asof.duckdb", "nba.duckdb", "lineups.duckdb"}
)
#: Tables a backfill writer must never write. ``tests/kalshi/test_backfill.py`` scans this module.
PROTECTED_TABLES = frozenset(
    {
        "kalshi_prices",
        "kalshi_markets",
        "live_book_odds",
        "live_capture_log",
        "forward_scores",
        "odds_history",
    }
)

CADENCE_MIN = 15.0
BATCH_MAX_TICKERS = 100
BATCH_MAX_PERIODS = 10_000
SINGLE_MAX_PERIODS = 5_000
DEFAULT_WINDOW_H = 6.0
DEFAULT_RATE_PER_S = 1.0
DEFAULT_MAX_REQUESTS = 1_000

SCHEMA_SQL = f"""
CREATE TABLE IF NOT EXISTS {TABLE} (
    ticker            VARCHAR   NOT NULL,
    vendor_ts         TIMESTAMP NOT NULL,  -- candle end_period_ts (vendor clock, UTC, naive)
    fetched_at        TIMESTAMP NOT NULL,  -- our clock after the response arrived (UTC, naive)
    capture_mode      VARCHAR   NOT NULL DEFAULT 'backfill' CHECK (capture_mode = 'backfill'),
    period_s          INTEGER   NOT NULL,
    yes_bid_open      DOUBLE, yes_bid_high DOUBLE, yes_bid_low DOUBLE, yes_bid_close DOUBLE,
    yes_ask_open      DOUBLE, yes_ask_high DOUBLE, yes_ask_low DOUBLE, yes_ask_close DOUBLE,
    price_close       DOUBLE,              -- last trade close in the period; NULL when no trade
    volume            DOUBLE,
    open_interest     DOUBLE,
    tier              VARCHAR   NOT NULL,  -- 'live' | 'historical' (vendor route tier)
    raw_path          VARCHAR   NOT NULL,
    request_id        VARCHAR   NOT NULL,
    PRIMARY KEY (ticker, vendor_ts, period_s),
    CHECK (fetched_at > vendor_ts)
)
"""

_COLS = [
    "ticker",
    "vendor_ts",
    "fetched_at",
    "capture_mode",
    "period_s",
    "yes_bid_open",
    "yes_bid_high",
    "yes_bid_low",
    "yes_bid_close",
    "yes_ask_open",
    "yes_ask_high",
    "yes_ask_low",
    "yes_ask_close",
    "price_close",
    "volume",
    "open_interest",
    "tier",
    "raw_path",
    "request_id",
]


class BackfillStoreRefused(RuntimeError):
    """A backfill writer was pointed at a live store (or a file not named as a backfill store)."""


# ------------------------------------------------------------------------------------------------
# store access


#: the live stores by path (the repo's data root), for the inode check against hard links
PROTECTED_STORE_PATHS: tuple[Path, ...] = (
    Path(DEFAULT_KALSHI_DB),
    DEFAULT_DATA_DIR / "markets" / "market_asof.duckdb",
    DEFAULT_DATA_DIR / "lineups" / "lineups.duckdb",
    DEFAULT_DATA_DIR / "odds" / "odds_history.duckdb",
    DEFAULT_DATA_DIR.parent / "nba.duckdb",
)


def _file_id(p: Path) -> tuple[int, int] | None:
    try:
        st = p.stat()
    except OSError:
        return None
    return (st.st_dev, st.st_ino)


def refuse_hard_links(p: Path, protected: Iterable[Path] = PROTECTED_STORE_PATHS) -> str | None:
    """Why an existing target must be refused as a hard link, or None. A name check cannot see a
    hard link (adversary 2026-12-02, minor 1): refuse a file with more than one link, and any file
    whose (device, inode) is that of a protected store."""
    fid = _file_id(p)
    if fid is None:
        return None  # does not exist yet: a new file cannot be a link to anything
    if p.stat().st_nlink > 1:
        return f"{p} has {p.stat().st_nlink} hard links (a backfill store has exactly one)"
    for q in protected:
        if _file_id(q) == fid:
            return f"{p} is the same file as the live store {q}"
    return None


def assert_backfill_target(path: str | Path) -> Path | None:
    """Return the resolved writable target, or raise :class:`BackfillStoreRefused`.

    ``:memory:`` is allowed (tests). A file must not resolve (symlinks followed) to a protected
    store or to the live Kalshi DB, its name must contain ``backfill``, and an existing file must
    not be a hard link (link count above 1, or the inode of a protected store)."""
    if str(path) == ":memory:":
        return None
    p = Path(path).expanduser().resolve()
    if p.name in PROTECTED_STORE_NAMES or p == Path(DEFAULT_KALSHI_DB).resolve():
        raise BackfillStoreRefused(f"refusing to write {p}: it is a live store")
    if "backfill" not in p.name:
        raise BackfillStoreRefused(
            f"refusing to write {p}: a backfill store's file name must contain 'backfill'"
        )
    why = refuse_hard_links(p)
    if why:
        raise BackfillStoreRefused(f"refusing to write {why}")
    return p


def open_backfill_store(path: str | Path = DEFAULT_BACKFILL_DB) -> duckdb.DuckDBPyConnection:
    """The ONLY writable connection this module opens. Creates the table if missing."""
    p = assert_backfill_target(path)
    if p is not None:
        p.parent.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect(":memory:" if p is None else str(p))
    con.execute(SCHEMA_SQL)
    return con


def open_read_only(
    path: str | Path,
    *,
    retries: int = 6,
    wait_s: float = 2.0,
    sleep: Callable[[float], None] = time.sleep,
) -> duckdb.DuckDBPyConnection:
    """Read-only connection to a store another job owns; retries briefly while it holds the lock."""
    last: Exception | None = None
    for _ in range(max(1, retries)):
        try:
            return duckdb.connect(str(path), read_only=True)
        except duckdb.IOException as exc:
            if not is_lock_error(exc):
                raise
            last = exc
            sleep(wait_s)
    assert last is not None
    raise last


# ------------------------------------------------------------------------------------------------
# find_gaps


@dataclass(frozen=True)
class Gap:
    gap_id: str
    start: datetime  # last live snapshot before the hole (naive UTC)
    end: datetime  # first live snapshot after it
    minutes: float
    missed_ticks: int


@dataclass(frozen=True)
class GapMarket:
    gap_id: str
    ticker: str
    series_ticker: str
    event_code: str
    tip: datetime
    win_start: datetime  # max(gap start, tip - window); candles with end in (win_start, win_end]
    win_end: datetime  # min(gap end, tip)
    settled_ts: datetime | None


@dataclass
class GapReport:
    gaps: list[Gap]
    markets: list[GapMarket]
    #: event codes with markets in a gap but no tip in game_tips (listed, never guessed)
    events_without_tip: list[str] = field(default_factory=list)
    gaps_without_pretip_markets: int = 0


def event_code(event_ticker: str) -> str:
    """``KXNBAPTS-26NOV16MEMWAS`` -> ``26NOV16MEMWAS``."""
    parts = event_ticker.split("-")
    return parts[1] if len(parts) >= 2 else ""


_MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]


def tag_for(d: date, away: str, home: str) -> str:
    return f"{d.year % 100:02d}{_MON[d.month - 1]}{d.day:02d}{away}{home}"


def load_tips(
    lineups_db: str | Path = DEFAULT_LINEUPS_DB,
    *,
    since: datetime | None = None,
    until: datetime | None = None,
) -> tuple[dict[str, datetime], list[str]]:
    """``{event_code: tip (naive UTC)}`` from ``game_tips`` + team abbreviations in
    ``lineup_snapshots`` (read-only). Games without both teams are returned as a list of game ids,
    never guessed."""
    con = open_read_only(lineups_db)
    try:
        rows = con.execute(
            """
            SELECT t.game_id, t.game_date, t.tipoff,
                   max(CASE WHEN s.is_home THEN s.team_abbr END),
                   max(CASE WHEN NOT s.is_home THEN s.team_abbr END)
            FROM game_tips t LEFT JOIN lineup_snapshots s USING (game_id)
            WHERE t.tipoff IS NOT NULL
              AND (? IS NULL OR t.tipoff >= ?) AND (? IS NULL OR t.tipoff <= ?)
            GROUP BY 1, 2, 3
            """,
            [since, since, until, until],
        ).fetchall()
    finally:
        con.close()
    tips: dict[str, datetime] = {}
    missing: list[str] = []
    for gid, gdate, tip, home, away in rows:
        if not (home and away):
            missing.append(str(gid))
            continue
        tips[tag_for(gdate, str(away), str(home))] = tip
    return tips, sorted(missing)


def _gaps_from_ts(ts: Sequence[datetime], cadence_min: float) -> list[Gap]:
    out: list[Gap] = []
    limit = timedelta(minutes=2 * cadence_min)
    for a, b in zip(ts, ts[1:], strict=False):
        if b - a > limit:
            minutes = (b - a).total_seconds() / 60.0
            out.append(
                Gap(
                    gap_id=f"{a:%Y%m%dT%H%M%S}-{b:%Y%m%dT%H%M%S}",
                    start=a,
                    end=b,
                    minutes=round(minutes, 1),
                    missed_ticks=max(0, round(minutes / cadence_min) - 1),
                )
            )
    return out


def find_gaps(
    live_db: str | Path | duckdb.DuckDBPyConnection = DEFAULT_KALSHI_DB,
    tips: Mapping[str, datetime] | None = None,
    *,
    since: datetime | None = None,
    until: datetime | None = None,
    cadence_min: float = CADENCE_MIN,
    window_h: float = DEFAULT_WINDOW_H,
) -> GapReport:
    """Gaps in the live 15-minute snapshot series longer than twice the cadence, and per gap the
    market tickers open in it whose game's pre-tip window ``[tip - window_h, tip]`` overlaps it.

    Reads ``kalshi_prices`` (``source='live'``) and ``kalshi_markets`` read-only. Counts and times
    only. ``tips`` maps event codes (``26NOV16MEMWAS``) to naive-UTC tips (:func:`load_tips`)."""
    own = not isinstance(live_db, duckdb.DuckDBPyConnection)
    con = open_read_only(live_db) if own else live_db  # type: ignore[arg-type]
    assert isinstance(con, duckdb.DuckDBPyConnection)
    try:
        ts = [
            r[0]
            for r in con.execute(
                "SELECT DISTINCT ts FROM kalshi_prices WHERE source = 'live' "
                "AND (? IS NULL OR ts >= ?) AND (? IS NULL OR ts <= ?) ORDER BY ts",
                [since, since, until, until],
            ).fetchall()
        ]
        gaps = _gaps_from_ts(ts, cadence_min)
        tips = dict(tips or {})
        window = timedelta(hours=window_h)
        markets: list[GapMarket] = []
        no_tip: set[str] = set()
        empty = 0
        for g in gaps:
            rows = con.execute(
                "SELECT ticker, series_ticker, event_ticker, settled_ts FROM kalshi_markets "
                "WHERE (open_time IS NULL OR open_time < ?) "
                "AND (close_time IS NULL OR close_time > ?) ORDER BY ticker",
                [g.end, g.start],
            ).fetchall()
            n_before = len(markets)
            for ticker, series, event, settled in rows:
                code = event_code(str(event or ""))
                tip = tips.get(code)
                if tip is None:
                    no_tip.add(code)
                    continue
                ws, we = max(g.start, tip - window), min(g.end, tip)
                if we <= ws:
                    continue
                markets.append(
                    GapMarket(g.gap_id, str(ticker), str(series), code, tip, ws, we, settled)
                )
            if len(markets) == n_before:
                empty += 1
    finally:
        if own:
            con.close()
    # only report tipless events whose date falls inside a gap window (others are just old/new)
    return GapReport(gaps, markets, sorted(c for c in no_tip if c), empty)


# ------------------------------------------------------------------------------------------------
# plan


@dataclass(frozen=True)
class Request:
    request_id: str
    route: str  # 'batch' | 'single_live' | 'single_historical'
    path: str  # relative to the live base URL
    params: dict[str, Any]
    tickers: tuple[str, ...]
    start_ts: int
    end_ts: int
    period_interval: int
    gap_id: str
    tier: str

    def url(self, base: str = LIVE_BASE_URL) -> str:
        return f"{base}{self.path}"


@dataclass
class Plan:
    requests: list[Request]
    total_needed: int
    capped: bool
    max_requests: int
    rate_per_s: float
    market_windows: int
    periods: int

    @property
    def est_seconds(self) -> float:
        return len(self.requests) / self.rate_per_s

    def summary(self) -> dict[str, Any]:
        by_route: dict[str, int] = defaultdict(int)
        for r in self.requests:
            by_route[r.route] += 1
        return {
            "requests": len(self.requests),
            "total_needed": self.total_needed,
            "capped": self.capped,
            "max_requests": self.max_requests,
            "by_route": dict(by_route),
            "market_windows": self.market_windows,
            "candle_periods": self.periods,
            "rate_per_s": self.rate_per_s,
            "est_minutes": round(self.est_seconds / 60.0, 1),
        }


def request_id_for(path: str, params: Mapping[str, Any]) -> str:
    """Pure function of the request: sha256 of the canonical (path, params) JSON, 20 hex chars."""
    canon = json.dumps({"path": path, "params": dict(params)}, sort_keys=True, default=str)
    return hashlib.sha256(canon.encode()).hexdigest()[:20]


def _epoch(dt: datetime) -> int:
    return int(dt.replace(tzinfo=UTC).timestamp())


def _periods(start_ts: int, end_ts: int, period_min: int) -> int:
    """Conservative count (ceil, plus one for an inclusive end)."""
    return math.ceil((end_ts - start_ts) / (60 * period_min)) + 1


def _make(
    route: str,
    tickers: Sequence[str],
    series: str,
    start_ts: int,
    end_ts: int,
    period: int,
    gap_id: str,
) -> Request:
    if route == "batch":
        path = "/markets/candlesticks"
        params: dict[str, Any] = {"market_tickers": ",".join(tickers)}
        tier = "live"
    elif route == "single_live":
        path = f"/series/{series}/markets/{tickers[0]}/candlesticks"
        params = {}
        tier = "live"
    else:
        path = f"/historical/markets/{tickers[0]}/candlesticks"
        params = {}
        tier = "historical"
    params.update({"start_ts": start_ts, "end_ts": end_ts, "period_interval": period})
    return Request(
        request_id_for(path, params),
        route,
        path,
        params,
        tuple(tickers),
        start_ts,
        end_ts,
        period,
        gap_id,
        tier,
    )


def plan(
    report: GapReport,
    *,
    period_interval: int = 1,
    use_batch: bool = True,
    historical_cutoff: datetime | None = None,
    rate_per_s: float = DEFAULT_RATE_PER_S,
    max_requests: int = DEFAULT_MAX_REQUESTS,
) -> Plan:
    """The vendor requests that would fill ``report``'s pre-tip windows with 1-minute candles.

    Markets settled before ``historical_cutoff`` go to the single-ticker historical route (the batch
    route is documented for the live tier only). Live-tier markets with the same window are packed
    into batch requests of at most 100 tickers and 10,000 periods. Ordered newest gap first (recent
    windows are worth more), then capped at ``max_requests``; ``total_needed`` is uncapped.
    No network call."""
    if rate_per_s <= 0:
        raise ValueError("rate_per_s must be positive")
    groups: dict[tuple[str, int, int, str], list[GapMarket]] = defaultdict(list)
    periods_total = 0
    for m in report.markets:
        s, e = _epoch(m.win_start), _epoch(m.win_end)
        periods_total += _periods(s, e, period_interval)
        hist = (
            historical_cutoff is not None
            and m.settled_ts is not None
            and m.settled_ts < historical_cutoff
        )
        route = "single_historical" if hist else ("batch" if use_batch else "single_live")
        groups[(m.gap_id, s, e, route)].append(m)
    reqs: list[Request] = []
    for (gap_id, s, e, route), ms in sorted(groups.items(), key=lambda kv: (-kv[0][1], kv[0])):
        cap = SINGLE_MAX_PERIODS if route != "batch" else BATCH_MAX_PERIODS
        # split the time window when one ticker alone exceeds the period limit
        spans: list[tuple[int, int]] = []
        step = (cap - 1) * 60 * period_interval
        t = s
        while t < e:
            spans.append((t, min(e, t + step)))
            t += step
        for ss, se in spans:
            if route == "batch":
                k = max(
                    1,
                    min(BATCH_MAX_TICKERS, BATCH_MAX_PERIODS // _periods(ss, se, period_interval)),
                )
                tick = sorted(m.ticker for m in ms)
                for i in range(0, len(tick), k):
                    reqs.append(_make(route, tick[i : i + k], "", ss, se, period_interval, gap_id))
            else:
                for m in sorted(ms, key=lambda x: x.ticker):
                    reqs.append(
                        _make(route, [m.ticker], m.series_ticker, ss, se, period_interval, gap_id)
                    )
    total = len(reqs)
    return Plan(
        requests=reqs[:max_requests],
        total_needed=total,
        capped=total > max_requests,
        max_requests=max_requests,
        rate_per_s=rate_per_s,
        market_windows=len(report.markets),
        periods=periods_total,
    )


# ------------------------------------------------------------------------------------------------
# fetch


def raw_path_for(req: Request, raw_root: Path) -> Path:
    day = datetime.fromtimestamp(req.start_ts, tz=UTC).date()
    return raw_root / f"kalshi_backfill_{day:%Y-%m-%d}" / f"{req.request_id}.json.gz"


@dataclass
class FetchReport:
    calls: int = 0
    done: int = 0
    cached: int = 0
    failed: int = 0
    #: 'rate_limited' | 'unauthorized' | 'cap' | 'consecutive_failures' | 'time_limit' | None
    stopped: str | None = None
    statuses: dict[str, int] = field(default_factory=dict)


def _status_of(exc: BaseException) -> int | None:
    resp = getattr(exc, "response", None)
    code = getattr(resp, "status_code", None)
    return int(code) if isinstance(code, int) else None


def _is_transport(exc: BaseException) -> bool:
    return type(exc).__name__ in {"ConnectError", "ReadTimeout", "ConnectTimeout"} or (
        "TransportError" in {c.__name__ for c in type(exc).__mro__}
    )


def _now_naive() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _append_state(state_path: Path, row: Mapping[str, Any]) -> None:
    state_path.parent.mkdir(parents=True, exist_ok=True)
    with state_path.open("a") as fh:
        fh.write(json.dumps(dict(row), default=str, sort_keys=True) + "\n")


def _write_once(path: Path, payload: Mapping[str, Any]) -> None:
    """Write-once: temp file then rename; an existing file is never overwritten."""
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + f".tmp{os.getpid()}")
    with gzip.open(tmp, "wt") as fh:
        json.dump(dict(payload), fh, sort_keys=True)
    if path.exists():
        tmp.unlink()
        return
    os.replace(tmp, path)


def default_getter(rate_per_s: float = DEFAULT_RATE_PER_S) -> Callable[[str, dict[str, Any]], Any]:
    """The existing client's GET path, with its own retries off (``fetch`` does the backoff)."""
    from nba.ingest.cache import RateLimiter

    client = KalshiClient(rate_limiter=RateLimiter(min_interval_s=1.0 / rate_per_s), max_attempts=1)
    return client._get


def fetch(
    p: Plan,
    *,
    getter: Callable[[str, dict[str, Any]], Any] | None = None,
    raw_root: Path = DEFAULT_RAW_ROOT,
    state_path: Path | None = None,
    sleep: Callable[[float], None] = time.sleep,
    clock: Callable[[], datetime] = _now_naive,
    max_attempts: int = 5,
    backoff_base_s: float = 2.0,
    backoff_cap_s: float = 60.0,
    max_requests: int | None = None,
    max_consecutive_failures: int = 3,
    deadline: float | None = None,
    monotonic: Callable[[], float] = time.monotonic,
    skip: Callable[[Request], bool] | None = None,
) -> FetchReport:
    """Execute ``p``: cached raw files are re-read with zero calls; new responses are written once.

    Exponential backoff on HTTP 429, 5xx and transport errors (Kalshi sends no Retry-After). A
    request still rate-limited after ``max_attempts`` stops the run (resume later); a 401/403 stops
    it too (the batch route wanting a key means: switch to the single route, never add a key).
    ``max_consecutive_failures`` failed requests in a row that are neither a rate limit nor an
    auth refusal (404s, 400s) stop the run as ``consecutive_failures``. ``deadline`` (a
    ``monotonic`` value) stops it as ``time_limit`` before the next request; everything done so far
    is on disk and the next run resumes. ``skip`` drops requests the caller has given up on."""
    state_path = state_path or (raw_root / STATE_FILE_NAME)
    get = getter or default_getter(p.rate_per_s)
    rep = FetchReport()
    limit = p.max_requests if max_requests is None else max_requests
    consecutive = 0
    for req in p.requests:
        path = raw_path_for(req, raw_root)
        if path.exists():
            rep.cached += 1
            continue
        if skip is not None and skip(req):
            continue
        if rep.calls >= limit:
            rep.stopped = "cap"
            break
        if deadline is not None and monotonic() >= deadline:
            rep.stopped = "time_limit"
            break
        outcome: dict[str, Any] = {"request_id": req.request_id, "path": req.path}
        for attempt in range(max_attempts):
            rep.calls += 1
            try:
                body = get(req.url(), dict(req.params))
            except Exception as exc:  # classify, then back off or give up
                code = _status_of(exc)
                outcome.update(status=code, error=type(exc).__name__, attempts=attempt + 1)
                retryable = (
                    code == 429
                    or (code is not None and code >= 500)
                    or (code is None and _is_transport(exc))
                )
                if retryable and attempt < max_attempts - 1:
                    sleep(min(backoff_cap_s, backoff_base_s * (2**attempt)))
                    continue
                if code == 429:
                    rep.stopped = "rate_limited"
                elif code in (401, 403):
                    rep.stopped = "unauthorized"
                break
            fetched_at = clock()
            _write_once(
                path,
                {
                    "request": {**asdict(req), "url": req.url()},
                    "fetched_at": fetched_at.isoformat(),
                    "capture_mode": CAPTURE_MODE,
                    "response": body,
                },
            )
            outcome.update(status=200, attempts=attempt + 1, raw_path=str(path))
            outcome["outcome"] = "done"
            rep.done += 1
            break
        if outcome.get("outcome") != "done":
            outcome["outcome"] = "failed"
            rep.failed += 1
            consecutive += 1
        else:
            consecutive = 0
        key = str(outcome.get("status"))
        rep.statuses[key] = rep.statuses.get(key, 0) + 1
        outcome["at"] = clock().isoformat()
        _append_state(state_path, outcome)
        if rep.stopped:
            break
        if consecutive >= max_consecutive_failures:
            rep.stopped = "consecutive_failures"
            break
    return rep


# ------------------------------------------------------------------------------------------------
# load / reparse


def _f(block: Mapping[str, Any] | None, key: str) -> float | None:
    if not block:
        return None
    v = block.get(key)
    if v is None or v == "":
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _num(v: Any) -> float | None:
    try:
        return None if v is None or v == "" else float(v)
    except (TypeError, ValueError):
        return None


def parse_raw(raw: Mapping[str, Any], raw_path: str) -> tuple[list[tuple[Any, ...]], int]:
    """Rows for one raw file, and the count of candles refused because ``vendor_ts >= fetched_at``
    (a candle cannot be known before it closes; such a row would be a known-at lie)."""
    req = raw["request"]
    fetched_at = datetime.fromisoformat(str(raw["fetched_at"]))
    period_s = int(req["period_interval"]) * 60
    resp = raw.get("response") or {}
    if "markets" in resp:  # batch route
        per_market = [
            (str(m.get("market_ticker")), m.get("candlesticks") or []) for m in resp["markets"]
        ]
    else:  # single route
        per_market = [(str(req["tickers"][0]), resp.get("candlesticks") or [])]
    rows: list[tuple[Any, ...]] = []
    refused = 0
    for ticker, candles in per_market:
        for c in candles:
            end = c.get("end_period_ts")
            if end is None:
                continue
            vts = datetime.fromtimestamp(int(end), tz=UTC).replace(tzinfo=None)
            if vts >= fetched_at:
                refused += 1
                continue
            bid, ask, price = c.get("yes_bid"), c.get("yes_ask"), c.get("price")
            rows.append(
                (
                    ticker,
                    vts,
                    fetched_at,
                    CAPTURE_MODE,
                    period_s,
                    _f(bid, "open_dollars"),
                    _f(bid, "high_dollars"),
                    _f(bid, "low_dollars"),
                    _f(bid, "close_dollars"),
                    _f(ask, "open_dollars"),
                    _f(ask, "high_dollars"),
                    _f(ask, "low_dollars"),
                    _f(ask, "close_dollars"),
                    _f(price, "close_dollars"),
                    _num(c.get("volume_fp")),
                    _num(c.get("open_interest_fp")),
                    str(req["tier"]),
                    raw_path,
                    str(req["request_id"]),
                )
            )
    return rows, refused


def _raw_files(raw_root: Path) -> list[Path]:
    return sorted(raw_root.glob("kalshi_backfill_*/*.json.gz"))


@dataclass
class LoadReport:
    files: int = 0
    rows: int = 0
    refused_not_yet_closed: int = 0


def load(
    raw_root: Path = DEFAULT_RAW_ROOT,
    db: str | Path | duckdb.DuckDBPyConnection = DEFAULT_BACKFILL_DB,
) -> LoadReport:
    """Parse every raw file under ``raw_root`` into ``kalshi_backfill_prices`` (idempotent: a file's
    rows replace that request's earlier rows; key (ticker, vendor_ts, period_s))."""
    return load_files(_raw_files(raw_root), db)


#: rows per bulk insert (about 50 MB of Python tuples at the real store's row width)
LOAD_BATCH_ROWS = 200_000

_ARROW_TYPES: dict[str, str] = {
    "ticker": "string",
    "vendor_ts": "ts",
    "fetched_at": "ts",
    "capture_mode": "string",
    "period_s": "int32",
    "tier": "string",
    "raw_path": "string",
    "request_id": "string",
}


def _arrow_batch(rows: Sequence[tuple[Any, ...]]) -> Any:
    """Column-wise Arrow table of ``rows`` (the table's column order)."""
    import pyarrow as pa

    def typ(c: str) -> Any:
        t = _ARROW_TYPES.get(c, "float64")
        return pa.timestamp("us") if t == "ts" else getattr(pa, t)()

    cols = list(zip(*rows, strict=True)) if rows else [() for _ in _COLS]
    return pa.table({c: pa.array(list(v), type=typ(c)) for c, v in zip(_COLS, cols, strict=True)})


def _flush(con: duckdb.DuckDBPyConnection, rows: list[tuple[Any, ...]], req_ids: list[str]) -> None:
    """Replace the batch's requests in one statement each: delete their earlier rows, then insert
    the batch with the last file winning a key that two files share (the same result, row for row,
    as the file-by-file ``INSERT OR REPLACE`` it replaces: a split window's boundary minute)."""
    if req_ids:
        con.execute(f"DELETE FROM {TABLE} WHERE list_contains(?, request_id)", [req_ids])
    if not rows:
        return
    last: dict[tuple[Any, Any, Any], tuple[Any, ...]] = {}
    for r in rows:
        last[(r[0], r[1], r[4])] = r  # (ticker, vendor_ts, period_s): later files overwrite
    con.register("_backfill_batch", _arrow_batch(list(last.values())))
    try:
        con.execute(
            f"INSERT OR REPLACE INTO {TABLE} ({','.join(_COLS)}) "
            f"SELECT {','.join(_COLS)} FROM _backfill_batch"
        )
    finally:
        con.unregister("_backfill_batch")


def load_files(
    files: Iterable[Path],
    db: str | Path | duckdb.DuckDBPyConnection = DEFAULT_BACKFILL_DB,
    *,
    batch_rows: int = LOAD_BATCH_ROWS,
) -> LoadReport:
    """:func:`load` for an explicit list of raw files (the heal job loads only what it fetched).
    Bulk: rows go in as Arrow batches of about ``batch_rows`` (the file-by-file ``executemany``
    took over an hour for the 2.6 million real rows)."""
    own = not isinstance(db, duckdb.DuckDBPyConnection)
    con = open_backfill_store(db) if own else db  # type: ignore[arg-type]
    assert isinstance(con, duckdb.DuckDBPyConnection)
    con.execute(SCHEMA_SQL)
    rep = LoadReport()
    pending: list[tuple[Any, ...]] = []
    req_ids: list[str] = []
    try:
        con.execute("BEGIN TRANSACTION")
        for f in files:
            with gzip.open(f, "rt") as fh:
                raw = json.load(fh)
            rows, refused = parse_raw(raw, str(f))
            rep.files += 1
            rep.refused_not_yet_closed += refused
            rep.rows += len(rows)
            req_ids.append(str(raw["request"]["request_id"]))
            pending.extend(rows)
            if len(pending) >= batch_rows:
                _flush(con, pending, req_ids)
                pending, req_ids = [], []
        _flush(con, pending, req_ids)
        con.execute("COMMIT")
    except BaseException:
        con.execute("ROLLBACK")
        raise
    finally:
        if own:
            con.close()
    return rep


def reparse(
    raw_root: Path = DEFAULT_RAW_ROOT,
    db: str | Path | duckdb.DuckDBPyConnection = DEFAULT_BACKFILL_DB,
) -> LoadReport:
    """Drop and rebuild ``kalshi_backfill_prices`` from raw only."""
    own = not isinstance(db, duckdb.DuckDBPyConnection)
    con = open_backfill_store(db) if own else db  # type: ignore[arg-type]
    assert isinstance(con, duckdb.DuckDBPyConnection)
    try:
        con.execute(f"DROP TABLE IF EXISTS {TABLE}")
        con.execute(SCHEMA_SQL)
        return load(raw_root, con)
    finally:
        if own:
            con.close()


# ------------------------------------------------------------------------------------------------
# display helper (read-only; not wired to the app or the export)


def sql_path_literal(path: str | Path) -> str:
    """A path as a single-quoted SQL string literal (``ATTACH`` takes no bound parameter): every
    ``'`` doubled, and a NUL byte refused (adversary 2026-12-02, minor 5)."""
    s = str(Path(path))
    if "\x00" in s:
        raise ValueError("path contains a NUL byte")
    return "'" + s.replace("'", "''") + "'"


def prices_with_backfill(
    live_db: str | Path,
    backfill_db: str | Path,
    tickers: Iterable[str],
    *,
    start: datetime | None = None,
    end: datetime | None = None,
) -> list[dict[str, Any]]:
    """Live snapshot rows and backfill rows for ``tickers``, side by side, each WITH its
    ``capture_mode`` ('live' for ``kalshi_prices`` source='live', 'backfill' otherwise) and its own
    known-at (``known_at``: our snapshot time for live rows, ``fetched_at`` for backfill rows) and
    ``vendor_ts`` (NULL for live rows). Never merged into one unlabeled series. Both stores are
    attached READ_ONLY."""
    tick = sorted(set(tickers))
    con = duckdb.connect(":memory:")
    try:
        con.execute(f"ATTACH {sql_path_literal(live_db)} AS live (READ_ONLY)")
        con.execute(f"ATTACH {sql_path_literal(backfill_db)} AS bf (READ_ONLY)")
        rows = con.execute(
            f"""
            SELECT ticker, ts AS price_ts, 'live' AS capture_mode, ts AS known_at,
                   CAST(NULL AS TIMESTAMP) AS vendor_ts, yes_bid, yes_ask, last, volume,
                   open_interest
            FROM live.kalshi_prices
            WHERE source = 'live' AND list_contains(?, ticker)
              AND (? IS NULL OR ts >= ?) AND (? IS NULL OR ts <= ?)
            UNION ALL
            SELECT ticker, vendor_ts AS price_ts, capture_mode, fetched_at AS known_at, vendor_ts,
                   yes_bid_close, yes_ask_close, price_close, volume, open_interest
            FROM bf.{TABLE}
            WHERE list_contains(?, ticker)
              AND (? IS NULL OR vendor_ts >= ?) AND (? IS NULL OR vendor_ts <= ?)
            ORDER BY ticker, price_ts, capture_mode
            """,
            [tick, start, start, end, end, tick, start, start, end, end],
        )
        names = [d[0] for d in rows.description or []]
        return [dict(zip(names, r, strict=True)) for r in rows.fetchall()]
    finally:
        con.close()


# ------------------------------------------------------------------------------------------------
# CLI: python -m nba.kalshi backfill <gaps|plan|fetch|load|reparse> ...


def _dt(s: str) -> datetime:
    d = datetime.fromisoformat(s)
    return d.astimezone(UTC).replace(tzinfo=None) if d.tzinfo else d


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="python -m nba.kalshi backfill")
    ap.add_argument("action", choices=["gaps", "plan", "fetch", "load", "reparse"])
    ap.add_argument("--live-db", default=str(DEFAULT_KALSHI_DB), help="read-only")
    ap.add_argument("--lineups-db", default=str(DEFAULT_LINEUPS_DB), help="read-only")
    ap.add_argument("--backfill-db", default=str(DEFAULT_BACKFILL_DB))
    ap.add_argument("--raw-root", default=str(DEFAULT_RAW_ROOT))
    ap.add_argument("--since", type=_dt, default=None, help="UTC, ISO")
    ap.add_argument("--until", type=_dt, default=None, help="UTC, ISO")
    ap.add_argument("--window-h", type=float, default=DEFAULT_WINDOW_H)
    ap.add_argument("--rate", type=float, default=DEFAULT_RATE_PER_S, help="requests per second")
    ap.add_argument("--max-requests", type=int, default=DEFAULT_MAX_REQUESTS)
    ap.add_argument("--single", action="store_true", help="single-ticker route, no batch")
    ap.add_argument("--historical-cutoff", type=_dt, default=None)
    ap.add_argument("--dry-run", action="store_true", help="fetch: print the plan, no call")
    return ap


def main(argv: Sequence[str] | None = None) -> int:
    a = build_parser().parse_args(argv)
    if a.action in ("load", "reparse"):
        fn = load if a.action == "load" else reparse
        lrep = fn(Path(a.raw_root), a.backfill_db)
        print(json.dumps(asdict(lrep)))
        return 0
    if a.action == "fetch" and not a.dry_run:
        assert_backfill_target(a.backfill_db)  # fail before any call if the target is wrong
    tips, no_teams = load_tips(a.lineups_db, since=a.since, until=a.until)
    rep = find_gaps(a.live_db, tips, since=a.since, until=a.until, window_h=a.window_h)
    gap_summary = {
        "gaps": len(rep.gaps),
        "gap_hours": round(sum(g.minutes for g in rep.gaps) / 60.0, 1),
        "missed_ticks": sum(g.missed_ticks for g in rep.gaps),
        "gaps_without_pretip_markets": rep.gaps_without_pretip_markets,
        "market_windows": len(rep.markets),
        "events": len({m.event_code for m in rep.markets}),
        "games_without_team_ids": len(no_teams),
    }
    print(json.dumps(gap_summary))
    if a.action == "gaps":
        for g in rep.gaps:
            n = sum(1 for m in rep.markets if m.gap_id == g.gap_id)
            print(f"{g.start:%Y-%m-%d %H:%M}Z -> {g.end:%Y-%m-%d %H:%M}Z {g.minutes:7.1f} min "
                  f"missed={g.missed_ticks:3d} pretip_markets={n}")  # fmt: skip
        return 0
    p = plan(
        rep,
        use_batch=not a.single,
        historical_cutoff=a.historical_cutoff,
        rate_per_s=a.rate,
        max_requests=a.max_requests,
    )
    print(json.dumps(p.summary()))
    if a.action == "plan" or a.dry_run:
        return 0
    frep = fetch(p, raw_root=Path(a.raw_root))
    print(json.dumps(asdict(frep)))
    return 1 if frep.stopped in ("rate_limited", "unauthorized") or frep.failed else 0
