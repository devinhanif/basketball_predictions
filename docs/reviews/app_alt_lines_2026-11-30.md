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
326 props have a posted half line and get a picker; 200 carry rung_cal; 218 props (65 players) have at least one checked alt line.
Props-list hint: 218 props below the book line (65 players); a hint shows only on the points row (key props).

## Not done
- Alt legs are over-only on the slip (under at an alt line is disabled with a reason).
- Four-script bars at alt lines hidden: the combo grid is calibrated at its main line only; nothing checked to build a conditional ladder from.
- Real-export test needs PH_API (running API on the export); artifact build not run (no baked.json).

## UI questions for Devin
1. Under side at alt lines: complement shown on the card (1 - over). Keep, or hide under at alt lines? Recommend keep.
2. Allow under alt legs on the slip? Recommend no (N+ only).
3. The posted line differs from the DraftKings main on many props; show a small "book line differs from DraftKings" note? Recommend no for Simple, yes in Analyst later.

Checks: app/scripts/check.sh --fast exit 0 (623 pytest passed, 862 vitest passed, 3 skipped incl. PH_API real-export test, which passed with PH_API set). Shots: 390 and 1440, dark/light, Simple/Analyst.
