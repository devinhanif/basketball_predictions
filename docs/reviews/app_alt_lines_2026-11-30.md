# App alt lines, 2026-11-30 (branch agent/app-alt-lines, from agent/app-ui-pass fd4779e6)

Decision: DECISIONS 2026-11-30 14:55 (checked lines only). UX rules checked: U1, U2, U7, U9, U10, U11.

## Built
- `app/web/src/altLines.ts` (pure): which lines have a checked chance. Book line = the prop's own line_cal number; other lines = export `rung_cal` only; everything else "No checked chance at this line yet" with the labelled bands. Never a raw number.
- Player card: `AltPicker` (-/+ in whole N+ steps, 44 px, arrow keys; Simple "15+ points", Analyst adds "over 14.5") on each prop with a posted half line; default is the book's line (unchanged view). `AltBlock` at a picked line: chance, info tap, dots = round(20 x checked chance) or bands only, no script bars (one sentence why). Label once per card. Under side = 1 - over.
- Slip (Build tab): checked lines below/around the book line offered as "N+ (alt line)" over legs; lines above have "(no checked chance)" and the Add button is disabled with the reason. Engine: `PlayerLeg.p_checked` builds the latent bound from the checked chance (a = Phi^-1(1 - p)); same copula. Script select is off while an alt leg is on the slip.
- Props list and game page rows: "alt lines 15+ 81% · 17+ 72%" (checked chances nearest 80% and 70%) only where rung_cal has lines below the book's line. API: `rung_cal` added to slate key_props.
- No prices, no EV, nothing after tip (picker hidden once the game has tipped).

## Finding
The prop's posted `line` often differs from `rung_cal.main_line` (about a third of the 200 props) and rung lists can run one or two lines above the posted line. The app reads whatever the export lists and shows nothing for lines it does not list, so "above the main line" is no number except where the export lists one.

## Coverage on the 11-30 export (872 props on game pages, 218 players)
326 props have a posted half line and get a picker; 224 carry rung_cal (fresher export); 206 props (64 players) have at least one checked alt line after the fit-range rule.
The props-list hint shows only on the points row (key props).

## Review fixes (main-session review of 4d32291a)
1. Untested low rungs. `altLines.ts` now refuses a line the map was not fit on, even when the export lists it. Source: reports/alt_rung_cal/arrays_draftkings.npz (the 134,462 pooled 2023-24 DraftKings rungs the harness used; the map json records no range). Floor per stat = 1st percentile of fit lines: pts 5.5, reb 1.5, ast 1.5, fg3m 0.5 (absolute minimum in the fit is 1.5 pts / 0.5 others, held by a few dozen rungs; 0.1% of points rungs are below 4.5). Distance bound = observed r = (line - main)/spread range per stat (pts -2.26..0.92, reb -2.03..0.91, ast -1.90..0.81, fg3m -2.07..0.76), spread from the stored quantiles (approximation of the 199-grid spread). Smart pts 0.5 to 4.5 now show no number; KD 15+ still 81%. After the rule on 11-30: 206 props, 64 players have a checked alt line (was 218 / 65).
2. Play chance. The map was fit on played games ("P conditional on playing; a sportsbook voids a DNP") and rung_cal is built from the production row's p_ge_full, which is the given-plays distribution (p_ge_uncond = p_play x p_ge in nba/props/forward.py; KD's P(Y>=1) is 199/199 while his row p_play is 0.978). So rung p_over is already conditional on playing, the same convention as the slip's grids; no conversion. The slip's "everyone plays 98.4%" is the combo file's p_play (KD 0.9974 x Smart 0.9866), which equals the export's p_play_primary, the chance to play the app shows. The 0.883 is the production row's internal p_play (a different field, contract distribution_v1 says it can differ). Not a double count. Test: KD + Smart style slip, marginals unmultiplied, p_all_play = product of p_play, p_joint_incl_dnp = p_joint x p_all_play. The card's alt block now says "These chances are for if he plays; his chance to play is shown above and is not folded in." Under = 1 - over is correct in that convention (a no-play is out of both sides); tested.
Devin's answers: keep Under, slip N+ only, no DraftKings-anchor note.

## Not done
- Alt legs are over-only on the slip (under at an alt line is disabled with a reason).
- Four-script bars at alt lines hidden: the combo grid is calibrated at its main line only; nothing checked to build a conditional ladder from.
- Real-export test needs PH_API (running API on the export); artifact build not run (no baked.json).

## UI questions for Devin (answered: keep, keep, no)
1. Under side at alt lines: complement shown on the card (1 - over). Keep, or hide under at alt lines? Recommend keep.
2. Allow under alt legs on the slip? Recommend no (N+ only).
3. The posted line differs from the DraftKings main on many props; show a small "book line differs from DraftKings" note? Recommend no for Simple, yes in Analyst later.

Checks: app/scripts/check.sh --fast exit 0 (623 pytest passed, 862 vitest passed, 3 skipped incl. PH_API real-export test, which passed with PH_API set). Shots: 390 and 1440, dark/light, Simple/Analyst.
