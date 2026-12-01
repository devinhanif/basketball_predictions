# Parlay finder, team-win legs and the "if X wins" condition (agent/app-play-nights), 2026-12-01

All changes are under `app/` plus this file. Worked in a second worktree (`~/Downloads/nba-wt-play-nights-3`), not in the one serving Devin's preview.

## 1. Team win as a leg and as a condition (engine, no pipeline change)

- `combo/types.ts` `TeamWinLeg { kind: "team_win", game_id, team, p_home }`; `combo/engine.ts` `mergeLegs`: "team X wins" is a threshold on the margin latent z, `t = Phi^-1(1 - p_home)`; home wins is z > t, away wins is z <= t. `p_home` is the CHECKED win chance (the game page's `win_probability.model_home`). `mu_m` and `sd_m` are not read for this event (a test moves them to absurd values and P(win) does not change). The stored `own_margin` correlations still link the margin latent to each player's stat, signed by side (home player +, away player -). A team-win leg cannot be mixed with a `team_margin` leg in one game (it throws).
- `conditionalOnWin` and `evaluateGiven`: P(legs | X wins) = P(legs and win) / P(win) from the same copula; legs in other games do not move (games multiply). P(win) is the checked chance exactly (1e-12 in the test).
- No checked win chance for a game: `winLegsOf` returns no team legs for it, so none are offered (slip search, finder).
- Slip (`combo/ComboBuild.tsx`, `slipStore.ts`): searching a team shows a "to win" chip with the game page's chance; a win leg is listed with Remove; a separate "If a team wins" panel (a what-if, not a leg) shows each same-game leg's chance given the win and says "Legs in other games do not move: games are treated as independent." Script and "Play 20 nights" are off while a win leg is on the slip (they have no model for it).
- Spread, total and half legs: not built (no checked chance).

## 2. The finder (`combo/finder.ts`, `combo/ComboFinder.tsx`, a "Finder" tab in the slip check; Build links to it)

Inputs: optional belief(s) (one team per game, from tonight's slate with a checked win chance), legs 2 to 6 (default 4), preset Safer / Balanced (default) / Bigger payout, "Use alt lines" (on), optional only-these-games, must-include player, leave-out player. Output: up to five parlays, each with its legs (covered lines only: the posted line over or under, and Kalshi-grid rungs over), "If you are right about X" (belief given), "Overall", the legs that lean most on the belief (lift in points), and "Put on the slip".

**Ranking rule (one paragraph, also in `finder.ts` and as one sentence on screen).** A leg is a candidate when its own checked chance sits in the preset's band (Safer 55 to 92 percent, Balanced 40 to 85, Bigger payout 25 to 65), the belief does not hurt it by more than one point, its player is not left out; one leg per player-stat, at most two legs per player, at least two players, a must-include player in every parlay, and, when a belief is stated, at least one leg in a belief game. The pool is the best 12 legs per game (by the chance if the belief is right, else its own chance). A parlay's score is 2 x TOP - BOTTOM, where TOP is the chance all legs hit if the belief is right (no belief: the overall chance) and BOTTOM is the overall chance (no belief: the chance if the legs were unrelated): the chance, plus a bonus for what the belief, or the legs moving together, adds. A beam of 30 states per level extends by every pool leg (ties broken by leg text), the best 60 are shortlisted, and up to five are shown, skipping any that shares more than half its legs (floor(n/2)) with one already shown. Deterministic; about 60 ms on an 8-game synthetic slate.

No belief (Devin's addition): the same constraints and band, ranked by overall chance with the bonus for same-game legs that move together; the screen shows only "Overall" plus "These legs move together: X% together vs Y% if they were unrelated".

Honesty on screen: "If you are right about X" beside the conditional, "Overall" beside the unconditional, every time; the best-of-many sentence (3 to 5 points, T495); "Legs in different games are treated as independent"; checked chances only; no price words in the switch-off build (a test).

## 3. Prices (betting switch ON only)

`betting/FinderPrices.tsx` (reached only through `BetSlots.FinderPricesSlot`, so the switch-off bundle has none of it; marker added to `markers.json`): for each leg, GET `/api/betting/board/...`, the newest usable Kalshi quote at exactly that line and side; shows the ask and, when every leg has one, the product as an estimated combined price per $1 and "about N to 1", labelled "Estimate: priced leg by leg; a real parlay price will differ." No stake, no order, nothing sent; GET only.

## 5. The maths checked outside the engine

`app/web/scripts/verify_win_maths.py` (read-only on `data/export/latest`, export date 2026-12-01, season 2026; DuckDB `read_only=True`): P(win) = latest primary `win_probs.p_home`, P(leg) from the combo grid, P(leg and own team wins) by `scipy.integrate.quad` of the bivariate normal at `t = Phi^-1(1 - p_home)` with the stored own_margin correlation (+ home, - away). A temporary vitest ran the TypeScript engine on the same three cases; all match to 4 decimals (they agree to 6 shown):

| case | side | P(win) | P(leg) | P(leg and win) | P(leg given win) |
|---|---|---|---|---|---|
| James Harden pts over 19.5, game 0022600319 | home | 0.7165 / 0.7165 | 0.4965 / 0.4965 | 0.365825 / 0.365825 | 0.510572 / 0.510572 |
| LeBron James pts over 17.5, game 0022600320 | home | 0.670742 / 0.670742 | 0.4993 / 0.4993 | 0.345678 / 0.345678 | 0.515366 / 0.515366 |
| Karl-Anthony Towns pts over 21.5, game 0022600322 (away team wins) | away | 0.720628 / 0.720628 | 0.4836 / 0.4836 | 0.358492 / 0.358492 | 0.497471 / 0.497471 |

(each cell: engine / independent Python). The link between a team winning and one player's points is small (own_margin about 0.07), so a belief moves a leg by a point or two; the screen says so.

## Tests

`combo/finder.test.ts` (threshold home and away, the condition and total probability, other games do not move, finder constraints, determinism, difference rule, no price word, 8-game timing), `betting/finderPrices.test.ts`; `noRawChance.test.ts` still passes.

## Not done

Spread, total, half legs (no checked chance). The belief is not itself a leg of the parlay. Must-include / leave-out are one player each, chosen from a list.
