# Kohavi, Deng, Frasca, Longbotham, Walker, Xu, "Trustworthy Online Controlled Experiments: Five Puzzling Outcomes Explained" KDD 2012 (reading log, 2026-11-30)

Source: KDD 2012 (Microsoft / Bing experimentation team), 9 pages, read in full (text). PDF supplied by Devin, kept in
git-ignored `data/library/experiments/`. Stands in for the book chapters on Devin's study list. Verdict: **PURSUE**: it
confirms rules we already keep, adds one UX rule (U11) and one practice idea (an A/A check on the forward scorecard).

## The five puzzles, in our words, and where each lands here

1. **The wrong success metric rewards breaking the product.** A Bing ranking bug made results worse, and queries per user
   rose about 10% and revenue per user over 30%: frustrated people searched more. Pick the metric that a clearly bad
   change cannot win on (they moved to sessions per user).
   *Here:* we already score forecasts by Brier/CRPS, not hit rate, and rank bets by EV after fees, not wins. New for the
   app: engagement (time in app, plays of "Play 20 nights", taps) must never be a success metric, because a slot-machine
   feel would *raise* it. Success is understanding (a friend answers correctly, unaided). Rule U11.
2. **Instrumentation that differs between arms creates fake effects.** A change that altered how clicks were logged
   looked like a win because more clicks were *recorded*, not made.
   *Here:* the same lesson as our missingness leak and the 11-29 night (pretip runs skipped, so forecasts lacked paired
   lines). Comparing two models on the forward log is only fair on rows both had the same chance to produce.
3. **Early "trends" are mostly noise.** Effects that seem to shrink over the first days are usually a wide early
   confidence interval regressing to the truth (shown with an A/A test); the authors were fooled repeatedly.
   *Here:* do not read the first weeks of the 2026-27 forward log as a trend; that is why the forward rules are frozen
   with sample gates.
4. **Running longer does not always add power.** For metrics whose spread grows with time (sessions per user), the
   confidence interval of the % effect barely shrinks.
   *Here:* bankroll profit has a huge, growing spread; CLV and Brier per forecast do not. Judge skill on CLV/Brier,
   report profit as a record, not as evidence (fits "keep your money" and BEST_PRICE_FORWARD).
5. **Carryover:** users exposed to a bad experiment stay changed for weeks to months; re-randomize and run A/A checks
   before an experiment.
   *Here:* no user experiments yet. When the app has testers, a person who saw one version is not a fresh tester for
   the next.

## Also: A/A tests

Their most useful tool: run the whole pipeline with two identical arms; any "significant" difference exposes a bug or a
bad split. Our replay oracle (sha256 identical) is an A/A on the pipeline. **Idea, not adopted:** an A/A on the forward
scorecard (score a model against an exact copy through the same scorer; anything but a null means the scorer or the
clustering is broken). Proposed to Devin; it would be a steward task.

## Credibility

KDD 2012 industry paper from the team running Bing's experiments at scale (millions of users), with A/A evidence for the
statistical claims. Web A/B testing, not forecasting, but the statistical points transfer directly.
