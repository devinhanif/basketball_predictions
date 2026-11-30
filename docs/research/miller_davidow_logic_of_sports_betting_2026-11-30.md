# Miller & Davidow, *The Logic of Sports Betting* (2019) (reading log, 2026-11-30)

Source: Ed Miller and Matthew Davidow, *The Logic of Sports Betting*, self-published 2019 (copyrighted; PDF supplied by
Devin, kept in git-ignored `data/library/markets/`, never committed). Read, text only, chosen by Devin from a proposed
list: Parlays, Props, Taking Advantage of Parlays, Market Agreement and Resistance, Strong vs Weak Markets, How Do I Know
If I'm Winning, and the first half of Beating The Odds. Extracted but only skimmed: Break-even Percentages, Betting The
Best Price, Related Markets (basics the project already implements: de-vig, fees, best price, push rates).
Kind: practitioner's book from professional bettors (Miller: poker author, sports bettor), 2019, US sportsbooks, mostly
NFL/MLB examples. Not peer-reviewed; claims are experience and arithmetic, not studies. Verdict: **PURSUE (framing and
two checks)**; no model claim, no rule change (frozen rules stay frozen).

## The claims, in our words

1. **Every winning bet has a reason:** you know something the price doesn't (injury, lineup, a stale line), or you use
   the same information better. "I downloaded data and ran a regression" is probably self-deception.
2. **Attack weak markets, respect strong ones.** Strong: several market makers, high limits, lots of data, low hold,
   frequent line moves (NBA sides and totals). Weak: no market maker, low limits, rare moves (NBA player props, in 2019).
3. **Props are stale-price markets.** Openers are set off the main line and rarely updated; news that barely moves the
   main market can move a prop a lot. The authors expected prop markets to get much stronger as volume grew.
4. **Parlays don't hold more; they bet more.** A fair (true-odds) parlay is the same bet repeated with winnings rolled
   over: a 3-leg parlay of 50-50 legs is ~2.9x the money in action, at the same hold per dollar. A parlay is worse only
   when the book short-pays (fewer than true odds) or the legs are anti-correlated. With no edge, more volume = more loss.
5. **Correlated legs are where parlays are mispriced:** the payout assumes independence; same-game legs are not
   independent. Positive correlation helps the bettor if the book prices legs as independent; anti-correlation (both
   sides of a teaser) is "the single worst bet people regularly make".
6. **Market agreement:** if the line moves your way after you bet, smart money agreed. Average **closing line value of at
   least half the hold over hundreds of bets** is a strong sign of a winning process. Bet more into resistance? No:
   resistance means you're missing something.
7. **CLV only means something in a liquid market.** A thin market that doesn't move tells you nothing; it may not move on
   action at all.
8. **The short term is longer than you think;** a record is not definitive even after ~1,000 bets.
9. One hidden error (an injury you missed) wipes out the edge of four good bets at -110; the hold leaves no margin.
10. The authors say paper-tracking "is not the same as betting".

## Prior evidence here

- Claim 1 is our "information beats architecture" lesson, from the other side of the counter: every win here was
  information before tip (official injury report, T-30 lineups), every architecture-only idea lost or tied.
- Claim 2: the market beats us on game winners (2025-26 replay, Brier 0.0064 worse than Kalshi); props are "the only
  plausible edge, probably small". Since 2019, prop markets have grown, as the authors predicted.
- Claim 3 is the thesis behind the T-30 lineup work and LATE_REPORT_FORWARD; our bet would be the stale prop after news.
- Claim 4 and 5 are exactly what the slip check and the copula engine show: legs from one player move together.
- Claim 6: JARVIS paper book at BEST_PRICE_FORWARD drafting: CLV -0.88c [-1.43, -0.52], n 128 (DECISIONS / prereg
  section 12): resistance, not agreement. By the book's rule: stop and find out why, not stake up.

## Two checks it raises (recorded, not chased; Devin's call)

- **CLV on thin Kalshi props (claim 7).** Several of our frozen rules and the JARVIS weight step read mean CLV. On a prop
  that barely trades, a closing price that didn't move is weak evidence either way. The question to ask, as a NEW rule
  if ever: does CLV on Kalshi props predict settled results at all (by liquidity bucket)? Frozen rules are not touched.
- **Paper vs real (claim 10).** Our paper log cannot measure fills, limits or price impact. That is a known limit of
  "keep your money until the log proves skill", not a reason to bet; worth one line in the forward report's caveats.

## What it means for the app

- Slip check, Simple mode: explain a parlay as "your winnings ride on the next leg", with the volume line ("a 3-leg slip
  puts about 3x your stake in action") and that correlation is the only way legs "help each other". Fits U10 and the
  queued Play 20 nights.
- Explore/Market side: say plainly that NBA game lines are a strong market (we lose to it) and props are where an edge
  could exist, so the app's "keep your money" is not modesty but the evidence.
