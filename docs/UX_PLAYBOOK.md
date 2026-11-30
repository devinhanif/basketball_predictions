# UX playbook

What the app's screens must do so that a stranger reads our numbers correctly. Each rule names its source (a reading-log
note in `docs/research/`) or the incident behind it. Every UI change and every UI feature request is checked against this
file, the way model work is checked against `docs/MODEL_PLAYBOOK.md`. A rule with no source does not go in.

## Who we design for

The first user is a friend new to props and parlays (Devin, 2026-11-30). Simple mode is the default; Analyst is opt-in.

## Rules

| # | Rule | Source |
|---|---|---|
| U1 | Say a chance as a frequency first: "about 5 in 10 nights", "wins about 7 times in 10". The % can follow. | Wilke ch.16 §16.1 ([note](research/wilke_uncertainty_viz_2026-11-30.md)) |
| U2 | Every range says what it is ("half his nights 26–37", "8 in 10 nights"). Never an unlabelled "26–37": it reads as min/max. | Wilke §16.2, deterministic construal error |
| U3 | To show a distribution to a lay reader, use a 20-dot quantile dotplot (evenly spaced quantiles, columns rarely above 5 dots), not a density curve, a fading band or 50-100 dots. | Wilke §16.1; Kay 2016 ([note](research/kay_quantile_dotplots_2026-11-30.md)): SD ~11 vs ~13 pp, ~1.15x, n=541 |
| U4 | Never show simulation error (± from Monte Carlo) as if it were the uncertainty of the chance. Analyst may show it, labelled. | Wilke §16.2 (SD vs SE); slip-check screen, 11-30 review |
| U5 | Never ask the reader to compare two values by eye from overlapping bars; show the difference itself. | Wilke §16.2 |
| U6 | Animating possible outcomes: hard switches or fast fades, never morphs, and the shown outcomes must match the true chance. | Wilke §16.4, Hullman 2015, Kale 2018 |
| U7 | Exploratory numbers say so in plain words once per card ("early guess, not yet tested"); tested ones carry no badge. | DECISIONS 2026-11-30 13:40; CLAUDE.md non-negotiable 3 |
| U8 | Where a distribution is drawn, the big number sits on it (beside the line mark), not alone at the far edge of the row. | Kay 2016, glanceability vs false precision |
| U9 | A drawn distribution and a displayed chance must agree (filled dots = round(N x chance)); if they cannot, draw only the labelled text. Never two answers. | Kay 2016 + LINE_CAL_LIVE calibrated-only lock |
| U10 | A question about several legs together (does the slip hit, which player tops whom) is shown as possible outcomes (simulated nights, one per frame or a small grid) beside the exact number, never as separate per-leg chances alone. Frames come from the same simulation as the number, on fixed axes, ~400 ms, with pause/step and a counter. | Hullman 2015 ([note](research/hullman_hops_2026-11-30.md)): joint-question error 0.09-0.14 vs 0.35-0.63 for static charts, n=288 |
| U11 | Never judge a screen or feature by engagement (time in app, taps, plays). A worse, more addictive design wins on those. Judge by understanding: a newcomer answers the screen's question correctly, unaided. | Kohavi 2012 ([note](research/kohavi_puzzling_outcomes_2026-11-30.md)): a Bing bug raised queries ~10% and revenue >30% |

## A feature request, before anything is built

1. Who it is for (friend new to this / Devin on game night / sharp bettor).
2. What decision it helps, or what the reader will understand that they don't now.
3. Which number it makes easier to read (UI) or what it knows before tip (model).
4. How we will know it worked (a friend explains the screen unaided; or a pre-registered metric).
5. What would make us drop it.

A request missing line 3 or 4 is scratch work, not a build.
