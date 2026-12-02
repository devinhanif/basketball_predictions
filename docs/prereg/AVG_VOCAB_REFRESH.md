# AVG_VOCAB_REFRESH: does giving the AVG sequence model an embedding for the players it has never seen help their forecasts on the live log? (pre-registration)

Status: **DRAFT, not frozen, nothing built, fitted or scored.** Drafted by the modeler 2026-12-02 on branch
`agent/modeler-minutes-align`. The main session reads it with Devin and commits it (`prereg(AVG_VOCAB_REFRESH): <sha256>`) before
any build; the modeler cannot commit. This is a NEW shadow beside AVG_SHADOW_LIVE_2; it changes nothing in that rule, its tables,
its bundles, its monthly refit or its look.

Season labels: 2025 = 2025-26 (SPENT for the AVG lineage, HOLDOUT_ACCESS_LOG rows 61 and 72), 2026 = 2026-27, the live forward log.
**The verdict venue is the live 2026-27 log only. No season-2025 forecast or outcome is scored or read by this rule.**

Advice or momentum: **follows advice** (the modeler's ranking in `docs/reviews/odds_identity_season_midgame_2026-12-02.md` part 2,
answering Devin's "how do we do player identity properly"). It is a design answer, not a request for a GPU job today.

Model class: sequence model (torch transformer over a player's game history with a 16-dim player embedding, team and opponent
embeddings), mixed 50/50 with the FULL GBM (the AVG of T478). The only change is the player vocabulary.

## Why this exists (the fact that motivates it, measured label-free on 2026-12-02)
- The AVG bundle's `vocab.json` has **653 player ids** and is byte-identical in the 2026-10, 2026-11 bundles and the 2026-12 incoming
  folder (sha256 prefix `68542e03`). **No player in it has `players_static.first_season >= 2023`** (by first season: 2018 49,
  2019 61, 2020 58, 2021 70, 2022 38, unknown 155). Every 2023, 2024, 2025 and 2026 draft class player is served with the shared
  unknown embedding (index 0).
- Live 2026-27 production pts rows (latest `made_at <= tip - 60 min`, regular season, through 2026-12-02 15:22 CST, `nba.duckdb`
  read-only; forecasts only, no outcome read): **10,212 rows, 322 games, 42 dates; 5,338 rows (52%) belong to 313 players outside
  the vocabulary.** Among rows with a forecast mean of at least 15 points, 395 of 1,660 (24%, 31 players) are outside it; the
  largest is a 2023 first-season player forecast at 25.9 points a game.
- Not verified: whether the offline T478 chain used the same vocabulary (the T486 attack says embedding coverage of the 2023-24 test
  rows was "unchanged (4 of 27,619 rows)", which may mean only 4 rows were uncovered offline). If the offline model covered these
  players and the live one does not, this is a train/serve skew in AVG_SHADOW_LIVE_2, a steward finding, and it is reported to
  Devin separately; it does not change this rule.

## Ledger lineage (searched before drafting)
T443 ENSEMBLE E3 (era-embedding probe disqualified it), T478 SEQ_FULL_MIX_RT PASS on 2025 (AVG minus FULL pts -0.0133
[-0.0158, -0.0109], n 28,173 / 1,321 games), T479 SURVIVES, T483 era probe flagged W_ALL (2019z vs 2022 AUC 0.984), T485/T487
SEQ_LEARNING_CURVE (more seasons help: A_m = DATA), T481 ERROR_FEEDBACK (closed; per-player residual columns), F9/F9b (T184-T201,
young-pick descriptors, null). No test of the vocabulary itself exists.

## Rule
1. **Arms** (per game, player, stat; all on the integer grid from the stored 19 integer quantiles, `ceil(q - 0.5)`, floored at 0,
   running max; score = `nba.daily.lt_live.integer_crps`, the same function for every arm):
   - **AVG** = the AVG_SHADOW_LIVE_2 row as served (`forward_avg_shadow.avg_q19`), read-only.
   - **AVG_R** = 0.5 pmf(SEQc_R) + 0.5 pmf(FULL), where SEQc_R is the same architecture, data, chain, seeds, gate and monthly
     schedule as SEQc, except the vocabulary: at each fit, every player with at least **5 played games** (minutes > 0) with
     `game_date <= fit_through` gets an embedding row; everyone else maps to 0. The vocabulary is rebuilt at every monthly refit by
     this rule and never edited by hand. Written to its own table `forward_avgr_shadow`; same cutoff (latest row with
     `made_at <= tipoff - 60 min`).
2. **Population:** season 2026, `002` games, **played** (minutes > 0), `n_prior >= 3` at the cutoff, a FULL row and an AVG row at
   the cutoff, neither flagged `stale_model`, first AVG_R row date onward.
   - **Cold slice (primary):** the player is NOT in AVG's frozen 653-id vocabulary at the cutoff.
   - **Warm slice (guard):** the player is in it.
3. **Primary (one test, m = 1):** pts, cold slice, AVG_R minus AVG, paired per row, integer CRPS. **PASS iff** (a) the point is
   <= **-0.005**; (b) the one-sided 95% game-clustered upper bound is < 0; (c) the warm-slice guard holds; (d) the era and planted-
   future guards hold. **FAIL iff** the one-sided 95% lower bound is > -0.005 (cannot reach the floor) or the point is > +0.005.
   Otherwise **INCONCLUSIVE**.
4. **Secondary (descriptive, BH over 3, cannot rescue the primary):** reb, ast, fg3m, cold slice, same contrast.
5. **Guards.** Warm slice pts AVG_R minus AVG <= +0.003 (point; refreshing re-learns every embedding, and that must not cost the
   players AVG already knows). Calibration on the cold slice: |bias| <= 0.5 points and 80% coverage in [0.75, 0.85] on AVG_R's
   pmf. Planted future: a vocabulary id whose first played game is after `fit_through` voids the month (asserted in code). Era
   probe (as T483, descriptive, no decision weight): AUC of a classifier separating 2022 from 2026 embeddings, reported.
6. **n and the look.** One final look on the first Sunday night with **>= 3,000 eligible cold-slice pts rows**; kill-only interim
   at 1,500 (stop if the cold-slice point is > +0.010 or the warm guard fails). If 3,000 rows are not reached by the end of the
   regular season, the word is INCONCLUSIVE (no extension).
7. **Interval:** game-clustered percentile bootstrap, 2,000 draws, seed 0; date-clustered interval printed beside it.
8. **2025:** none read or scored. Training uses whatever seasons the AVG chain already trains on (rows 61/72 cover that use);
   this rule adds no new season-2025 use. If the archivist reads the vocabulary rebuild as a new use, a log row is written first.

## Why these choices (what each protects against)
- **Cold slice as the primary:** the refresh can only change those players' inputs; scoring all rows would dilute a real effect
  with half the population that cannot move, and hide harm.
- **Warm guard:** a refit that helps rookies by degrading veterans is not an improvement.
- **AVG, not FULL or production, as the comparator:** the question is the vocabulary, so everything else is held equal.
- **5 played games:** an embedding learned from fewer games is memorisation (the cold-start hazard); fixed now, not tuned.
- **Live log only:** the AVG lineage spent 2025, and 2023-24 were used to build AVG; the live log is the only clean venue.
- **Floor -0.005 and one test:** the house floor; no family to correct for the primary.

## Minimum-data gate (non-negotiable 8), checked on the data the rule will run on
- Cold-slice supply, measured 2026-12-02 on `nba.duckdb` (forecast rows only): 5,338 cold pts rows over 42 dates, about 127 a date.
  Played share is not read (no 2026 outcome); with the season-wide planning share 0.60 (about a third of prop rows settle as DNP,
  PROJECT_STATUS), about 76 eligible cold rows a date.
- Power: per-row game-clustered sd taken from T478 (half-width 0.0025 at n 28,173 implies sd_eff about 0.214, conservative for a
  contrast that changes only the embedding). At n 3,000 the se is about 0.0039; at a true effect of -0.010 P(PASS) is about 0.80
  (P(point <= -0.005) 0.90, P(upper bound < 0) 0.89); at -0.005, about 0.45.
- Reach: 3,000 / 76 = about 40 dates. If AVG_R starts logging by 2027-01-15, the look lands about 2027-03-01, inside the regular
  season (ends about 2027-04-11). **Gate: PASSES** on supply, conditional on the build landing by about 2027-02-20 (later than
  that, the expected n at season end falls below 3,000 and the rule should not be frozen).
- Not checked: the played share live (outcomes not read) and the per-row sd of this contrast (no AVG_R row exists).

## Kill and stop criteria
Interim kill above. The shadow stops at the final look or at season end. A FAIL closes the vocabulary question for the AVG
lineage for 2026-27; no variant (another K, another warm-start) is tried after any result.

## Playbook check (docs/MODEL_PLAYBOOK.md)
1. **Information or capacity.** Capacity, mostly: no new pre-tip fact enters. What it adds is the model's memory of how a specific
   young player's role and rates have moved, which the shared unknown token averages away. The player-bias note (today) found the
   stable player effect is about 2% of points error variance, so the ceiling is small for veterans; for players the model has never
   named, the unknown token is the whole of their identity, so the cold slice is where any gain lives.
2. **Enough data for this class.** Sequence models here are data-hungry (T485/T487: more seasons help). An embedding row for a
   player with 5 to 30 games is thin; that is the main reason the prior is low.
3. **Test validity.** Same rows, same grid, same scoring function, same cutoff, paired; a single primary; the population is defined
   from the frozen vocabulary, which is fixed before the first row. Valid as an intention-to-treat contrast.
4. **Lineage and inherited guards.** T443/T483 era probe (reported), T478/T479 tip-clock and as-of guards (inherited from the AVG
   code path), integer support (T114-T118).
5. **Scored against.** The served AVG, on the integer grid. Not the market.
Class checks (sequence model): as-of sequences (inherited), no future in the vocabulary (planted-future assert), seeds fixed (3, as
AVG), GPU budget stated.

## Cost
Colab T4 only (trees stay on the Mac): one chain rebuild with the refreshed vocabulary (AVG_SHADOW_LIVE_2 measured 599 s for E2;
budget **45 T4-minutes**) plus **20 T4-minutes** a month; the committed rule, the `configs/cost.yaml` budget and the exact notebook
link are required before any run. Local: one more inference per pretip run (AVG measured +10-22 s per warm run for the P(play)
shadow; AVG's own cost not re-measured).

## Prior (for docs/PREDICTIONS_LEDGER.md, before any result)
Expected cold-slice pts AVG_R minus AVG **-0.003** (80% interval -0.010 to +0.003). **P(PASS) 0.20; P(FAIL) 0.25;
P(INCONCLUSIVE, including a late build) 0.55** (at n 3,000 and se 0.0039, FAIL needs the point above about +0.0014, so most
null-ish outcomes read INCONCLUSIVE). P(warm guard fails) 0.10.

## Unstated details chosen now
Vocabulary order: ascending player_id, 1-based; ties none. "Played game" = `player_game_stats.minutes > 0`. Cold membership uses
the frozen AVG vocabulary file of the bundle that served the AVG row. Rows where AVG_R is missing count as AVG_R = AVG (intention to
treat) and the missing share is reported; above 10% the word is INCONCLUSIVE.

## What Devin decides
1. Whether to spend the GPU budget at all (safe default: no build until the AVG_SHADOW_LIVE_2 look on about 2027-01-10; if that look
   is INCONCLUSIVE because of the 46% stale rows already logged, this rule's value falls too).
2. Whether the steward first checks the offline-vs-live vocabulary question above (safe default: yes, read-only, before anything).
