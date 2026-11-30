# App "Play 20 nights", 2026-11-30 (branch agent/app-play-nights, from agent/app-alt-lines 4c8540a0)

Spec: DECISIONS 2026-11-30 14:40. UX rules: U6 (hard switches, frames match the number), U9 (never two answers), U10 (possible outcomes beside the exact number), U11 (never designed for engagement).

## Built
- `combo/engine.ts` `simSpec`: the same latent bounds and the same repaired correlation (Cholesky) the engine builds the joint from, per leg (alt legs from `p_checked`). Games are independent, as `evaluateCombo` multiplies them.
- `combo/nights.ts` (pure): seeded copula draws (mulberry32 + Box-Muller), `twentyNights`, and a small `playReducer` (play, pause, toggle, tick, step, restart; stops at 20).
- `combo/PlayNights.tsx` on the slip's "The combined chance" card: a "Play 20 nights" button; frames at 400 ms, hard switches, Pause / Step / Restart (Space toggles and ArrowRight steps when focus is in the panel; Escape pauses), a strip of the 20 nights, "All legs hit in k of n nights". The exact joint chance ("Together: 44% vs 44% if unrelated") is repeated inside the panel the whole time. A hit night is a check mark; no sound, no animation or transition in the CSS, no celebration. prefers-reduced-motion (re-read live): a static grid of the 20 nights, no controls. Analyst adds the seed, the pool size and each leg's own chance.
- Disabled with a reason: no legs, a game-script choice on the slip (nights use the chances as they stand), or no computable joint chance.

## Method (stated on screen)
Nights are nights where every named player plays, the same condition as the headline number; a night where someone sits is not drawn, and the panel says so. A pool of 20,000 seeded draws is made per slip (seed = hash of the slip's legs, so a slip always shows the same 20). K = round(20 x the joint chance shown); the frames are the first K all-hit draws and the first 20 - K draws with a miss, in a seeded shuffled order. The all-hit count therefore equals the rounded chance shown. They illustrate the number; they are not extra evidence for it.

## Deliberate omission
No stat values ("KD 23 pts"): a checked chance exists only at its line, and a value drawn from the combo grid (calibrated at its main line, flat outside) or invented for an alt leg would be a number the data does not carry. Each leg shows a check or a cross.

## Tests (app/web/src/combo/nights.test.ts)
Leg hit rates over 5 seeds x 8,000 nights match each leg's marginal (5 sigma) for 2-leg, 3-leg (with an under), alt-leg and two-game slips; the raw all-hit rate equals the engine's joint for six slips; the 20-frame all-hit count equals round(20 x joint) for one to six legs, an alt slip, a two-game slip and a spread of stated chances; the same slip always shows the same frames; reducer: play, pause, step, restart, stops at 20; reduced motion renders 20 cells; no audio, confetti, keyframes, transitions or shadows in the sources or CSS.

## Checks
check.sh --fast exit 0. Screenshots (real 11-30 export, KD alt leg + Smart posted leg): 390 and 1440, dark and light, Simple and Analyst, mid-animation (night 7) and end (night 20), plus the reduced-motion grid at 390, in /private/tmp/claude-501/-Users-devin-Downloads-nba-prediction/24aeb67d-f3bb-422c-a634-0496fce43dbd/scratchpad/play-shots (motion/ and reduced/).
