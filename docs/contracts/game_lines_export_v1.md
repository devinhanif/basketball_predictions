# `game_lines` export table, v1 (team markets: moneyline, spread, total; full game, 1st half, 2nd half)

Status: built on `agent/market-game-lines-export` (2026-12-01). Not merged. It is a live-path change (`nba/export`),
so before any merge it needs an adversary review, the replay oracle and Devin's go.
Producer: `nba/export/game_lines.py`, called from `nba/export/build.py` (`_game_lines_stage`).
Table: `export.duckdb` → `game_lines`. Manifest block: `game_lines`.

## What it is, in one paragraph

This table holds the prices bookmakers and exchanges posted before tip for each game in the export window. It covers
who wins, the spread and the total, for the full game, the first half and the second half. Every row is a stored quote
from our live odds capture (the-odds-api.com, `data/markets/market_asof.duckdb`, table `live_book_odds`). Each quote
also carries the market's own chance after removing the bookmaker's margin. **These are market numbers, not ours.**
**No game-level market has a checked model chance in this project** (corrected 2026-12-01; this file first said the
game winner had one). The game winner has a model chance (`win_probs`, `rung0_injury_elo`), but it is the raw game model:
no calibrator was kept (T178) and the market's price has been the better forecast (T235, T236). Spread, total and
every half market have no model chance at all. A screen shows the price and the de-vigged market chance, labelled
as the market's ("the books say 58%"), and nothing else.

## Markets

| `market` (vendor key) | `period` | `market_kind` | sides | notes |
|---|---|---|---|---|
| `h2h` | game | moneyline | home, away | |
| `spreads` | game | spread | home, away | `point` is that side's handicap (home -3.5 / away +3.5) |
| `totals` | game | total | over, under | `point` is the total |
| `h2h_h1` | h1 | moneyline | home, away | two-way first-half winner; a tied half follows each book's own rules (often a push) |
| `h2h_3_way_h1` | h1 | moneyline_3way | home, away, draw | three-way first-half winner: a tie is its own outcome (Kalshi lists this one) |
| `spreads_h1`, `totals_h1` | h1 | spread, total | as above | |
| `h2h_h2`, `spreads_h2`, `totals_h2` | h2 | moneyline, spread, total | as above | `few_books_pregame = true`, see below |

Second half: the real 2nd-half market opens at halftime. We capture nothing in-game. Before tip, only DraftKings and
FanDuel posted 2nd-half lines in season 2026. Every `h2` row therefore has `few_books_pregame = true`, and a screen must
say "pre-game price" with the real number of books for that game (often two, sometimes one: a one-book
price is not a consensus and is labelled as one book's price).

Not carried: team totals, alternate ladders, quarters, player markets (`prop_lines` has the player markets), and
`h2h_3_way_h2` (DraftKings only).

## Known-at rule

A quote enters only if all three hold:

1. `received_at < tipoff` (our real scheduled tip, from the export's `games`/`forward_predictions`, and the capture's own
   `tipoff`).
2. `received_at < commence_time` (the vendor's start time).
3. `received_at <= paired_through`, where `paired_through = min(export made_at, tip)`.

The export never shows a price that arrived after the export was made or after tip. Dropped quotes are counted in two
manifest counters and never exported:

- `manifest.game_lines.excluded_post_tip`: quotes received at or after tip. This counts both the quotes the capture's own
  stamps exclude (gates 1 and 2 on the store's `tipoff` / `commence_time`) and those only our scheduled-tip gate catches
  (a store whose stamps are later than the real tip).
- `manifest.game_lines.excluded_after_made_at`: pre-tip quotes received after the export's `made_at` (gate 3).

## Rows

There are two row types, told apart by `book_type`.

**Book rows** (`book_type` = `sportsbook` or `exchange`): one row per (game, market, book, side, point, snapshot kind),
holding the newest quote of that key. The capture runs about 17 scheduled pre-tip snapshots per game (morning, hourly
T-480 to T-240, then T-180 down to T-5 and close) plus on-demand pulls (`ondemandN`). The table therefore keeps the line's
pre-tip history, one row per snapshot. `is_latest` marks the rows of each (game, market, book)'s newest snapshot. A
screen that shows "the current price" filters `is_latest`.

**Consensus rows** (`book = 'consensus'`, `book_type = 'consensus'`): one row per side per (game, market), from
**sportsbooks only**. Exchanges and prediction markets are never pooled; they keep their own rows. Both lists are
allow-lists in the code:

- Exchanges (`game_lines.EXCHANGES`): kalshi, polymarket, polymarket_us, novig, prophetx, betopenly, betfair_ex_eu,
  matchbook, limitless.
- Sportsbooks (`game_lines.SPORTSBOOKS`, the 33 keys seen in season 2026): betanysports, betclic_fr, betmgm,
  betonlineag, betrivers, betsson, betus, bovada, circasports, codere_it, coolbet, draftkings, everygame, fanatics,
  fanduel, gtbets, leovegas_se, lowvig, marathonbet, mybookieag, nordicbet, onexbet, pinnacle, pmu_fr, sport888,
  tipico_de, unibet_fr, unibet_nl, unibet_se, williamhill, williamhill_us, winamax_de, winamax_fr.
- A key on neither list gets `book_type = 'unknown'`. It is kept as a row, never pooled into the consensus, and counted
  per key in `manifest.game_lines.unknown_books`. A new vendor key fails closed; adding it to a list is a reviewed code
  change.
- Clone books (the Kambi group, winamax_de/fr) each count once in the median.

How the consensus is built. This is the same construction as the props consensus in
`nba.forward.scorecard.load_closing_lines`, with one difference noted after the steps.

1. Pool: each sportsbook's **latest** pre-tip snapshot (`is_latest`), usable quotes only.
2. For each pairing point (`pair_point`: the home side's spread, or the total line; none for moneylines), find the books
   that quote **every** side of the market there (both sides; all three for the 3-way).
3. Consensus point: the pairing point with the most such books. Ties go to the point where the sides' median raw
   probabilities are closest, then to the lower point.
4. For each side, take the **median** of those books' raw (vigged) implied probabilities. This is a median of
   probabilities, never of American prices.
5. Proportional de-vig of the side medians (each divided by their sum) gives `p_devig`.

Difference from the props consensus: there, each book contributes its newest quote per (side, point) across all of its
snapshots. Here, each book contributes only its latest snapshot. Game lines move during the day, and a book's stale
point from an earlier snapshot must not count as a current quote.

## De-vig (`p_devig`)

Proportional: `p_i = raw_i / sum(raw)`. It is computed within one book, one snapshot, one market and one pairing point,
and only when every side is present exactly once and none is unusable. Otherwise `p_devig` is NULL.

- Raw implied probability from American odds: `-A / (-A + 100)` for a negative price, `100 / (A + 100)` for a positive one.
- Example: -150 / +130 gives raw 0.600 / 0.435 and de-vigged 0.580 / 0.420.
- Three-way sums over home, away and draw.

## Columns

Timestamps are naive UTC.

| column | type | unit / values | meaning |
|---|---|---|---|
| `game_id` | VARCHAR | NBA id | |
| `tipoff` | TIMESTAMP | UTC | our real scheduled tip |
| `market` | VARCHAR | vendor key | see Markets |
| `period` | VARCHAR | `game` / `h1` / `h2` | |
| `market_kind` | VARCHAR | `moneyline` / `moneyline_3way` / `spread` / `total` | |
| `book` | VARCHAR | vendor book key, or `consensus` | e.g. `pinnacle`, `draftkings`, `kalshi` |
| `book_type` | VARCHAR | `sportsbook` / `exchange` / `unknown` / `consensus` | by allow-list; `unknown` is never pooled |
| `side` | VARCHAR | `home` / `away` / `draw` / `over` / `under` | |
| `point` | DOUBLE | points | spread from this side's view (home -3.5, away +3.5); total line; NULL for moneylines |
| `pair_point` | DOUBLE | points | the point both sides share: the home spread (so the away +3.5 row has -3.5) or the total line; NULL for moneylines |
| `price_american` | INTEGER | American odds | as stored; NULL on consensus rows |
| `implied_prob_raw` | DOUBLE | 0-1 | vigged; on consensus rows the median across books |
| `p_devig` | DOUBLE | 0-1 | **the market's chance**, margin removed; NULL if the quote is not pairable |
| `devig_outcomes` | INTEGER | 2 or 3 | outcomes in the de-vig; NULL when `p_devig` is NULL |
| `snapshot_ts` | TIMESTAMP | UTC | **known-at**: when the quote reached us; consensus rows give the newest snapshot that went in |
| `snapshot_kind` | VARCHAR | `morning`, `t480`..`t5`, `close`, `ondemandN` | NULL on consensus rows |
| `last_update` | TIMESTAMP | UTC | the book's own stamp when the vendor gives one (else NULL) |
| `minutes_before_tip` | DOUBLE | minutes | `tipoff - snapshot_ts` |
| `is_latest` | BOOLEAN | | row of this (game, market, book)'s newest pre-tip snapshot; always true on consensus rows |
| `n_books` | INTEGER | count | consensus rows: books with every side at the consensus point; NULL on book rows |
| `few_books_pregame` | BOOLEAN | | true for every `h2` row |
| `unusable` | BOOLEAN | | the quote is not a real price |
| `unusable_reason` | VARCHAR | `polymarket_placeholder` / `partner_placeholder` | Polymarket prices beyond -1000 are no-bid placeholders (same floor as `prop_lines`); the other side(s) of the same book, snapshot and pairing are `partner_placeholder`, because without a live opposite side that price is not a two-sided market either. Neither is de-vigged or pooled. The -1000 floor would also flag a genuine Polymarket heavy-favourite moneyline; none was seen in season 2026. |
| `paired_through` | TIMESTAMP | UTC | the known-at cutoff used: `min(export made_at, tip)` |

## Manifest block `game_lines`

- `status`: `ok` / `absent` (no capture file) / `no_table` / `locked` (lock outlasted the retry) / `not_requested`
  (no `--odds-db`) / `disabled` (`--no-team-markets`) / `error:<Type>`. Only `ok` has rows.
- `n_rows`, `excluded_post_tip`, `excluded_after_made_at` (see Known-at rule).
- `unknown_books`: rows per book key on neither allow-list.
- `markets`: for each market, `{games, books (latest snapshot), consensus_games}`.

The stage can never fail the export. Any problem leaves the table empty and the status says why. The capture store is
opened **once** for both `prop_lines` and `game_lines`, so a lock affects both together (`lines.status` and
`game_lines.status` are both `locked`). The app-export swap guard, which checks `lines.status`, then covers both. A
`game_lines`-only failure (`error:<Type>`) is not yet guarded; the follow-up is in the build note.

## Which screens may show it

| screen | may show | must not show |
|---|---|---|
| Game page and slate card: "Market" row for who wins | consensus `h2h` `p_devig` (home/away), labelled "sportsbooks, de-vigged, n books, as of <snapshot_ts>"; next to it, our game model's win chance from `win_probs`, labelled as the model's and as not checked against results | any claim that our win number is checked (the negation "not checked against results" is the required label); any claim or hint that our number beats the market's (our tests say the market's was better: T235, T236, and a screen may say so) |
| Game page: spread, total, 1st half, 2nd half | price (`price_american`), point, and `p_devig`, labelled as the market's; per-book list from `is_latest` rows; exchanges in their own list | any model chance for these markets (there is none checked; the raw margin/total in `combo_<day>.json` stays hidden, DECISIONS 2026-11-30 and 2026-12-01) |
| 2nd-half anything | as above, plus "pre-game price, N books" with the real count (`few_books_pregame`, `n_books`) | an implication that this is the halftime market |
| Line history | `snapshot_ts` / `price_american` over book rows of one (game, market, book) | rows after tip (none exist) |

## For the app (`app/` is the app agent's)

`market_home` in `/api/games/{id}` is filled by `app/api/.../export_store.py` (today it is hard-coded to None). It is not
an export field, so the export does not change it. The app should read:

```sql
SELECT p_devig, n_books, snapshot_ts FROM game_lines
WHERE game_id = ? AND market = 'h2h' AND book = 'consensus' AND side = 'home'
```

and set `market_home = p_devig`, `market_name = 'Sportsbooks (consensus of <n_books>, de-vigged)'` and
`market_snapshot_utc = snapshot_ts`. If no row exists, keep None and "no market price in this export". Older exports
have no `game_lines` table; treat that as absent, never refuse.

## No-edge note

This table is for display and learning. The market beats our game-winner model (2025-26 replay, Brier 0.0064 worse
than Kalshi), and nothing here is a pick.
