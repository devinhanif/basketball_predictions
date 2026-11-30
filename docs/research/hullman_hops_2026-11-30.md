# Hullman, Resnick, Adar, "Hypothetical Outcome Plots Outperform Error Bars and Violin Plots" PLOS ONE 2015 (reading log, 2026-11-30)

Source: Jessica Hullman, Paul Resnick, Eytan Adar, *Hypothetical Outcome Plots Outperform Error Bars and Violin Plots for
Inferences about Reliability of Variable Ordering*, PLOS ONE 10(11): e0142444, 2015, doi:10.1371/journal.pone.0142444
(open access, CC-BY). PDF supplied by Devin (kept in git-ignored `data/library/uncertainty-viz/`).
Kind: controlled user study. Verdict: **PURSUE (UI rule U10; one feature candidate for Devin: the slip-check HOP)**.

## The claims, in our words

1. **A HOP** shows a distribution as an animation of single possible outcomes, one per frame (400 ms each, with pause,
   step and a frame counter). Viewers count or average across frames; no statistics knowledge needed.
2. **Joint questions are where static charts fail badly.** Asked "how often is B bigger than A?", people reading error
   bars or violin plots were off by 35-63 percentage points on average (mean absolute error), many answering under 50%
   when B's average was higher. With HOPs the error was 9-14 points. Worst case for static charts: A and B strongly
   correlated (r = 0.95, true answer 85%): error bars 0.60, violins 0.63, HOPs 0.10. Static charts cannot show the
   correlation at all; HOPs show it in every frame.
3. **Three-way question** ("how often is B the biggest?", true 66%): HOPs 0.14 vs 0.36-0.37.
4. **Single-quantity questions:** roughly a tie. HOPs were worse at estimating the *average* when spread was large
   (0.096 vs 0.021-0.042 on that scale) and a bit worse on one between-two-values question.
5. **Sampling noise is real:** counting hits over n frames has SD sqrt(p(1-p)/n): about ±19 points at 25 frames,
   ±9 at 100. People watched a median 89 frames (~36 s). Pair the animation with a static number (their own suggestion:
   combine HOPs with a static summary).
6. Frames must come from the same process as the forecast, on fixed axes, so frames are comparable.

## Credibility

PLOS ONE, peer-reviewed, open data and code. Pre-planned power analysis (90 per arm for a 10-point difference; ran 96 per
arm, n = 288 Mechanical Turk workers, US, above-average numeracy, between-subjects, counterbalanced orders, failed
attention checks replaced). Normal distributions only, chemistry framing, money-incentivised accuracy. The joint-question
effect is very large (3-6x lower error) and fits Kay 2016 and the frequency-format literature; the single-quantity tie
is weaker evidence. Not tested: phones, sports, decisions with money.

## What it means here

- **The slip check is a joint question.** "Do my legs hit together?" is exactly claim 2: several correlated quantities,
  where people reading separate chances (or our current per-leg bars) cannot work out the joint chance. Our copula engine
  already draws correlated outcomes in the browser for the combo screen, so frames are cheap and come from the same
  process as the number (claim 6).
- **Candidate feature (not built, Devin's call): "Play 20 nights" on the slip check.** Each frame is one simulated night
  for the slip: each leg ticks hit or miss, the slip lights up when all legs hit; a counter "all hit in 3 of 20 so far";
  the exact chance stays on screen ("together 15%, vs 9% if unrelated") because 20 frames alone are ±16 points (claim 5).
  400 ms frames, pause/step, hard switches (U6), reduced motion = a static 20-night grid instead.
- **The same idea fits "If the game goes like this":** a frame shows a whole simulated game (final margin, total, which legs
  hit), which shows *why* a blowout moves a starter's under. Lower priority than the slip.
- **Single props stay static** (the 20-dot quantile dotplot, Kay 2016): HOPs add little for one quantity.

Rule extracted: `docs/UX_PLAYBOOK.md` U10.
