# Minutes misses by type, season 2023 (HINDSIGHT diagnosis, EXPLORATORY, no rule, no claim), 2026-12-02

## 1. Rules (written 14:31 CST, before any example was picked)
HINDSIGHT: the types use what happened in the game (box, stints, final score) to name the cause. They describe; they
are not features.

Rows: the as-of roster rows of `research/scratch/minutes_align_part_b.py` (season 2023; players who appeared for the
team in its last 10 team games; officially OUT at T-60 removed; forecast = production minutes hurdle rebuilt as-of:
p = chance to play, mu = minutes if he plays, e = p x mu expected minutes). Miss = y - e (y = minutes played, 0 if not).
Error budget = sum of (y - e)^2 over all roster rows. Types overlap; each type's share is its own rows' squared error
over the total (shares can sum past 100%). "Large miss" = |y - e| >= 10.

1. Late scratch: p >= 0.6, y = 0, latest report at least 60 min before tip not out/doubtful (questionable counted, shown).
2. Return from absence: gap >= 3 missed team games since his last appearance. 2a did not play (y = 0); 2b on a limit
   (played, y <= mu - 8).
3. Fringe phantom minutes: role fringe (Part B: < 7 starts and not [>= 5 apps and >= 15 min] in last 10 team games),
   e >= 5, y < 3.
4. Starter carrying a short-handed team: 2+ usual starters (>= 7 starts in last 10) out or doubtful at T-60, he is a
   usual starter, played, y >= mu + 6.
5. New role: (a) started tonight, his current run of starts is <= 5 games, and he started <= 2 of the played games
   before the run within his last 15 played; y > e. (b) did not start tonight, current non-start run <= 5, started all
   but at most 2 of the earlier games in his last 15 played; y < e. (Box starter flag: hindsight for tonight.)
6. New team: fewer than 5 earlier appearances for this team and at least one for another (Part B's K4).
7. Blowout: final |margin| >= 20; usual starter with y < e, or fringe with y > e.
8. Overtime: game went to OT (team minutes > 240), played, y > e.
9. Foul trouble or early exit: usual starter, played, y <= mu - 8, and either pf >= 5 or his last stint ends in period
   <= 3 in a game with |margin| < 20 (left and did not return; stints table, 72,460 2023 stints).
10. Rest on a back-to-back: second night of a back-to-back, usual starter, y = 0, not listed (no tag at all) at T-60.
11. Unexplained: large misses matching none of 1-10.

Examples: the three largest |y - e| in the type among rows with mu >= 15 (type 3: among e >= 5, since fringe players are
rarely projected for 15). Interval on the mean miss: player-clustered bootstrap, 1,000 reps. Walls: SQL `season <= 2023`,
no 2024 forecast-vs-outcome, no 2025, no 2026 outcome.

### Rule adjustments made after the first run (before the final examples; stated so a reader can discount them)
- **Moved players dropped.** The last-10-team-games roster kept players after a trade (Pascal Siakam stayed a TOR row
  for 10 games after his January trade). Rows of a player with a box row for another team dated after his last
  appearance here and on or before tonight are dropped (37,114 -> 35,807 rows). A traded player whose first game for
  the new team is after tonight is still kept (Siakam TOR 2024-01-18 below is such a row).
- **Type 1 split** into 1a untagged and 1b questionable/probable/available, and **type 12 added**: tagged doubtful
  at T-60 and did not play (202 rows) landed in "unexplained" because rule 1 excludes doubtful and the minutes hurdle
  ignores the report except OUT. (The hurdle used here, like production as served, removes only OUT players: T484.)
- **Type 3r added**: Part B's fringe class also captures stars back from a long absence (few apps in the last 10
  team games), so its top examples were Mitchell, Simons, Kawhi Leonard. 3r keeps fringe rows with >= 5 apps in the
  last 10 team games (a real bench player).

## 2. Numbers (35,807 roster rows, 1,318 games; RMSE of y - e 9.53 min; large misses 9,267 rows = 76.5% of squared error)
Points forecast: the stored OOF forecast exists only for played rows, so DNP examples have no points middle.

| type | rows (share) | games | share of squared error | mean miss, min [player CI] | knowable |
|---|---|---|---|---|---|
| 3 fringe phantom (all) | 7,004 (19.6%) | 1,270 | 27.2% | -10.3 [-10.8, -9.8] | mixed: inactive list ~T-30, coach DNPs only in the game |
| 3r of which real bench players | 2,416 (6.7%) | 1,031 | 9.3% | -10.4 [-11.0, -9.8] | same |
| 1a late scratch, untagged | 4,082 (11.4%) | 1,153 | 24.3% | -13.1 [-13.6, -12.6] | T-30 (inactive list) at best; some only at tip |
| 11 unexplained large miss | 3,263 (9.1%) | 1,164 | 21.7% | +7.1 [+5.7, +8.4] | unknown |
| 1b late scratch, tagged questionable/probable | 826 (2.3%) | 566 | 13.9% | -21.7 [-23.4, -19.8] | tag at T-60, resolution ~T-30 |
| 2a return, did not play after all | 2,648 (7.4%) | 1,018 | 10.7% | -10.0 [-10.6, -9.3] | absence streak and tag at T-60 |
| 5a new starter, over projection | 1,024 (2.9%) | 686 | 7.0% | +12.9 [+12.0, +13.8] | T-30 (starting lineups) |
| 7 blowout | 2,222 (6.2%) | 258 | 6.0% | -0.4 [-1.2, +0.4] (mixed signs) | only in the game (spread at T-60 hints) |
| 6 new team | 1,415 (4.0%) | 682 | 4.3% | -4.1 [-5.2, -3.0] | T-60 |
| 8 overtime | 887 (2.5%) | 62 | 3.7% | +9.9 [+9.4, +10.3] | only in the game |
| 12 doubtful and did not play | 202 (0.6%) | 169 | 3.2% | -21.0 [-23.1, -18.9] | T-60 |
| 9 fouls or early exit | 279 (0.8%) | 236 | 1.5% | -12.2 [-12.9, -11.6] | only in the game |
| 2b return on a limit | 465 (1.3%) | 339 | 0.9% | -7.0 [-7.5, -6.6] | return at T-60; limit sometimes announced pregame |
| 5b lost the starting job | 359 (1.0%) | 295 | 0.8% | -6.7 [-7.4, -6.0] | T-30 |
| 10 rest on a back-to-back, untagged | 19 (0.05%) | 18 | 0.4% | -25.0 [-29.0, -20.5] | T-30 |
| 4 starter carrying a short-handed team | 65 (0.2%) | 49 | 0.4% | +13.0 [+11.6, +14.4] | T-60 (starters out on report) |

Types overlap (shares sum past 100%). "Unexplained" is mostly over-projection misses in the positive direction
(+7.1): bench players who suddenly played 40 minutes outside the start-run rule (Miles McBride, two games running).

## 3. Examples (three largest |y - e| per type among mu >= 15; type 3 and 3r among e >= 5). Columns: date, game, player, mu (minutes if he plays), p (chance to play), played; stored facts
- **1a** 2024-01-10 TOR at LAC, Pascal Siakam, 35.9, 0.99, 0 (box row with 0 min, not on the T-60 report).
  2024-01-18 CHI at TOR, Siakam, 35.8, 0.98, 0 (no TOR box row; his next box row is for IND, so a trade artifact the rule cannot drop as-of).
  2024-04-07 CLE at LAC, Donovan Mitchell, 35.3, 0.97, 0 (no box row, not on the T-60 report).
- **1b** 2023-12-29 TOR at BOS, Jayson Tatum, 36.8, 0.99, 0 (questionable at T-60). 2024-04-12 DET at DAL, Luka
  Doncic, 36.3, 0.99, 0 (questionable). 2024-03-18 DET at BOS, Tatum, 36.3, 0.98, 0 (questionable; BOS won by 25).
- **12** 2024-04-05 GSW at DAL, Doncic, 36.3, 0.99, 0 (doubtful). 2024-01-15 NOP at DAL, Doncic, 35.7, 0.99, 0
  (doubtful). 2023-11-01 CHI at DAL, Kyrie Irving, 36.1, 0.97, 0 (doubtful).
- **2a** 2024-02-03 MIL at DAL, Irving, 35.3, 0.97, 0 (5 missed, doubtful). 2023-12-27 CLE at DAL, Mitchell, 35.5,
  0.97, 0 (3 missed, questionable). 2024-03-09 BOS at PHX, Devin Booker, 35.2, 0.96, 0 (3 missed, questionable).
- **2b** 2024-05-19 IND at NYK, OG Anunoby, 34.8, 0.92, 4.7 (back after 4 missed, questionable; last seen in the 1st
  quarter; points middle 14.0, scored 5). 2023-11-14 IND at PHI, KJ Martin, 26.6, 0.95, 0.6 (middle 8.5, scored 0).
  2024-06-06 DAL at BOS, Tim Hardaway Jr., 27.6, 0.97, 7.7 (Finals game 1; middle 3.4, scored 0).
- **3** 2024-04-07 CLE at LAC, Mitchell (fringe by the last-10 rule after his absence; see 3r). 2023-10-27 ORL at
  POR, Anfernee Simons, 33.9, 0.98, 0 (questionable). 2024-04-21 DAL at LAC, Kawhi Leonard, 33.6, 0.99, 0
  (questionable, 8 missed).
- **3r** 2023-11-10 NOP at HOU and 2023-11-12 DEN at HOU, Reggie Bullock Jr., 28.8, 0.96, 0 both (box row, 0 min, not
  on report: out of the rotation while the 150-game hurdle still remembers him as a starter). 2024-05-26 MIN at DAL,
  Hardaway Jr., 27.6, 0.99, 0 (playoffs, box row, 0 min).
- **4** 2024-03-20 MIA at CLE, Nikola Jovic, 15.4, 0.51, 33.3 (2 starters out; started; middle 6.2, scored 14).
  2024-03-23 DEN at POR, Kris Murray, 19.2, 0.73, 39.2 (started; middle 7.8, scored 11). 2024-04-07 PHI at SAS,
  Julian Champagnie, 19.3, 0.87, 39.6 (started, double OT; middle 8.5, scored 17).
- **5a** 2024-04-10 PHX at LAC, Bones Hyland, 17.4, 0.64, 43.0 (new starter, 2 starters out; middle 7.7, scored 37).
  2024-04-12 LAL at MEM, Jake LaRavia, 17.3, 0.67, 43.2 (middle 16.0, scored 28). 2024-01-19 IND at POR, Jabari
  Walker, 15.1, 0.78, 41.1 (middle 9.9, scored 13).
- **5b** 2023-11-04 PHX at PHI, KJ Martin, 27.1, 0.97, 2.4 (middle 8.8, scored 0). 2024-02-02 SAC at IND, Andrew
  Nembhard, 25.8, 0.93, 0.1 (last seen 1st quarter; middle 9.7, scored 0). 2023-10-29 GSW at HOU, Reggie Bullock Jr.,
  29.4, 0.98, 6.0 (middle 6.2, scored 0).
- **6** 2024-02-14 NYK at ORL, Bojan Bogdanovic, 31.7, 0.97, 0 (just traded, questionable). 2023-11-15 MIN at PHX,
  Bradley Beal, 32.2, 0.92, 0 (probable, no box row). 2024-01-03 ORL at SAC, Trevelin Queen, 15.4, 0.56, 38.0
  (double OT, 5 fouls; middle 1.8, scored 5).
- **7** 2024-03-18 DET at BOS, Tatum (questionable, DNP; won by 25). 2024-04-12 CHA at BOS, Tatum (questionable, DNP;
  won by 33). 2024-01-05 POR at DAL, Doncic (questionable, DNP; won by 36). By rule these are blowout rows but the
  miss is the scratch: the rule does not require the player to have played; read the type's share with that overlap.
- **8** 2024-03-18 MEM at SAC, LaRavia, 15.2, 0.64, 40.8 (OT; middle 10.1, scored 12). 2024-02-08 DET at POR, Walker,
  16.3, 0.79, 43.5 (OT, started; middle 8.8, scored 17). 2024-04-09 MIA at ATL, Jovic, 16.4, 0.55, 39.5 (double OT,
  started; middle 7.8, scored 23).
- **9** 2024-03-03 NYK at CLE, Jalen Brunson, 35.3, 0.94, 0.8 (last seen in the 1st quarter, 0 fouls; middle
  28.5, scored 0). 2023-11-14 MIN at GSW, Klay Thompson, 32.7, 0.95, 1.7 (last seen 1st quarter; middle 17.0, scored
  0). 2024-02-14 DET at PHX, Booker, 35.3, 0.96, 5.4 (last seen 1st quarter; middle 27.8, scored 7).
- **10** 2024-01-10 TOR at LAC, Siakam (same row as 1a). 2024-01-18 CHI at TOR, Siakam (traded; same as 1a).
  2024-03-10 MIL at LAC, Paul George, 33.8, 0.99, 0 (second night, not on report, no box row).
- **11** 2024-04-02 NYK at MIA and 2024-04-04 SAC at NYK, Miles McBride, 15.2 / 15.4, 0.85, 44.8 / 42.8 (started;
  middles 13.6 / 14.8, scored 24 / 12). 2024-04-14 POR at SAC, Rayan Rupert, 16.7, 0.64, 40.3 (started, final day,
  lost by 39; middle 6.6, scored 11).

## 4. Ranking (share of squared minutes error; overlapping)
| rank | type | share | knowable |
|---|---|---|---|
| 1 | 3 fringe phantom (3r real bench 9.3%) | 27.2% | T-30 partly; only in the game for coach DNPs |
| 2 | 1a late scratch, untagged | 24.3% | T-30 |
| 3 | 11 unexplained | 21.7% | unknown |
| 4 | 1b late scratch, tagged questionable | 13.9% | T-60 tag, T-30 resolution |
| 5 | 2a return, did not play | 10.7% | T-60 |
| 6 | 5a new starter | 7.0% | T-30 |
| 7 | 7 blowout | 6.0% | only in the game |
| 8 | 6 new team | 4.3% | T-60 |
| 9 | 8 overtime | 3.7% | only in the game |
| 10 | 12 doubtful, did not play | 3.2% | T-60 |
| 11 | 9 fouls or early exit | 1.5% | only in the game |
| 12 | 2b return on a limit | 0.9% | T-60 partly |
| 13 | 5b lost the job | 0.8% | T-30 |
| 14 | 10 back-to-back rest, untagged | 0.4% | T-30 |
| 15 | 4 starter on a short-handed team | 0.4% | T-60 |

## Caveats
- The forecast is the minutes HURDLE (trailing 150 box rows), not the minutes the props heads use; it is slow, which
  inflates 3r and 5b. Production as served removes only OUT players, as this frame does.
- "Did not play" includes rows with no box row at all (inactive, G-League, unreported), not only 0-minute box rows.
- Season labels: 2023 = 2023-24, including the postseason rows stored for that season.
Files: `research/scratch/minutes_miss_examples.py`, output `research/scratch/minutes_miss_examples.json` (sha256 `9c850ce2...`).
Walls: every SQL `season <= 2023`; no 2024 forecast-vs-outcome, no 2025, no 2026 outcome. No remedies proposed (Devin's ask).
