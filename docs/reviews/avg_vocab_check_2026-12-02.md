# AVG player list check: is the live vocabulary the list T478's model used? (2026-12-02)

Read-only. Counts and code reading only: no forecast value, no outcome, no season-2025 row. Modeler, on Devin's go of
2026-12-02 15:37 (DECISIONS). Database: a copy of `nba.duckdb` made 15:38:35 CST, opened `read_only=True`.
Script: scratch only, `avg_vocab.py` in the session scratchpad (not tracked); every number below comes from its single run at 15:44 CST.

## Answer

1. **Same construction, same pool, same list.** Rebuilt from T478's own stored inputs, `build_vocab(player_id, fit_rows,
   min_rows=20)` gives 653 ids with exactly the live mapping (id -> index identical; 0 ids differ either way). It also
   matches the October rebuild's inputs. The live `vocab.json` is byte-identical in the 2026-10, 2026-11 and 2026-12 bundles
   (sha256 68542e03). The list is not narrower and there is no train/serve skew in the list itself.
2. **Which players can be in it:** players with at least 20 rows with `n_prior >= 3` among the cold-fit rows: seasons 2019-20,
   2020-21, 2021-22 (history) and 2022-23 games dated before 2023-04-01 (`COLD_END`). Fit rows 97,774 in both runs. The
   vocabulary is set once, before the cold fit. Neither T478's monthly warm refits nor the live monthly refits add ids
   (same code: `run_walk_forward` builds it once; the bundle carries it unchanged).
3. **Tonight (game date 2026-12-02, AVG shadow rows written by 15:20 CST):** **136 of 293** players (46%) are outside the
   list (forward_predictions: 140 of 297). Season to date: 4,382 of 9,241 (game, player) pairs with `n_prior >= 3` (47%) and
   277 of 553 players are outside. Of tonight's 136: 73 have no box row in seasons <= 2024 (2025 or 2026 debuts), 32 first
   played in 2024, 21 in 2023, 10 in 2022 (fewer than 20 qualifying rows before April 2023).
4. **T478's test rows had a growing gap too:** the same list leaves out 399 of 26,139 rows (1.5%) in 2022, **3,794 of
   27,846 (13.6%) in 2023** and **7,557 of 27,910 (27.1%) in 2024** (export rows with `n_prior >= 3`; players outside 63 / 149 /
   209). T478's verdict rows were season 2025, and their share outside the list is not counted here because that would read
   season 2025. The trend suggests it falls between the 2024 share (27%) and the live share (47%), but that is a guess,
   not a count. So T478 passed with a large
   part of its 2025 rows on the shared unknown embedding, and the live log has more such rows than T478 had.
   **Correction to the brief:** T486's "4 of 27,619" is not a count of uncovered rows. The T485 review
   (`docs/reviews/T485_post_result_2026-10-13.md`, check 2) reads: 24,023 of 27,619 test rows had an embedding at both N = 4
   and N = 8, **4 rows gained one only at N = 8, and 3,592 (13.0%) had none at either.** It is also a different model
   (SEQ_LEARNING_CURVE), not T478.
5. **Does AVG_SHADOW_LIVE_2 fix the list?** Not by name: the rule never mentions the vocabulary. It fixes it through the
   frozen procedure. Line 129: "The training procedure (T478's: E2, hidden 64, 3 seeds, warm 3 epochs at lr 3e-4 before each
   calendar month, W_ALL from 2019-20, learned gate T442) is frozen as the production procedure; monthly refit on newly played
   rows is training, not tuning (FORWARD_PREREG section 1.9). Any other change gets a new `model_id` family and a new rule."
   Line 135 adds that the rebuild uses "the same code and seeds". T478's code sets the vocabulary at the cold fit, so
   refreshing it would be "any other change": a new rule (the AVG_VOCAB_REFRESH draft), not a fix inside AVG_SHADOW_LIVE_2.

## Sources

* Vocab code: `research/colab/jobs/seq_full_mix_rt/seq_full_mix_rt_train.py` (T478) and
  `research/colab/jobs/avg_shadow_rebuild/avg_shadow_rebuild_train.py` (October rebuild): `build_vocab` identical (lines 79-82),
  fit mask `(n_prior >= 3) & ((season == 2022 & date < 2023-04-01) | season in 2019-2021)`, `COLD_END = "2023-04-01"`.
* Inputs: T478's history export `data/colab/rclone_stage/nba_colab/seq_full_mix_rt/20261012_162217/seq_ensemble_rt_hist.npz`
  (sha 6268ae63, seasons 2019-2021, asserted); the rebuild's history export `data/colab/avg_shadow_rebuild/seq_ensemble_rt_hist.npz`
  (sha 1b30eef0; it differs from T478's because 13 empty positions were filled on 2026-10-13 (DECISIONS 13:00), but has the same rows
  and the same player ids); 2022 rows from the selection export `data/colab/seq_full_mix_rt/seq_ensemble_rt_cur.npz` (sha 152189e4,
  seasons 2022-2024, asserted; T479 found the 2022-24 rows bit-identical with and without 2025). The held-out export
  (`..._cur25.npz`, holds 2025) was not opened. T478 run info (`info_E2.json`): n_fit 97,774; rebuild info: n_fit 97,774,
  `install_fit.n_vocab` 653.
* Live: `data/avg_shadow/bundles/{2026-10,2026-11,2026-12}/vocab.json`, December manifest `vocab.json` sha 68542e03;
  `forward_avg_shadow` and `forward_predictions` player ids for game date 2026-12-02 (ids only).

## What this changes

* The open question in the AVG_VOCAB_REFRESH draft ("Not verified: whether the offline T478 chain used the same vocabulary")
  is answered: it did. Nothing is broken in AVG_SHADOW_LIVE_2's serving. The difference is the population: the live log has
  more players outside the list (47%) than T478's earlier test seasons did (14-27%). This is a reason to expect the live AVG
  gain to be smaller than T478's, and the AVG_SHADOW_LIVE_2 slice "cold start (n_prior < 10)" does not capture it (most
  players outside the list are not cold starts).
* Not done: the 2025 share outside the list (holdout wall), and whether the unknown embedding hurts (that is a model
  question for a frozen rule, not a count).
