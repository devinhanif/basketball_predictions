# Kay, Kola, Hullman, Munson, "When (ish) is my bus?" CHI 2016 (reading log, 2026-11-30)

Source: Matthew Kay, Tara Kola, Jessica Hullman, Sean Munson, *When (ish) is My Bus? User-centered Visualizations of
Uncertainty in Everyday, Mobile Predictive Systems*, CHI 2016, doi:10.1145/2858036.2858558. Data and code:
github.com/mjskay/when-ish-is-my-bus. PDF supplied by Devin (kept in git-ignored `data/library/uncertainty-viz/`).
Kind: user study on reading probabilities from small-screen charts. Verdict: **PURSUE (UI rules U3, U8, U9)**.

## The claims, in our words

1. **Users want both:** a glanceable single number and the uncertainty around it. A number alone conveys false precision;
   uncertainty alone is too slow to read.
2. **Put the number on the distribution.** A point estimate placed away from its uncertainty display (their rejected
   design: the number at the right edge of the row) lets people ignore the uncertainty. Make looking at one mean looking
   at the other.
3. **Quantile dotplots:** draw a distribution as N dots, each an equal slice of chance (evenly spaced quantiles, not
   random draws, so the picture is the same every time). Chance of a range = dots in it / N.
4. **20 dots, not 100.** With 20 dots people's estimates had a standard deviation of about 11 percentage points at
   p = 0.5, versus about 13 for a density curve (ratio ~1.15x, 95% credible interval about 1.04 to 1.26). 100 dots were
   no better than the density curve: too many to count, so people read the area. A 50-stripe plot was worst (SD ~16).
   The mechanism is *subitizing*: groups of up to about 5 are recognised without counting, so columns should stay short.
5. **People were more confident with 20 dots** (81/100 vs 73) and their confidence tracked their accuracy, which it did
   not for the other charts.
6. **But density curves looked nicer** (appeal 66 vs 43 out of 100); ease of use was similar (~60) except stripes.
7. **Mark regions on the axis** (for buses: departed / now / on the way) and the chance of each region can be read
   straight off the dots, "for free".
8. Shared axes across rows make rows comparable; per-row axes make different spreads look alike.
9. A minority did not want uncertainty at all, some because it makes them responsible for the decision.
10. Slight over-estimation on right-skewed distributions.

## Credibility

CHI 2016, peer-reviewed. n = 541 after exclusions (320 bus-timeline, 221 route-timeline), 71% male, 90% existing users of
the app; within-subject (each saw all four charts), randomised order, Bayesian beta regression with priors from an
earlier study (results said to hold with default priors). Lab survey on hypothetical decisions, not field behaviour;
the effect is modest (1.15x). Transit times are continuous and right-skewed; our stats are integer counts, which makes
dotplots a *better* fit (dots stack on whole numbers).

## What it means here

- **Range popover (UI pass item A):** a 20-dot quantile dotplot of the stat, the posted line drawn on it, dots past the
  line filled: "over 22.5 in 10 of 20 nights like tonight". The 49% sits beside the line mark, not at the row's edge.
  The filled count must equal round(20 x the displayed calibrated chance); if the model's distribution disagrees with
  the calibrated chance by more than one dot, no dotplot (never show two answers). Sent to the app agent 2026-11-30.
- **Props rows:** today the % sits alone at the right edge, Kay's rejected layout. Acceptable in a glance list only
  because the dotplot is one tap away; flag for Devin's phone test, do not redesign the list now.
- **Four-script strip on the player card:** a shared 30-70% axis across the four bars (claim 8), already the brief.
- **Their "risk slider"** (move the line, see the chance) maps to our alt lines, which are display-locked to main lines
  only (the calibrated ladder is flat off the posted line). PARKED until a ladder calibration passes.
- **Appeal gap:** the dots must be styled well (section colour, square dots in the terminal look) or the newcomer
  persona will find them ugly; judge on Devin's phone.
- **Claim 9 fits "keep your money":** uncertainty also protects people from treating our number as an instruction.
