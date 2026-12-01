# Adversary review: `game_lines` and `team_game_factors` export tables (2026-12-01)

Target: branch `agent/market-game-lines-export` at 1a3da360 (cut from main 25927ce5). Diff: `git diff 25927ce5...1a3da360`,
8 files, +1517/-2. Builder's note: `docs/reviews/game_lines_export_2026-12-01.md`. Reviewed in worktree
`~/Downloads/nba-wt-adv-game-lines` (branch `agent/adversary-game-lines-export`, tracked `data/` moved aside, `data -> main/data`
checked with `ls -la`). Attack scripts are in the session scratchpad (`attacks/*.py`), not under `nba/`.

**Adversary verdict: SURVIVES.** Every claim in the build note held under attack. Planted post-tip, post-build and in-game quotes
never reached the table. The de-vig and consensus recompute matched exactly on tonight's 8 games. The four factors matched a hand
recompute and ESPN's stored box scores. Every pre-existing table has identical contents with the stage on, with it off, and on main's code, and the JSON files are byte-identical.
No season-2025 read. One major finding: a failed or locked game_lines step is reported only in the manifest; nothing alerts, and
the swap guard does not protect the table. It is not a leak and not a wrong number. Four minors.

Verdict: APPROVED

Approved means: may go to the replay oracle (expected IDENTICAL 89889f6d) and then to Devin's go. M1 is recommended before the
merge, but it does not block it.

Model class: none. This is a display surface: market prices, the market's own de-vigged chance, and descriptive box arithmetic.
No fitted number. See the playbook check below.

## Checks

The usual six checks (shuffled labels, knockout, integer support) do not apply: there is no model and no claimed gain. The
applicable attacks are known-at (planted future), arithmetic re-derivation, additivity, failure isolation, closure and holdout
hygiene.

| # | Check | Command (scratchpad `attacks/`) | n | Result | Pass |
|---|---|---|---|---|---|
| 1a | Planted future, real rows: post-tip (+1 min), exactly at tip, store tip/commence stamps lying (+3 h) with a quote 30 min after the real tip, an in-game 2nd-half quote with lying stamps, a quote after the build | `python plant.py <scratch>`: 5 plants × 2 sides into tonight's 6,661 real quotes | 10 planted rows | 0 planted prices reach `game_lines`. 0 rows violate `snapshot_ts < tipoff AND snapshot_ts <= paired_through`. A build at T-60 holds 0 rows newer than T-60. A build after tip still cuts at tip. The lying-stamp plants are caught only by the export's own tip gate (defence in depth works). | PASS |
| 1b | Real store: any quote at or after tip? | `team_lines_2026.parquet` profile | 1,019,178 quotes, 285 games | 0 rows with `received_at >= tipoff` or `>= commence_time`. The capture already refuses them. | PASS |
| 1c | Tip is the real tip, not a proxy | forward_predictions vs store `tipoff` vs vendor `commence_time` | 8 games tonight, all 2026 | Scheduled NBA tips (00:00, 00:30, 01:00, 01:30, 02:00, 03:00, 04:00Z). Vendor start is +10 min, so the gate is the earlier, scheduled tip. No game in 2026 has more than one `tipoff` in forward_predictions. One game (0022600266) had a vendor start 20 min earlier than our tip; all its quotes are before both. | PASS |
| 1d | Rescheduled or postponed games | code read, `build.py:592`, `reader.py:262` | 0 rescheduled in 2026 | `games.tipoff` is `max(tipoff)` over predictions (later wins). A game moved *earlier* would keep the old, later tip, but the row-level SQL gate (`received_at < tipoff AND < commence_time`, the capture's own stamps) still applies. A game with no prediction is not in `tips` and is dropped. Not exercised on real data. | PASS (by reading) |
| 2a | Book de-vig, 2-way and 3-way, recomputed in SQL independent of the module | `recompute.py` | 2,522 latest book rows, 8 games, 10 markets | Matched 2,522/2,522. max \|Δ p_devig\| = 0.0. NULL pattern identical (2 NULLs: placeholder/unpaired). Hand check, DraftKings 1H 3-way −140/+130/+1600: raw 0.5833/0.4348/0.0588, sum 1.0769, home 0.5417 ✓ | PASS |
| 2b | Consensus (sportsbooks, latest snapshot per book, most-books point, median raw, then de-vig) | `recompute.py` | 168 consensus rows (8 games × 21 sides) | 168/168 matched. max \|Δ p_devig\| = 1.1e-16, \|Δ raw\| = 0, n_books and point mismatches 0. Exchanges pooled: none. h2h home consensus vs Pinnacle de-vig: −0.0069 to +0.0059 over the 8 games (33 books each). | PASS |
| 2c | Exchange list | store book census | 42 books | Every exchange or prediction-market key in the store is listed. `limitless` is a prediction-market exchange, so it is rightly excluded. Unknown keys default to `sportsbook`, which fails open (m2). | PASS, minor |
| 2d | Polymarket placeholders | export rows | 71 flagged (all −9900 on spreads/totals, 1H) | Flagged and never de-vigged. Their partner rows (e.g. −317, −488) stay `unusable=false` with NULL `p_devig` (m3). | PASS, minor |
| 3 | 2nd half: pre-game only, flagged | export rows | 3,798 h2 rows | All `few_books_pregame = true`. Minimum `minutes_before_tip` is 0.1, so nothing is in-game. The planted in-game h2 quote is refused (1a). `h2h_3_way_h2` is captured but not exported (an omission, not a fault). | PASS |
| 4a | Four factors and pace by hand from `player_game_stats` + `possessions` (season 2026 only) | inline SQL | 4 games, 8 team rows | max \|Δ\| = 0.0 on eFG, TOV%, ORB%, FTr and pace. | PASS |
| 4b | Counts vs a public box score stored locally (ESPN summaries, last snapshot of each completed game, no network) | `espn_vs_export.py` | 570 of 606 team-games | 547/570 team-games equal on all 8 counts. The 23 that differ are off by 1-2 on one or two counts (fga 12, dreb 9, oreb 6, tov 5, fta 3, ftm 2), consistent with stat corrections between ESPN's last captured snapshot and our ingest. max |Δ eFG| vs ESPN = 1.1 pp over the 570. | PASS |
| 4c | Effect of excluding team turnovers | `espn_vs_export.py` | 570 team-games | Team turnovers average 0.80 per team-game (max 4; 57% of team-games have at least one). Exported TOV% is low by **0.62 pp on average** (sd 0.66, max 3.2 pp), about 5% relative. ORB% is unaffected: ESPN's OREB/DREB are player sums, and the counts match. pbp possessions run 2.82 below the box formula with total turnovers (sd 1.94), so pace runs about 3% below a formula pace. | PASS, contract wording (m1) |
| 4d | Season-to-date is as-of | inline SQL | 1,174 rows; 3 independent recomputes | 0 rows count a game on or after `as_of_date`. 3/3 recomputes match n_games, eFG and TOV% exactly. | PASS |
| 5a | Additive: stage on vs off vs **main's code** (25927ce5), same source copy, same fixed `made_at`, scripts on | `build_arm.py`, `build_main.py`, `compare.py` | 13 pre-existing tables, 3 files | All 13 pre-existing tables have equal multiset hashes across the 3 arms. `parlay_of_day.json`, `combo_2026-12-01.json` and `game_scripts_2026-12-01.json` have identical sha256. The manifest differs only in `files` (export.duckdb bytes and sha), `row_counts` (+2 keys), the 2 new blocks, and `game_scripts.seconds` (timing). | PASS |
| 5b | Failure isolation: make `team_factors.read`, `game_lines.fetch_raw` and `game_lines.build_rows` raise (RuntimeError, MemoryError) | `inject_fail.py` | 4 runs | All 4 exports completed, exit 0. The table is empty, the manifest says `error:<Type>`, and stderr carries a WARNING. Nothing alerts, and the app-export swap guard does not look at it (M1). | PASS on "never fails the export"; FAIL on "loud" |
| 6 | Replay closure | fresh interpreter imports `nba.daily.__main__`, `nba.daily.replay_season`, `nba.daily.canonical_dump`, `nba.forward.scorecard` | 4 modules | `nba.export*` modules loaded: none. `git diff --name-only 25927ce5 1a3da360 -- nba/daily nba/forward research configs nba/ops ops app nba/truth` is empty. | PASS |
| 7 | Size, time, memory | scratch builds; `stage_cost.py` | 53-game window | `export.duckdb` 44,314,624 → 48,246,784 bytes (+3.9 MB, +8.9%; built without 2025 box history, so the builder's 45 → 50 MB is consistent). 90,424 `game_lines` rows, of which 73,982 (82%) are earlier snapshots (`is_latest = false`). Stage cost: `fetch_raw` 0.83 s on the real 6.2 GB store (2.1 s on the scratch copy); `build_rows` 3.5 s; factors 0.25 s. Python peak 183 MB (game_lines) and 165 MB (factors). Whole-build peak RSS was 0.73–1.56 GB across arms and runs: noise, dominated by existing stages. Well within an 8 GB Mac and the 600 s job deadline. | PASS |
| 8 | No season-2025 read | SQL spy on every query of the new code | 5 queries in `team_factors.read`, 2 in `fetch_raw` | Every data query filters `season = 2026` (factors) or `game_id IN (window ids)` (lines). No grouped count over seasons (the survey's slip is not repeated). `fetch_raw` with a 2025 id raises `ExportRefused` after 1 schema-only query, before any quote is read. Exported ids: all `00226…`. My builds patched `reader.history_seasons` to `(2026,)` in every arm, so I loaded no 2025 rows. | PASS |
| 9 | ruff / format / mypy / pytest | see Verification | | ruff and format fail only on pre-existing `app/fixtures/*` and `docs/reviews/*` files outside the diff. The changed paths are clean (exit 0). mypy exit 0. Targeted pytest: see below. | PASS (changed paths) |

## Findings (severity-ranked)

**M1 (major, recommended before merge, not a blocker). A failed game_lines step is silent to ops, and the swap guard does not
protect it.**

- `nba/export/build.py:596-603` opens the capture store a second time for `game_lines`. `_read_lines` opened and closed it already
  (`build.py:375-381`). The capture can take the write lock between the two opens. If the lock lasts longer than the 20 s retry,
  prop lines come out `ok` and `game_lines` comes out `locked`, with 0 rows.
- `nba/ops/app_export.py:266-286` (`lines_regression`) only checks `manifest.lines.status`. So an export with an empty `game_lines`
  replaces a same-day export that had a full one.
- The same happens on any `error:<Type>` (5b). The only traces are a WARNING in the job log and the manifest status. The watchdog
  reads neither.
- The app then shows "no market price" until the next slot rebuilds. That is not a wrong number, but it is a silent drop.
- Precedent: the sits and scripts stages degrade the same way.
- **Fix in this branch (in scope, nba/export only):** in `build_export`, open the odds store once, pass the same connection as
  `odds_con` to both `_read_lines` and `_game_lines_stage`, and close it in a `finally`. Prop lines and game lines then succeed or
  lock together, and the existing swap guard covers both.
- **Follow-up (separate branch, live path `nba/ops`):** in `lines_regression`, also refuse a stage whose
  `manifest.game_lines.status != "ok"` over a same-day export whose `game_lines.status == "ok"`.
- **Missing test:** monkeypatch `game_lines.build_rows` and `team_factors.read` to raise; assert the export completes, the old
  tables are unchanged, and the status is `error:RuntimeError`.

**m1 (minor). The team-factors contract does not quantify the turnover gap and makes one unverified claim.**

- `docs/contracts/team_game_factors_export_v1.md:58-59` says "TOV% and ORB% run slightly low against NBA.com."
- Measured on 570 team-games: TOV% runs low by 0.62 pp on average (max 3.2 pp). ORB% is unaffected in the stored public box,
  because ESPN's rebound totals are player sums too. The NBA.com comparison was not checked (no network).
- **Fix:** replace those lines with: "Team turnovers (0.8 per team-game in 2026) are not in `tov`; TOV% runs about 0.6 pp low
  (up to 3 pp) against a box score's total turnovers. Rebound counts match a public box score (player sums on both sides)."
- **Also add:** pace uses play-by-play possession counts, which run about 2.8 per team-game below the box formula FGA + 0.44·FTA − OREB
  + TOV. Pace is therefore about 3% below formula-based paces such as Basketball-Reference's.
- **Also:** line 32, "what was knowable on the morning of D", should read "the current data's view of games before D". A later stat
  correction rewrites past season-to-date rows. That is a revision, not a leak.

**m2 (minor). Exchange classification fails open.**

- `nba/export/game_lines.py:126-127` (`book_type`) classifies any key not in `EXCHANGES` as a sportsbook.
- If the vendor adds a new exchange key (for example `betfair_ex_uk`, `smarkets`, `sporttrade`), it would be pooled into the
  consensus silently.
- **Fix:** add a `SPORTSBOOKS` allow-list of today's 33 keys: betanysports, betclic_fr, betmgm, betonlineag, betrivers,
  betsson, betus, bovada, circasports, codere_it, coolbet, draftkings, everygame, fanatics, fanduel, gtbets, leovegas_se,
  lowvig, marathonbet, mybookieag, nordicbet, onexbet, pinnacle, pmu_fr, sport888, tipico_de, unibet_fr, unibet_nl,
  unibet_se, williamhill, williamhill_us, winamax_de, winamax_fr. Classify an unknown key as `unknown`
  and exclude it from the pool, and add a manifest count `unknown_books`.

**m3 (minor). Partners of placeholder quotes read as live prices.**

- In a snapshot where one Polymarket side is a −9900 placeholder, the other side (e.g. −317 on a near-even 1H spread) keeps
  `unusable = false` with a 0.76 raw chance.
- **Fix:** in `game_lines._fill_devig` (`game_lines.py:244-258`, the skip at line 254), when a group holds an unusable quote, mark its partners
  `unusable = true, unusable_reason = 'partner_placeholder'`. The contract's unusable section should say so.
- The −1000 floor would also flag a genuine Polymarket heavy-favourite moneyline. None was seen in the window.

**m4 (minor). `excluded_post_tip` undercounts.**

- `game_lines.py:169-172` (the `post` query) counts only quotes excluded by the capture's own stamps.
- Quotes dropped by the export's tip gate (1a: the plants with lying store stamps) or by the `made_at` cutoff are not counted.
- Contract line 46-47 says every post-tip quote is counted.
- **Fix:** have `build_rows` return a count of rows dropped by its own gate, and report `excluded_post_tip` = SQL count + gate count,
  plus `excluded_after_made_at`. Alternatively, reword the contract to "excluded by the capture's stamps".

Not findings, noted:

- Scope: the diff is exactly the 8 files the build note lists. Nothing under `app/`, `nba/ops`, `nba/daily`, `nba/forward`,
  `nba/truth`, `research/` or `configs/` changed. No scope creep.

- 82% of `game_lines` rows are earlier snapshots (line history). The window does not need narrowing for size: +3.9 MB, about 4 s.
  If the app never draws line history, keeping only `is_latest` rows for the nightly would cut the table to 16,442 rows.
  That is the app owner's call.
- Consensus inputs: a book's latest snapshot can be up to 11.9 h older than the newest book in the same market. The p95 is 0 h.
  This is display only and the timestamp is honest.
- Clone books are each counted in the median: the Kambi group (unibet_nl/se/fr, leovegas_se, betrivers and others) and winamax_de/fr.
  It is still within 0.7 pp of Pinnacle tonight.

## The single most likely failure mode if this is wrong

The app shows an empty team-markets panel after a mid-day slot where the capture held the store lock (M1). It is not a leaked or
wrong price. The known-at path has three independent gates (capture stamps, our scheduled tip, `made_at`), and planted quotes
could not pass them.

## Corrected family and power note

There is no inferential claim, so there is no BH family and no MDE. The builder's descriptive means (eFG 0.537, TOV 0.127, ORB 0.272,
FTr 0.277, pace 98.2 over 606 team-games) are descriptive only. TOV 0.127 is about 0.006 low, as m1 says.

## Playbook check

- **Model class:** none (display surface: market prices, de-vigged market chance, box arithmetic).
- **Information or capacity:** neither. Nothing is fitted. These are pre-tip market prices and past box counts.
- **Enough data for this class:** not applicable.
- **Test validity:**
  - Known-at uses the real scheduled tip, plus the capture's own stamps, plus `made_at`.
  - Planted quotes were refused on a copy of real rows.
  - Season-to-date rows use games strictly before `as_of_date`.
  - The arithmetic was re-derived independently and matched exactly.
- **Lineage and inherited guards:**
  - The consensus is the props consensus (`nba.forward.scorecard.load_closing_lines`): most-books point, median raw, then de-vig.
    It adds two restrictions: sportsbooks only, and the latest snapshot only.
  - The Polymarket −1000 floor is inherited from `nba.export.reader`.
  - The holdout guard (`guard.ExportRefused`) and the replay-closure test are carried forward.
- **Scored against:** nothing. No model chance exists for spread, total or the halves. Only the game winner has one (`win_probs`).
  The contract's screen table forbids showing any other. The h2h consensus was compared with Pinnacle only as a sanity check
  (within 0.7 pp).

## What I could not verify

- The full pytest suite. It runs serially (no xdist in the venv) and was at 7% after 13 minutes, so it would take about 3 h. I
  stopped it at 14:35 CST to stay clear of the 17:00 cutoff. The targeted set ran instead (see Verification).
- NBA.com and Basketball-Reference four-factor and pace numbers (no network). Only ESPN's stored boxes were used.
- A real rescheduled or postponed game (none in 2026). The analysis is by reading.
- The app's handling of an empty or `error` `game_lines` table (`app/` is not in scope).
- The replay oracle itself. It needs a logged holdout row and a source copy; that is the main session's step.

## Verification (unpiped, exit codes)

- `ruff check .` exit 1. One I001 in `app/fixtures/build_export_best_real.py`, outside the diff and pre-existing.
  `ruff check nba/export tests/export` exit 0.
- `ruff format --check .` exit 1. 7 files outside the diff (`app/fixtures/*` and 4 `docs/reviews/*.md`), pre-existing.
  `ruff format --check nba/export tests/export` exit 0.
- `mypy` exit 0 (801 source files).
- pytest, targeted: tests/export, tests/test_layering.py, tests/markets, tests/ops/test_app_export.py,
  tests/ops/test_daily_script_flags.py, tests/explain/test_local_names.py and tests/parlay/{test_combo, test_combo_night,
  test_rung_cal, test_top_source}.py, plus tests/odds: **893 passed, 2 skipped, 0 failed** in 379 s. Exit 1 comes only from
  the project-wide coverage floor (`Required test coverage of 70% not reached. Total coverage: 12.22%`), which a subset run cannot meet.
- Full pytest: not completed. Stopped at 7% (about 13 min in, no failures up to then) because a serial full run takes about 3 h.
  Not run: everything outside the targeted set, e.g. tests/daily, tests/forward, tests/research and app tests.

## Recommended changes (not applied by me)

1. M1, in this branch: one shared odds connection in `build_export`, plus a failure-isolation test.
2. M1, follow-up branch (`nba/ops`, live path): extend `lines_regression` to `game_lines.status`.
3. m1: contract wording on turnovers, pace and "knowable".
4. m2: sportsbook allow-list; unknown books excluded and counted.
5. m3: mark partners of placeholder quotes unusable.
6. m4: count every exclusion, or reword the contract.

Re-review scope for a revision: the shared-connection change touches `_read_lines`'s connection lifetime. Check that prop lines
still pair identically (rerun `compare.py`), that the lock path still returns `locked` for both, and that the store is held no
longer than before.

## Drafted rows (not appended)

DECISIONS (draft):

| 2026-12-01 | EXPORT team markets: adversary SURVIVES (Verdict: APPROVED) for `agent/market-game-lines-export` 1a3da360. Known-at held against planted post-tip, post-build and in-game quotes. De-vig and consensus re-derived exactly (2,522 book rows, 168 consensus rows, 8 games). Four factors match a hand recompute and 547/570 ESPN team boxes. Pre-existing export identical to main. No 2025 read. One major (M1: a failed or locked game_lines step is silent and not swap-guarded; fix: one shared odds connection) and four minors. Next: replay oracle (expect IDENTICAL 89889f6d), then Devin's go. | docs/reviews/game_lines_export_adversary_2026-12-01.md | Reversed if the oracle digest changes, or if the app shows an empty or stale team-markets panel after a mid-day slot. |

No TEST_LEDGER row: there is no test and no claim. No holdout-log row: nothing touched 2025.
