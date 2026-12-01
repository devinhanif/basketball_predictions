# `team_game_factors` export table, v1 (four factors and pace)

Status: built on `agent/market-game-lines-export` (2026-12-01). Not merged. It is a live-path change (`nba/export`),
so before any merge it needs an adversary review, the replay oracle and Devin's go.
Producer: `nba/export/team_factors.py`, called from `nba/export/build.py` (`_factors_stage`).
Table: `export.duckdb` → `team_game_factors`. Manifest block: `team_game_factors`.

## What it is

The table shows how each team played, using Dean Oliver's four factors (shooting, turnovers, offensive rebounding,
getting to the line) plus pace (possessions per 48 minutes). There is one row per team per game, and a season-to-date
row per team for each slate date.

These are **descriptive facts about games already played**, summed from the box score. They are not forecasts, so the
"checked chances only" rule (DECISIONS 2026-11-30 and 2026-12-01) does not apply to them. A screen must not turn them
into an "expected pace tonight" number. That would be a raw model number, and it stays hidden.

## Source and season

- Source: production `nba.duckdb`, opened read-only: `games`, `player_game_stats`, `possessions`.
- **Season 2026 only.** Every query filters `season = 2026` in SQL. The holdout season 2025 is never read, and nor is
  any earlier season.
- Game ids with preseason (`001`) or All-Star (`003`) prefixes are dropped.
- `team_game_advanced` (nba_api advanced box) is **not** used. It is empty in production, and everything here comes
  from the box and the possession table.

## Known-at rule

- **Game rows**: a game is included once it is final (both scores stored in `games`) and dated **before** the export day.
  A game played earlier on the export day appears in the next day's export.
- **Season-to-date rows**: for each date `D` that has season-2026 games, up to and including the export day, a team's
  row sums that team's final games dated **strictly before** `D`. It is the current data's view of games before `D`: a later stat correction rewrites past season-to-date rows. That is a revision, not a leak. A team
  with no earlier game has no row for `D`.

## Definitions

Here "team" means the sum over the team's player rows in `player_game_stats`, and "opponent" means the same sums for
the other team in that game.

| quantity | formula |
|---|---|
| effective field-goal rate, `efg_pct` | (FGM + 0.5 × 3PM) / FGA |
| turnover rate, `tov_pct` | TOV / (FGA + 0.44 × FTA + TOV) |
| offensive rebound rate, `oreb_pct` | OREB / (OREB + opponent DREB) |
| free-throw rate, `ft_rate` | FTA / FGA (NBA.com "FTA rate") |
| free throws made per shot, `ftm_per_fga` | FTM / FGA (Oliver's / Basketball-Reference "FT/FGA") |
| possessions, `poss` | play-by-play: rows of `possessions` with this team on offense (`poss_source = 'pbp'`); when the game has no play-by-play for both teams, the box estimate FGA + 0.44 × FTA − OREB + TOV (`'box_estimate'`) |
| pace | 48 × ((poss + opponent poss) / 2) / (team player-minutes / 5) |

The `opp_*` rate columns apply the same formulas to the opponent. For example, `opp_oreb_pct` = opponent OREB /
(opponent OREB + team DREB).

Season-to-date rates are computed from **summed counts**, never as an average of game rates. A 10-for-10 night and a
0-for-90 night give 10/100, not 0.5.

Known limitations:

- Team turnovers (shot-clock and 8-second violations charged to the team) are not credited to a player, so they are
  not in `tov`. In season 2026 they average 0.8 per team-game (up to 4). TOV% therefore runs about 0.6 pp low on average
  (up to about 3 pp, about 5% relative) against a box score's total turnovers. Measured on 570 team-games against the
  locally stored ESPN boxes, adversary review 2026-12-01.
- Rebound counts match that public box score (player sums on both sides), so ORB% is not affected. The NBA.com figure
  was not compared (no network).
- Pace uses play-by-play possession counts. These run about 2.8 per team-game below the box formula
  FGA + 0.44 x FTA - OREB + TOV (with total turnovers), so pace is about 3% below formula-based paces such as
  Basketball-Reference's.
- A game where any player row lacks shooting counts is skipped. So is a game where one team has no box rows.

## Columns

| column | type | unit | game rows | season-to-date rows |
|---|---|---|---|---|
| `row_kind` | VARCHAR | `game` / `season_to_date` | | |
| `season` | INTEGER | | 2026 | 2026 |
| `as_of_date` | DATE | Eastern date | NULL | games strictly before this date |
| `game_id` | VARCHAR | | id | NULL |
| `game_date` | DATE | Eastern | date | NULL |
| `team_id` | INTEGER | NBA team id | | |
| `opp_team_id` | INTEGER | | opponent | NULL |
| `is_home` | BOOLEAN | | | NULL |
| `n_games` | INTEGER | games | 1 | games summed |
| `minutes` | DOUBLE | player-minutes | 240 per regulation game | summed |
| `fgm` `fga` `fg3m` `fg3a` `ftm` `fta` `oreb` `dreb` `tov` `pts` | INTEGER | counts | team sums | season sums |
| `opp_fgm` … `opp_pts` | INTEGER | counts | opponent sums | sums of each game's opponent |
| `poss`, `opp_poss` | DOUBLE | possessions | counted or estimated | summed |
| `poss_source` | VARCHAR | `pbp` / `box_estimate` / `mixed` | | `mixed` if the summed games differ |
| `pace` | DOUBLE | possessions per 48 min | | |
| `efg_pct`, `tov_pct`, `oreb_pct`, `ft_rate`, `ftm_per_fga` | DOUBLE | 0-1 fractions | | |
| `opp_efg_pct`, `opp_tov_pct`, `opp_oreb_pct`, `opp_ft_rate`, `opp_ftm_per_fga` | DOUBLE | 0-1 fractions | | |

The raw counts are exported so the app can build any other window, such as the last 10 games, by summing them.

## Manifest block `team_game_factors`

- `status`: `ok` / `disabled` / `error:<Type>`.
- `season`, `game_rows`, `season_to_date_rows`, `games`.
- `poss_sources`: game rows by possession source.

The stage can never fail the export.

## Which screens may show it

| screen | may show |
|---|---|
| Game page (tonight) | each team's `season_to_date` row with `as_of_date` = the game date: pace and the four factors, offence and defence (`opp_*`), with `n_games` |
| Game page (final) | the two `game` rows for that game: how the game was actually played |
| Team page | the game rows as a log; the season-to-date row as a summary |

Label these as "season so far, n games" or "this game". They are never "expected" or "predicted".
