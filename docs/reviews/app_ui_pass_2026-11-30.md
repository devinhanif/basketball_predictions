# App UI pass, 2026-11-30 (branch agent/app-ui-pass, from stage d7db1e62)

Scope: the ten ranked changes, the player card, two looks, and the coordinator's follow-ups (Simple default, one-line purpose, worth a look
as script movers, five tabs, motion, tap-for-range, info icon, early-guess note, 20-dot quantile dotplot, labelled ranges, "how wide and why",
His season tab). Checked against `docs/UX_PLAYBOOK.md` U1-U9 on the real 11-30 export (read-only, API on 8041, web on 5291).

## What changed

1. Home leads with content: a typed one-line briefing (games, first tip, "forecasts only, keep your money" said once), "Worth a look" (top 3
   script movers, one per player, no prices, tap opens the player card), compact games with team-colour win bars. No door tiles, no colour
   legend. The tabs are the navigation (five tabs unchanged). Market lens keeps its own panels under the briefing.
2. Teams: the two full-width PROPS and EXPLORE bars are gone; two small coloured chips sit inside each card. The card is a box with real
   links (game top, each player row, chips), not one big link.
3. One prop row (`PropLine.tsx`) on Teams, Props and Tonight: `Points over 22.5 · 49%` or `31 pts · half his nights 26-37` (labelled, U2);
   sorted by distance from 50%, no-line rows last.
4. A change between chances is never "pts": `changePct` ("+6.3%") for Analyst, `changeInHundred` ("6 in 100 more often") for Simple; aria
   label says "percentage points". Source-scan test plus rendered-card test.
5. "calibrated" badge removed; only "model only" shows.
6. Fonts: Manrope 400 and 500 added (fontsource 5.3.0, exact pin, self-hosted woff2, OFL file already present). Roles: Unbounded headlines /
   team abbreviations / big numbers, Martian Mono numbers / labels / chrome, Manrope sentences and names. Names no longer wrap mid-word.
7. Slip check in Simple: player once, legs as chips, "Together 13% vs 7% if unrelated: these move together", the repeated sentences once per
   screen. Simulation error (`±`, 2 se) is Analyst only, labelled "simulation error ... not the uncertainty of the chance" (U4). Same on Target.
8. Win bars use the two team colours; labels sit on the page ground (contrast does not depend on the team colour); two near-identical colours
   (HOU/CHI) hatch the second. Audit: 0 low-contrast findings at 390 and 1440, both themes.
9. Photos: the app was not blocking them. In a normal browser the exact URLs return 200. Headless Chrome announces itself as HeadlessChrome and
   cdn.nba.com refuses it (ERR_HTTP2_PROTOCOL_ERROR); `shots.mjs` now sets a normal user agent. The empty boxes were `loading="lazy"` images with
   a background and no initials; the Avatar now always draws the initials underneath and hides them only after `onLoad`.
10. Data notice: one line on every screen, `1:35 PM CT · stored before tip · not advice` (adds an age only when old).

Player card (`#/player/<game>/<player>`): photo, team, chance to play, every prop (pts, reb, ast, fg3m main lines from the combo file), each
with tonight's chance and four mini bars (Blowout, Close, Shootout, Grind): tick for tonight, bar for the script, green up / red down, the
percent at the end, sliding from the tick on first show and on the Over/Under switch. Numbers come from `combo/playerCard.ts`, which calls the
same `evaluateGameLegs` the scripts view calls; `playerCard.test.ts` pins every prop, script and side to the scripts view's row. Locks kept:
no price, no season count beside a model chance, nothing after tip, no result.

Two looks, one set of components, on `html[data-mode]`: Simple (default; 16 px corners, glow on the active colour, 15.5 px, quiet notes) and
Analyst (the sharp terminal, flat, `> ` prompts, every count). Colour as navigation unchanged in both looks and themes.

Follow-ups: tap a chance (real button, 44 px, Escape closes and returns focus) opens "how wide and why": 20-dot quantile dotplot with graded
bands behind it ("Half his nights" dark, "8 in 10 nights" light, both labelled), the posted line marked, the big percent beside the plot, the
over count in words, one plain "why" line from the player's own grid sd, "what moves it" chips (recent minutes, game script, play chance below
97%), Analyst adds sd, percentiles, model, made-at. The thin "i" gives model, made (CT), rests on, status, "not recorded" for anything the export
lacks. The early-guess line renders once per card and once on Worth a look (Simple); Analyst shows the status label and the fitted sample.
His season tab: real games from a new read-only route `GET /api/season-log/{game}/{player}` (box scores, minutes > 0, before the game), dots
per stat, no line, no model, no percent sign.

## Checks (run unpiped from the worktree root)

`app/scripts/check.sh --fast`: api ruff, ruff format, mypy pass; api pytest 621 passed, 1 skipped (fast set); web eslint, tsc, vitest (829
passed, 1 skipped = the real-export test when `APP_EXPORT_DIR` is unset), build, flag parity pass. Artifact step skipped (no baked.json).
Real-export dotplot test: `APP_EXPORT_DIR=/Users/devin/Downloads/nba-prediction/data/export/latest npx vitest run src/combo/dots.test.ts` ->
180 props on 11-30, filled dots equal round(20 x chance) for all 180, 0 suppressed, longest stack 10 (discrete stats: assists, threes).
Screenshots: 80 screens (390 and 1440, light and dark, Simple and Analyst) audited, 0 with findings; folder in the hand-back.

## Not done or not verifiable

- Props rows and game cards have no distribution in the slate payload, so their range popover shows the labelled bands (q25/q75, and q10/q90
  now added to key props) and no dotplot or why line; the card has both. Win chances have the "i" but no range popover (no distribution).
- The card and the Props row can show different lines for the same player (combo main line vs the book line in the slate, e.g. Trae Young
  15.5 vs 16.5). The card says which line it uses.
- Minutes: the export has no projected minutes ("we do not forecast minutes yet"); the chip says "34 min lately (last 15 games)".
- Script bars on the Explore screen get a CSS slide, but a row that moves between the "more likely" and "less likely" lists remounts, so it
  does not slide across lists.
- The game page (`#/game/...`) keeps its older player rows (expander with a new "Open card" link); not restyled.
- The brief's "scoring swings about 7 points ... our guess of his average is much tighter than any single night" is not claimed: the
  second half is not measured here, so the line says the average is one number and a night can land anywhere in the bands.
