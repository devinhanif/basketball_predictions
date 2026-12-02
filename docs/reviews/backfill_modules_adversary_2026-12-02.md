# Adversary review: Kalshi and sportsbook backfill modules (2026-12-02)

Verdict: APPROVED

Adversary verdict: **SURVIVES**. No blockers. Merge to main after the replay oracle comes back unchanged and Devin
gives his go. The minors below can go in a follow-up; none of them affects the rows already loaded.

## Summary
- Isolation holds. Neither tool can write a live store or a table a frozen rule reads through a symlink, a `..` path, a
  case variant or a misnamed file. The one bypass is a deliberate hard link named `*backfill*` (minor). No reader globs
  either backfill store.
- Known-at is honest in both real stores: `capture_mode='backfill'` on every row, `fetched_at` after the vendor time on
  every row, and odds snapshots at or before the requested time and before tip on every row.
- Re-derivation from raw reproduces both stores exactly: Kalshi 2,629,093 of 2,629,093 rows (18 of 18 dates, checksums
  match); odds 108,651 of 108,651 rows (107 of 107 files, checksums match).
- Spend guards: 10 of 14 mutants are killed by the tests. The 4 that survive are untested wiring (2) or behaviour the
  raw cache already provides (1), plus the Kalshi resume path, which is tested. Real raw, state and ledger files hold no
  key-shaped string.
- Gates: ruff 0, format 0, mypy 0, pytest (kalshi, odds, layering) 475 passed, exit 0.

## Scope reviewed
Branch `agent/adversary-backfill` (a2e0692d = main 2bedf2f2 + kalshi dbf22a5d + odds 3c6d0383). 11 files, +4,086 lines,
all additive except 8 lines in `nba/kalshi/__main__.py`. Real data was read through absolute paths in the main
checkout, with every DuckDB connection `read_only=True`. No vendor call, no `.env` read, no oracle run, no fit, no
season-2025 read.

## Blockers
None.

## Minors (severity-ranked; each with line and fix)
1. **Hard-link bypass of both path guards** (minor; it takes a deliberate operator act).
   `nba/kalshi/backfill.py:146-153` and `nba/odds/backfill.py:245-250` check only the resolved *name*. I made a hard
   link `evil_backfill.duckdb` to a scratch file named `kalshi.duckdb`, and `assert_backfill_target` ACCEPTED it. I
   linked `odds_backfill.duckdb` to a scratch `market_asof.duckdb`, and `assert_backfill_db` ACCEPTED it. Symlink,
   `..` and upper-case variants were all refused.
   Fix: in both guards, when the target exists, refuse `p.stat().st_nlink > 1`. Better still, refuse any target whose
   `(st_dev, st_ino)` equals that of a protected store under the data root.
2. **The backfill's spend-floor and mid-run cap wiring is untested** (minor).
   Mutant O4 sets `min_server_remaining=0` and mutant O5 sets `max_credits=10**9`, both at
   `nba/odds/backfill.py:177-178`. Both SURVIVE the tests (19 passed). The shared client enforces both limits
   (`the_odds_api.py:451-460`), but nothing checks that the backfill passes them through. The up-front cap check
   (`backfill.py:645`) is tested and does cover the plan. It does not cover events calls repeated after a failed item:
   the plan counts one events call per game (`price_plan`, line 507), and a failed item does not record its event id.
   Fix: add a test asserting that `cfg.history_config().max_credits == cfg.max_credits` and
   `.min_server_remaining == cfg.min_server_remaining`. Add a test where a fake client raises `CreditBudgetExceeded`
   mid-run and the run reports `aborted`.
3. **`reparse` / `load` on the Kalshi store is far too slow to be a practical audit** (minor).
   `nba/kalshi/backfill.py:765` inserts row by row with `executemany`. In a scratch reparse of the real raw it wrote
   about 22 MB of about 196 MB in 13 minutes, so the full rebuild would take more than an hour; I stopped it. I
   re-derived the store with the module's own `parse_raw` instead (result below).
   Fix: build each file's rows into an Arrow or Polars frame, then `DELETE ... WHERE request_id=?` followed by
   `INSERT OR REPLACE ... SELECT * FROM frame`.
4. **Kalshi fetch has no consecutive-failure stop** (minor). `nba/kalshi/backfill.py:626-630` stops only on 429
   (after backoff) and on 401/403. A run of 404s or 400s continues up to `max_requests` (default 1,000). The real run
   had 1,212 of 1,212 at 200, so nothing was lost.
   Fix: stop after 3 consecutive `failed` outcomes, as the odds tool does.
5. **`prices_with_backfill` interpolates paths into SQL** (minor). `nba/kalshi/backfill.py:813-814` uses
   `ATTACH '{path}'`, and a path containing `'` breaks the statement. The helper is not wired to the app or the export.
   Fix: refuse paths containing `'`, or escape them by doubling the quote.
6. **Vendor `last_update` can be later than `snapshot_ts`** (minor; a documentation point). 20,458 of 108,651 odds rows,
   all `t60`, are up to 21 s later. None is later than `requested_at` (0 rows) or tip (0 rows). Any future rule should
   use `requested_at` or `snapshot_ts` as known-at, never `last_update`.
   Fix: one line in `docs/reviews/odds_backfill_plan_2026-12-02.md`.
7. **Exchange books carry extreme and one-sided prices** (minor; for consumers). novig and prophetx hold 5,170 rows with
   |American| > 5,000 (minimum −100,000) and 15,732 rows with `implied_prob` NULL. A further 309 NULLs come from betmgm,
   williamhill_us and betonlineag. Pinnacle's range is −998 to +717 with 0 NULLs. This is the existing parser's
   behaviour and is not new. Fix: any display or rule that reads exchange rows must filter on `implied_prob IS NOT NULL`
   and a price band.
8. **`nba/kalshi/__main__.py` sits in the replay closure** (process note). `nba/daily/replay_season.py:239` imports
   `nba.kalshi.__main__`. The change is a lazy dispatch with no new module-level import, but the closure is touched, so
   the oracle run is needed (it is already planned).

## Attacks and results

| # | Check | Command / method | n | Result | Pass |
|---|---|---|---|---|---|
| 1a | Path guards: symlink, `..`, case, misnamed file | scratch files in the scratchpad; called `assert_backfill_target` / `assert_backfill_db` | 6 probes | symlink, `..` and case refused; hard link accepted (minor 1) | pass with minor |
| 1b | Writable connects | read both modules: Kalshi has one writable `duckdb.connect`, in `open_backfill_store` (line 161), behind the guard, and every other connect is `read_only=True`; odds writes only in `BackfillStore._connect` (line 561), behind the guard in `__init__`; `ATTACH` appears only in `prices_with_backfill`, both `READ_ONLY` | 2 modules | no other write path | pass |
| 1c | Readers that could pick up a backfill store | `grep -rn "glob(\|rglob(\|iterdir()" nba/ research/ ops/`; `grep -rln "odds_backfill\|kalshi_backfill\|book_odds_backfill" nba/ ops/ configs/ research/` | every glob in the tree | every reader names an exact file or a scoped subdirectory (`kalshi/<series>`, `kalshi_trades`, dated dirs); the LINE_CAL_LIVE gate opens `data/markets/market_asof.duckdb` and selects `FROM live_book_odds`; no non-test file names either backfill store | pass |
| 2a | Odds known-at | SQL on the real `odds_backfill.duckdb` (`scratchpad/odds_checks.py`) | 108,651 rows | `capture_mode='backfill'` 108,651/108,651; `fetched_at` NULL 0, ≤ snapshot 0, < tip 0 (all fetched 1.8–42.8 days after tip); snapshot > requested 0; snapshot ≥ tip 0; requested is exactly T-60 (t60) and T-1 (close); staleness is a constant 4.4 min (t60) and 3.4 min (close) | pass |
| 2b | Kalshi known-at | SQL on the real `kalshi_backfill.duckdb` (`scratchpad/k1.py`) | 2,629,093 rows; 43,921 tickers; 1,212 requests | `capture_mode='backfill'` on every row; `fetched_at ≤ vendor_ts` 0 (minimum lead 19.9 h); every `vendor_ts` on the minute; `period_s=60` on every row | pass |
| 2c | Kalshi `vendor_ts` is the END of the minute | joined live `kalshi_prices` snapshots (not on the minute) to backfill candles at candidate labels; share where bid and ask match within 0.0005 (`scratchpad/k2b.py`) | 23,675 pairs at the best label | label = floor(t): 82.6% match, mean abs bid diff 0.0027; floor−1: 71.9%; ceil: 72.4%; floor−2: 66.1%. The peak at floor(t) is what end-of-minute labels predict (the last closed candle at t); start-of-minute labels would peak at floor−1. This matches the build doc (line 45) | pass |
| 2d | No forward fill | candles in raw vs rows stored; minute steps within ticker and request | 2,629,093 candles | rows = candles exactly; 929,284 steps longer than 1 min stay as gaps; zero-volume repeated quotes are vendor-returned candles, not code fills (`parse_raw` maps candles 1:1) | pass |
| 2e | Reparse equals load, Kalshi | `parse_raw` over all raw files, per-date count + sums (`vendor_ts` epoch, bid close, ask close, volume, OI) vs store (`scratchpad/k_reparse.py`) | 18 dates, 1,212 files | 18/18 match, 2,629,093 = 2,629,093, refused-not-closed 0. The module's own `reparse` into a scratch store was too slow to finish (minor 3) | pass |
| 2f | Reparse equals load, odds | `parse_event_odds` + `backfill_rows` per raw odds file, sha256 of sorted rows vs store rows with the same `raw_file` (`scratchpad/odds_reparse.py`) | 107 files | 107/107 checksums match; 108,651 = 108,651 | pass |
| 3 | Live entry point | read `__main__.py` diff; ops invocation is `python -m nba.kalshi snapshot` (`ops/vm/install_cron.sh:41`); `KNOWN_EDGES` and `tests/test_layering.py` unchanged; grep for importers | n/a | dispatch fires only when `argv[0]=="backfill"` (not `backfill-historical`); it builds a list from argv and cannot raise; no new import at module import time; neither backfill module is imported by `nba/daily`, `nba/props` or `nba/export` | pass |
| 4 | Spend and guard mutants | `scratchpad/mut.py`: one replacement at a time, the module's test file run, source restored; `git diff --stat` clean afterwards | 14 mutants | killed: O1 cap check, O2 consecutive-3, O3 401 swallowed, O6 events unpriced, O7 holdout, O8 non-regular-season, O10 odds store guard, K1 name guard, K2 not-closed refusal, K3 401 stop, K4 cached skip. Survived: O4 floor 0, O5 client cap (minor 2); O9 state-skip removed (benign: the client's raw cache returns cached files with 0 credits, `the_odds_api.py:698-701`) | pass with minor |
| 4b | Key exposure | scanned real odds raw (172 files), state and ledger; Kalshi state and raw (`scratchpad/keyscan.py`, `zgrep`) | 172 + 4 + 1,213 files | no `apiKey`/`api_key` text; every 32-hex token is a vendor event id (119 in raw and 65 in state/ledger, 0 not an event id); Kalshi auth or key strings 0. Key on the command line or in logs: the client puts it only in httpx `params` (`the_odds_api.py:754`), scrubs error text (line 396) and refuses to write a raw file containing it (line 715) | no key found |
| 5a | Odds sanity | `scratchpad/odds_checks.py`, `odds2.py` | 108,651 | duplicates on (game, kind, book, market, outcome, player, side, point) 0; 9 books as configured; markets as planned (t60: 4 prop + 3 core; close: 3 core); games outside the 77 targets 0; season 2026 and prefix `00226` only; points in range; `player_id` NULL on prop rows 0; extreme exchange prices (minor 7) | pass |
| 5b | The two T-60 targets without Pinnacle props | same | 2 games | 0022600232 and 0022600297: Pinnacle has h2h, spreads and totals (2 rows each) and no props; the other 8 books have props (for example DraftKings 80 and 76 prop rows). The vendor's Pinnacle carried no player props at that snapshot | n/a (explained) |
| 5c | Kalshi sanity | `scratchpad/k1.py` | 2,629,093 | duplicate PK 0; key shared by two requests 0; any bid, ask or price < 0 or > 1: 0; bid close > ask close 0; bid = ask 0; low > high 0; volume and OI ≥ 0; state file 1,212 done / 1,212 HTTP 200 | pass |
| 6 | Gates | `uv run ruff check nba/ research/ tests/`; `uv run ruff format --check nba/ research/ tests/`; `uv run mypy nba/ research/`; `uv run pytest tests/kalshi tests/odds tests/test_layering.py --no-cov` | 803 files (mypy) | ruff exit 0; format exit 0; mypy exit 0; pytest 475 passed, exit 0 | pass |

The six claim checks (shuffled labels, planted future, missingness, knockout, replication, integer support) do not
apply: these are data-capture tools and no model claim is made. Their part of "planted future" is covered here by the
known-at checks (2a, 2b), the not-yet-closed refusal (mutant K2), and the CHECK constraints (`fetched_at > vendor_ts`
for Kalshi; `capture_mode='backfill'` for both).

## Playbook check
Model class: none (market data capture, no model). The five questions: information or capacity, n/a; enough data,
n/a; test validity: the tests are fixture-only and network-free, and the mutants show they bite except for the two
wiring gaps; lineage and inherited guards: the odds tool reuses the shared `HistoricalClient` (key scrub, ledger, 429
schedule, holdout refusal) and the Kalshi tool reuses `KalshiClient._get` with its own retries off; scored against:
nothing. Any later use of these rows in a rule needs its own pre-registration that names `capture_mode='backfill'`
and a known-at column.

## Not verified
- The module's own `reparse` command run end to end on the real raw (stopped as too slow; equivalence was shown through
  `parse_raw`).
- Whether Kalshi candles fall after tip (I did not join tips to the backfill rows). The plan bounds windows at tip
  (`find_gaps`). A candle after tip would not be a known-at lie (its `fetched_at` is later still), but it would be
  outside the declared use.
- Whether `ops/vm/sync_from_mac.sh` or `research/colab/pull.py` (`*.duckdb`) would copy the backfill stores. Both are
  copies, not frozen-rule readers.
- The replay oracle (not mine to run).

## Pre-merge steps (main session)
1. Run the replay oracle on this branch (`__main__.py` is in the closure); it must be unchanged.
2. Get Devin's go.
3. Merge `agent/adversary-backfill` (or the two source branches) into main by explicit paths.
4. Optional follow-up branch: minors 1–5 (guard inode check, wiring tests, bulk load, consecutive-failure stop, ATTACH
   quoting); minor 6 as a doc line.

## Drafted rows (not appended)
- DECISIONS (draft): "2026-12-02: Kalshi and sportsbook backfill tools merged after adversary review SURVIVES
  (docs/reviews/backfill_modules_adversary_2026-12-02.md). Why: isolation and known-at verified on the real stores,
  and reparse reproduces both exactly. Reverses if: any backfill row is found in a live table, or a frozen rule's
  population changes."
