# Sportsbook odds backfill: plan, cost and dry run (2026-12-02)

Work label: *follows advice* (survey docs/reviews/capture_gaps_backfill_survey_2026-12-02.md, decision 3; Devin approved
about 30,000 prepaid credits, DECISIONS 2026-12-02). Nothing was requested from the vendor: no key read, no paid call,
no order (the project never places one). Live stores opened `read_only=True`, counts and times only; no forecast, no
outcome, nothing from season 2025.

## Phone summary

1. Targets: 77 season-2026 regular-season games (58 without a Pinnacle T-60 prop line, 63 without a close; 44 both).
2. Plan: 107 odds calls + 65 events calls = **5,595 credits** against the 30,000 cap (19% of it).
3. Trick: name nine books with `bookmakers=` instead of `regions=`; the vendor bills up to 10 books as one region, so
   Pinnacle + DraftKings + FanDuel + BetMGM + Caesars + BetRivers + BetOnline + Novig + ProphetX cost the same as Pinnacle alone.
4. Cut: 14 closes we already hold at 5-9 minutes, props at the close, a second block of books, everything else. The full cut list is in section 3.
5. New tool `nba/odds/backfill.py` (additive; `history_pull.py` unchanged), own store, `capture_mode='backfill'`, refuses live stores.
6. Run window: today before **16:00 CST** (first tip tonight 18:00 CST; the 16:30 limit would break the 2-hour rule), or tomorrow morning.

## 1. Target list

Source: `data/lineups/lineups.duckdb` `game_tips` (real scheduled tips; game ids `00226...` = 2026 regular season,
tipped before 2026-12-02 19:00Z: 311 games), `data/markets/market_asof.duckdb` `live_book_odds`, team ids from
`nba.duckdb` `games` (season 2026; ids only). Written by `python -m nba.odds.backfill targets` to
`configs/odds_backfill_targets_2026-12-02.json` (ids, dates, tip times, team ids, flags; nothing else).

* **Needs T-60**: no `live_book_odds` row with `book='pinnacle'`, `snapshot_kind='t60'`, a market in {player_points,
  player_rebounds, player_assists, player_threes}, `received_at < tip` and `tip - received_at >= 55 min` (the frozen
  rule's window). **58 games.**
* **Needs close**: no `snapshot_kind='close'` row for {h2h, spreads, totals} received before tip. **63 games.**
* Union 77, both 44. Matches the survey exactly (58 / 63).

**Partial captures.** None for T-60: every game with any T-60 capture had Pinnacle props in the window (Pinnacle comes
in the same call as every other book). For the close: 14 of the 63 have a live core-market capture 5.0-9.3 minutes
before tip (mostly the `t5` tick). The vendor's archive is a 5-minute snapshot, so a backfilled close
for them would be at most about 5 minutes fresher than what we hold. They are **not bought**
(`close_skip_if_live_lead_le_min: 10`) and listed as cut. The other 49 have nothing within 10 minutes (26 have no
pre-tip core capture at all; 8 have one 10-30 min out; 4 at 30-60; 11 only over 60).

| game_date (ET) | games | need T-60 | need close | of which close bought | cause (survey) |
|---|---|---|---|---|---|
| 10-20 | 1 | 1 | 0 | 0 | opening week: store-lock fights, OOM kills, unmatched events |
| 10-21 | 5 | 2 | 3 | 2 | same |
| 10-22 | 1 | 1 | 1 | 0 | same |
| 10-23 | 7 | 7 | 7 | 7 | same |
| 10-26 | 2 | 0 | 2 | 0 | same |
| 11-02 | 5 | 0 | 5 | 0 | not traced (one missed 5-minute close tick) |
| 11-04 | 1 | 0 | 1 | 0 | same |
| 11-09 | 1 | 0 | 1 | 0 | same |
| 11-14 | 5 | 5 | 5 | 5 | the-odds-api.com key deactivated (HTTP 401) |
| 11-15 | 9 | 9 | 9 | 9 | same |
| 11-16 | 7 | 7 | 3 | 3 | same |
| 11-24 | 1 | 1 | 0 | 0 | Mac asleep on battery |
| 11-25 | 4 | 2 | 4 | 2 | same |
| 11-27 | 11 | 7 | 7 | 6 | same |
| 11-28 | 5 | 4 | 5 | 5 | same |
| 11-29 | 10 | 10 | 10 | 10 | same |
| 11-30 | 2 | 2 | 0 | 0 | same |
| **total** | **77** | **58** | **63** | **49** | |

By cause: opening week 11 T-60 / 13 close; untraced 0 / 7; key deactivated 21 / 17; battery 26 / 26.

## 2. The request set and its price

Vendor formula (the-odds-api.com v4 guide): historical event odds cost `10 x markets x regions`; historical events
cost 1 (0 when none). With `bookmakers=` "every group of 10 bookmakers is the equivalent of 1 region". Our own ledger
confirms it: the 2026-10-23 movement pull named 9 books with 7 markets and was billed **70** on 3,979 calls
(`data/odds/budget/the_odds_api_movement_ledger.jsonl`).

| Snapshot | Requested time | Markets | Books (1 billing unit) | Games | Credits per call | Credits |
|---|---|---|---|---|---|---|
| t60 | tip - 60 min | player_points, player_rebounds, player_assists, player_threes, h2h, spreads, totals (7) | 9 named | 58 | 70 | 4,060 |
| close | tip - 1 min | h2h, spreads, totals (3) | same 9 | 49 | 30 | 1,470 |
| events | at the game's first snapshot; the event id is reused for its second | | | 65 | 1 | 65 |
| **total** | | | | | | **5,595** of 30,000 |

By market: each prop market 580, h2h / spreads / totals 1,070 each. By date: 10-20 71, 10-21 204, 10-22 71,
10-23 707, 11-14 505, 11-15 909, 11-16 587, 11-24 71, 11-25 202, 11-27 681, 11-28 435, 11-29 1,010, 11-30 142.
This is an upper bound: a market the vendor does not return is not charged, and an empty events list is free.

**Books** (vendor bookmaker page): `us` = BetOnline, BetMGM, BetRivers, BetUS, Bovada, Caesars, Circa, DraftKings,
Fanatics, FanDuel, LowVig, MyBookie; `eu` = Pinnacle plus Betfair Exchange, Unibet, William Hill, Marathon, 1xBet and
about 20 European books; `us_ex` = Kalshi, Polymarket, Novig, ProphetX, BetOpenly, Limitless. Regions would cost
70 each (eu alone), 140 (eu + us), 210 (plus us_ex). The nine named books take what each region is for: Pinnacle (the
sharp reference every frozen rule and the line-calibration family uses), the US retail books that list the players
Pinnacle skips (in our live T-60 capture they each cover all 253 games, Pinnacle prices fewer players), BetOnline
(sharp-leaning offshore) and the two exchanges (Novig, ProphetX) that price props on every game. A second region is
not worth 2x: the books that matter fit in one billing unit.

**Why T-60 includes the core lines and the close does not include props.** Same call, so the T-60 game lines are the
cheapest part of the set (30 of the 70). Props at the close have no current use (no rule or screen reads a backfilled
prop close; a closing-line study on props would be a new pre-registered question first).

**Close at tip - 1.** The vendor returns the snapshot at or before the requested time (5-minute cadence), so the row is
from [tip - 6, tip - 1]; the live `close` kind is the last tick in [tip - 5, tip]. A request exactly at tip risks a
snapshot taken after the scheduled start.

## 3. Cut list (not in the plan; price if added)

| Cut | Credits | Why cut |
|---|---|---|
| Close for the 14 games we hold at 5.0-9.3 min | 432 (14 x 30 + 12 events) | at most one 5-minute snapshot fresher than what we have |
| Props at the close, 49 games, same books | 1,960 | no use yet; a prop closing-line question would be pre-registered first |
| A second block of up to 10 books (Bovada, LowVig, Fanatics, Circa, Betfair Exchange, BetOpenly, Polymarket, Kalshi, ...) | 5,530 | doubles the price; Kalshi and Polymarket keep free public price history of their own (Kalshi candles; survey section 3) |
| A tenth book (for example Polymarket) in the same unit | 0 by the docs, unverified at exactly 10 | billing proven for 9 books only; not worth a surprise |
| eu + us regions instead of named books | 9,590 (vs 5,530 odds) | same coverage for Pinnacle and US books, plus 20 European books we never read |
| Every other missed schedule point (t90 ... t5, about 1,900 game-slots, core markets) | about 133,000 | over the cap; line movement on missed days is not worth 24x the plan |
| The live job's full 89-market set at T-60 + close | about 95,000 | over the cap |

## 4. The tool

`nba/odds/history_pull.py` could not do this unchanged: it reads every game of a season from `nba.duckdb` + schedule
parquet (no explicit game list), writes only `odds_history.duckdb` / its own raw dir, ledger and state (paths from
`configs/odds_history.yaml`, shared with the 2022-2024 pulls and their 2.25M cap), has no close kind and no
`capture_mode`. Rather than bolt flags onto a puller that owns a store with history, I added a separate small module
that reuses its pieces unchanged (`HistoricalClient`, `CreditLedger`, `match_event`, `parse_event_odds`, `PullState`):

* `nba/odds/backfill.py` (new): `python -m nba.odds.backfill {targets,plan,run,verify} [--data-root DIR] [--config F]`.
  - `targets`: read-only target list (section 1).
  - `plan`: the dry run. Never builds a client, never reads the key, creates no file; prints every request, credits
    by snapshot, by market, by date and the total, and exits 4 if the total is over the cap.
  - `run`: one request per second (`min_interval_s: 1.0`), raw response gzipped write-once to
    `data/raw/odds_backfill_2026-12-02/2026/<game_id>/` before parsing, own state
    (`data/odds/backfill/odds_backfill_state.jsonl`) and own credit ledger
    (`data/odds/backfill/odds_backfill_ledger.json` + `.jsonl`, cap 30,000 events included). Refuses before the first
    call when plan + already spent > cap. Stops at once on HTTP 401/403 (`AuthError`), on the cap or the server floor
    (100,000 remaining), and after 3 consecutive failed items; HTTP 429 backs off 5, 10, 20 ... 120 s (honours
    `Retry-After`) then stops. Resumable: a rerun skips done items and re-reads raw files at 0 credits.
  - `verify`: section 6, read-only.
* Store `data/odds/odds_backfill.duckdb`, single table `book_odds_backfill`: the historical row schema plus
  `capture_mode VARCHAR NOT NULL CHECK (capture_mode = 'backfill')`, `fetched_at` (ours, from the raw file),
  `snapshot_ts` (the vendor's snapshot time), `requested_at` (the time we asked for), `last_update` (vendor, per book),
  `request_scope` (the books requested), `tipoff`.
* `assert_backfill_db` refuses `market_asof.duckdb`, `odds_history.duckdb`, `nba.duckdb`, `kalshi.duckdb`,
  `lineups.duckdb` and any file not named `*backfill*.duckdb`, before anything is opened.
* Targets are refused unless season 2026 and a `00226` game id; season 2025 raises `HoldoutRefused`.
* `configs/odds_backfill.yaml` (new), `configs/odds_backfill_targets_2026-12-02.json` (new).
* Tests `tests/odds/test_backfill.py` (19, recorded probe payloads + fake HTTP, no network): every forbidden store
  refused with no request and no file; holdout and non-regular-season ids refused; vendor-formula pricing incl.
  near-close skip, region doubling and the 11-book second unit; `plan` creates nothing; end-to-end run writes only
  `book_odds_backfill`, every row `capture_mode='backfill'` with `fetched_at` and `snapshot_ts <= requested_at`, the
  event id reused, a rerun makes 0 requests; the CHECK constraint rejects `'live'`; 401 stops after 1 call; 3
  consecutive 422s stop after 3 calls; cap refusal before any call; 429 backs off and continues; the source never
  names `live_book_odds` or `kalshi_prices` in a write and has no order/portfolio path; `verify` output.

## 5. Run command (Devin's go; not run)

When: today between now and **16:00 CST** (tonight's first tip is 18:00 CST; the live capture shares the key and its
close must never wait), or tomorrow morning ending two hours before tomorrow's first tip. About 172 requests at 1 per
second plus store writes: under 10 minutes.

```
cd /Users/devin/Downloads/nba-wt-odds-backfill
uv run python -m nba.odds.backfill plan --data-root /Users/devin/Downloads/nba-prediction | tail -1
uv run python -m nba.odds.backfill verify --data-root /Users/devin/Downloads/nba-prediction
uv run --env-file /Users/devin/Downloads/nba-prediction/.env python -u -m nba.odds.backfill run --data-root /Users/devin/Downloads/nba-prediction; echo "rc=$?"
```

The first line must end `credits_total=5,595 cap=30,000 WITHIN CAP` (less if part is already done). The second records
the baseline: `live_book_odds rows for the 77 target games (must not change): 3968937` at 13:03 CST today.

A healthy start of `run` (stdout line, then log lines on stderr):

```
odds-backfill RUN store=/Users/devin/Downloads/nba-prediction/data/odds/odds_backfill.duckdb pending_odds_calls=107 events_calls=65 planned_credits=5,595 cap=30,000
<time> INFO 0022600002 2026-10-20 t60: rows=<hundreds to a few thousand> books=<6-9> credits=71
<time> INFO 0022600085 2026-10-21 t60: rows=... books=... credits=71
<time> INFO 0022600086 2026-10-21 t60: rows=... credits=71
<time> INFO 0022600089 2026-10-21 close: rows=<tens> books=... credits=31
...
```

T-60 items cost 71 (events + odds), a close after its game's T-60 costs 30, a close-only game 31. Unhealthy and
self-stopping: `ABORTED: AuthError` (key; nothing else to do, tell Devin), `ABORTED: CreditBudgetExceeded`,
`ABORTED: 3 consecutive failures`, `REFUSED: plan ... exceeds the cap`. `rc=4` on any of them; rerunning the same
command resumes for free.

## 6. After-run checks

```
cd /Users/devin/Downloads/nba-wt-odds-backfill
uv run python -m nba.odds.backfill verify --data-root /Users/devin/Downloads/nba-prediction
cat /Users/devin/Downloads/nba-prediction/data/odds/backfill/odds_backfill_ledger.json
```

`verify` prints: rows, games and books per snapshot; **share recovered** (`recovered t60 (pinnacle props): n/58`,
`recovered close (any core row): n/49`); **staleness** (requested time minus vendor snapshot time, min / median / max,
expected 0-5 min); rows violating `snapshot_ts <= requested_at < tip`, `capture_mode='backfill'` or a null
`fetched_at` (must be 0); rows by date and book; and **`live_book_odds rows for the 77 target games`**, which must
equal **3968937** (the live job never writes past games, and this tool cannot open that store). The ledger's `spent`
must be at most 5,595.

## 7. Uses and limits (standing rule, DECISIONS 2026-12-02)

Backfilled rows are display ("filled in later from the vendor's archive"), market-only comparisons and newly
pre-registered rules that declare them. They are never "captured live before tip": LINE_CAL_LIVE, the forward
scorecard, CAL_FORWARD, GAME_SCRIPTS_FORWARD, INGAME_LINE_CAL_FWD, JARVIS, EV and paper trades never read
`book_odds_backfill`. No model prediction is read or joined anywhere in this tool.
Readers (adversary 2026-12-02, minors 6 and 7): any later use takes `requested_at` or `snapshot_ts` as known-at, never
the book's `last_update` (20,458 t60 rows carry a `last_update` up to 21 s after `snapshot_ts`); rows from novig and
prophetx with absurd prices (|American| > 5,000) or no implied chance (`implied_prob IS NULL`) must be filtered out
by the reader.

## 8. Not verified

* That the vendor's archive holds all nine books (and Pinnacle props) for 11-14..11-16 and the battery days; expected
  yes, the archive is a superset of what the live endpoint showed. The `verify` share answers it after the run.
* Billing for exactly these nine book keys with 3 markets (the 9-book, 7-market price is proven; 30 is the same rule).
* Whether any target game was postponed (an events match failure costs 1 credit; three in a row stop the run).
* Tomorrow's first tip time (check `game_tips` before a morning run).
* The vendor's per-second limit for historical routes (not stated; 1 request per second is our own pace).
