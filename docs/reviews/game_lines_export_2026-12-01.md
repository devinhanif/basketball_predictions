# Build note: `game_lines` and `team_game_factors` in the nightly export (2026-12-01)

Branch `agent/market-game-lines-export`, cut from main 25927ce5. This is build and test only: **not merged**, and main
is untouched. Live path (`nba/export`): before any merge it needs an adversary review, the replay oracle and Devin's go.

Why: Devin, 12-01, asked to see "spread, moneyline, 1st half winner, 2nd half winner" and "4 factors and pace" in the
app. The survey (`docs/reviews/team_markets_survey_2026-12-01.md`, branch `agent/market-team-markets-survey`) found that
the half markets are already captured and paid for, but none of it reaches the export. It also found that the export's
`box_scores` cannot give the four factors.

Advice or momentum: this follows Devin's ask, relayed by the coordinator, and the survey's recommended smallest step
(export tables, not new pulls).

## What changed

| file | change |
|---|---|
| `nba/export/game_lines.py` (new) | reads `live_book_odds` (one filtered read-only query); book rows, de-vig, sportsbook consensus |
| `nba/export/team_factors.py` (new) | four factors and pace from `player_game_stats` and `possessions`, season 2026 only |
| `nba/export/build.py` | two new `TABLES` entries; `_game_lines_stage` and `_factors_stage` (each guarded so it can never fail the export); `team_markets=True` parameter; two new manifest blocks |
| `nba/export/__main__.py` | `--no-team-markets` flag (default on) |
| `tests/export/test_team_markets.py` (new) | 15 tests |
| `docs/contracts/game_lines_export_v1.md`, `docs/contracts/team_game_factors_export_v1.md` (new) | contracts for a stranger: every column, unit, known-at rule, which screens may show what |

## Additive only

No existing table, column or file changes shape or value.

- **Test:** `test_existing_tables_identical_with_and_without_the_new_stage` builds the fixture export twice, with the
  stage on and off. It checks that every existing table's full sorted content is equal, that `parlay_of_day.json` is
  byte-identical, and that every existing manifest block, including `row_counts` for the old tables, is equal.
- **What does change:** the bytes and sha256 of `export.duckdb` (it holds two more tables), and the manifest gains the
  keys `game_lines`, `team_game_factors` and two `row_counts` entries.
- **App compatibility:** `export_store.py` tolerates extra tables and does not refuse unknown manifest keys (checked by
  reading it). Schema version stays 2.

## Replay closure and what the oracle should show

`nba.export` is **outside** the replay oracle's import closure. `tests/export/test_cal_pairing.py::test_frozen_scorers_do_not_import_the_export`
imports the eleven frozen consumers (`nba.daily.__main__`, `nba.daily.replay_season`, the frozen rules' scorers and
`nba.forward.scorecard`) in a fresh interpreter and asserts that no `nba.export*` module loads. It passes on this branch.
The new modules sit inside `nba.export`, and no `nba/daily`, `nba/forward`, `research/` or `configs/` file was touched.
**The oracle should therefore be IDENTICAL (89889f6d)**: it cannot see this change. A different digest would mean
something else moved.

## Known-at

- `game_lines`: a quote enters only if `received_at < tip`, `received_at < commence_time` and
  `received_at <= min(export made_at, tip)`.
- Tests:
  - A planted post-tip quote never appears, and is counted in `excluded_post_tip`.
  - An export made at T-30 cannot see a T-10 quote.
  - Every row satisfies `snapshot_ts < tipoff AND snapshot_ts <= paired_through`.
- `team_game_factors`: game rows need the game to be final and dated before the export day. Season-to-date rows use
  games strictly before `as_of_date`. A test checks there is no row as of the game's own date.

## Tests

The 15 tests in `tests/export/test_team_markets.py` cover:

- the identity check above;
- the contract schema;
- the as-of tests above, plus `is_latest` marking each book's newest snapshot;
- de-vig arithmetic, two-way and three-way;
- book rows de-vigged within book and snapshot;
- the Polymarket placeholder kept, flagged and never de-vigged;
- the consensus: sportsbooks only, most-books point, median then de-vig (spread point and side checked);
- the 2nd-half `few_books_pregame` flag;
- store absent / no table / not requested;
- no execution or credential strings in the new modules;
- four factors against a hand-computed game (eFG 45/85, TOV 13/106.8, ORB 11/41, FTr 20/85, pace 99.5 from 100 and 99
  counted possessions), the mirror opponent columns, and the box-estimate fallback;
- season-to-date strictly as of its date, and rates from summed counts (10/100, not the mean of 1.0 and 0.0);
- the holdout game and unfinished games never becoming rows.

## Build once on the DB copy (scratch, read-only sources)

Command (from the worktree, dev venv):

```
python -m nba.export build --date 2026-12-01 --out <scratch>/export_gl \
  --db ~/Downloads/nba-scratch-1201/src_cal.duckdb \
  --odds-db data/markets/market_asof.duckdb --no-sits --no-scripts --parlay-dir reports/parlay
```

- Exit 0 in 18 s. Nothing was written to `data/export`.
- Row counts: `game_lines` 90,424 (50 of the window's 53 games), `team_game_factors` 1,780.
- `export.duckdb` grows from about 45 MB to 50 MB.
- Manifest: `game_lines.status = ok`, `excluded_post_tip = 0`.

Tonight's slate, 12-01: 8 games, built at about 20:00Z (latest quotes 238 to 775 minutes before tip). "Books" means
books in the latest snapshot.

| market | games | sportsbooks | exchanges | games with consensus | rows |
|---|---:|---:|---:|---:|---:|
| `h2h` (moneyline) | 8 | 33 | 9 | 8 | 1,774 |
| `spreads` | 8 | 27 | 6 | 8 | 1,336 |
| `totals` | 8 | 27 | 6 | 8 | 1,396 |
| `h2h_h1` | 8 | 12 | 3 | 8 | 642 |
| `h2h_3_way_h1` | 8 | 3 | 1 (kalshi) | 8 | 276 |
| `spreads_h1` | 8 | 12 | 1 | 8 | 522 |
| `totals_h1` | 8 | 11 | 1 | 8 | 520 |
| `h2h_h2` | 8 | 2 (draftkings, fanduel) | 0 | 8 | 100 |
| `spreads_h2` | 8 | 2 | 0 | 8 | 100 |
| `totals_h2` | 8 | 2 | 0 | 8 | 100 |

- Exchanges on `h2h`: kalshi, polymarket, polymarket_us, novig, prophetx, betopenly, betfair_ex_eu, matchbook, limitless.
- The moneyline consensus uses 33 books on every game.
- De-vig coverage of latest rows: sportsbook 12,792 of 12,792, exchange 2,594 of 2,600 (the 6 without are Polymarket
  placeholders or unpaired quotes), consensus 1,050 of 1,050.

`team_game_factors`:

- Game rows: 606 rows = 303 games × 2 teams, 2026-10-20 to 11-30, all with play-by-play possessions.
- Season-to-date rows: 1,174 rows, as of 10-21 to 12-01.
- Sanity means over the game rows: eFG 0.537, TOV 0.127, ORB 0.272, FTr 0.277, pace 98.2 (range 83.5 to 111.0), minutes
  241.2. These are normal NBA ranges. Descriptive only; no claim.

## For the app agent (app/ is theirs; nothing under app/ changed here)

- `market_home` is filled in `app/api/.../export_store.py` (today hard-coded to None); it is not an export field.
  - Read the `game_lines` row with `market='h2h' AND book='consensus' AND side='home'`.
  - Set `market_home = p_devig`, `market_name = "Sportsbooks (consensus of <n_books>, de-vigged)"`,
    `market_snapshot_utc = snapshot_ts`.
  - If there is no row or no table, keep today's "no market price in this export".
- Team markets, per game:
  - Current prices: `game_lines` with `is_latest`.
  - The headline number per market: consensus rows (`book='consensus'`).
  - Exchanges: `book_type='exchange'`, listed separately.
  - 2nd half: label "pre-game price, 2 books" when `few_books_pregame`.
  - Show `p_devig` as "the market's chance". **No model chance exists for spread, total or any half.** Only the game
    winner has one (`win_probs`). The raw margin and total in `combo_<day>.json` stay hidden (DECISIONS 2026-11-30 and
    2026-12-01).
- Four factors and pace:
  - Tonight: the two teams' `row_kind='season_to_date'` rows with `as_of_date` = the game date, labelled "season so far,
    n games".
  - A final game: its two `row_kind='game'` rows.
  - The raw counts let the app sum any other window.

## Out of scope, as instructed

Kalshi's own half and quarter series (a configs change, with the 5 GB raw-storage warning; Devin has not decided); any
model chance for spreads or totals; anything under `app/`.

## No-edge note

These tables are for display. The market beats our winner model, and spread, total and half markets have no checked
model at all. Nothing here is a pick, and no stake is suggested.

## After review (adversary SURVIVES / APPROVED, 580646f5 on agent/adversary-game-lines-export)

All five findings applied on this branch, narrowly:

- **M1: one open of the capture store.**
  - `build_export` opens `market_asof.duckdb` once (`_open_odds_once`) and runs both filtered reads on that connection
    (`reader.fetch_quotes` for prop lines, `game_lines.fetch_raw`). It closes the store before any pairing.
  - Prop lines and game lines now succeed or lock together, so the existing swap guard on `lines.status` covers a
    locked store for both.
  - Prop-line behaviour is unchanged: the same `fetch_quotes` / `pair_quotes` and the same statuses. The existing
    absent / no_table / locked test still passes.
  - New tests: the store is opened exactly once, a lock gives `locked` for both, and making `game_lines.fetch_raw`,
    `game_lines.build_rows` or `team_factors.read` raise leaves the export complete, the manifest at
    `error:RuntimeError`, `lines` unchanged and every other table identical.
  - **Follow-up (separate live-path branch, `nba/ops`, not done here):** in `nba/ops/app_export.py` `lines_regression`,
    also refuse a stage whose `manifest.game_lines.status != "ok"` over a same-day export whose `game_lines.status == "ok"`.
    Until then, a `game_lines`-only `error:<Type>` is silent apart from the manifest and a WARNING.
- **m1: four-factors contract.**
  - TOV% gap quantified: team turnovers average 0.8 per team-game, so TOV% runs about 0.6 pp low (up to about 3 pp).
  - The claim that ORB% runs low is removed: rebound counts match the stored public box.
  - Pace from counted possessions runs about 3% below a formula pace.
  - "Knowable on the morning of D" now reads "the current data's view of games before D" (stat corrections revise it).
- **m2: sportsbooks by allow-list.**
  - `game_lines.SPORTSBOOKS` holds the 33 keys and is named in the contract.
  - Any other key is `book_type = 'unknown'`: kept as a row, never pooled, counted in `manifest.game_lines.unknown_books`.
- **m3: placeholder partners.** When a pairing holds a Polymarket placeholder, its other side(s) get
  `unusable = true, unusable_reason = 'partner_placeholder'`. Neither side is de-vigged or pooled.
- **m4: exclusion counters.**
  - `excluded_post_tip` now counts the capture-stamp drops plus those our own scheduled-tip gate drops.
  - A new `excluded_after_made_at` counts pre-tip quotes after the build time.
  - Code and contract agree; a test plants a lying-stamp quote (counted, not exported) and a post-build quote.

The additive test still passes: every pre-existing table is identical with the stage on and off, and
`parlay_of_day.json` is byte-identical. The replay closure is unchanged (nothing outside `nba/export`, `tests/export` and
`docs/` touched), so the oracle is still expected IDENTICAL 89889f6d.

## Drafted rows (not appended; the main session decides)

DECISIONS (draft):

| 2026-12-01 | EXPORT, built not merged: two additive export tables, `game_lines` (team-market quotes, full game, 1st and 2nd half, de-vigged per book and as a sportsbook-only consensus; exchanges listed separately; 2nd half flagged pre-game, 2 books) and `team_game_factors` (four factors and pace per team-game plus season-to-date as of each slate date, season 2026 only), on `agent/market-game-lines-export`. Contracts `docs/contracts/game_lines_export_v1.md`, `team_game_factors_export_v1.md`. Outside the replay closure (oracle expected IDENTICAL). Merge needs adversary review, oracle, Devin's go. | Devin, 12-01: "spread, moneyline, 1st half winner, 2nd half winner"; "4 factors and pace". Follows the 12-01 survey's smallest step. | The export outgrows the app's load budget; the consensus disagrees with Pinnacle often enough to mislead (then show Pinnacle as the headline); testers read the market chance as ours. |
