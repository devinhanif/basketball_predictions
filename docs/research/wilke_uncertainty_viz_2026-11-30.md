# Wilke, Fundamentals of Data Visualization, ch. 16 "Visualizing uncertainty" (reading log, 2026-11-30)

Source: Claus O. Wilke, *Fundamentals of Data Visualization* (O'Reilly, 2019), free online:
https://clauswilke.com/dataviz/visualizing-uncertainty.html . Pasted by Devin 2026-11-30 as the first item of his study list.
Kind: design guidance (perception research summarised by a practitioner), not a model claim. Verdict: **PURSUE (UI rules)**;
nothing here touches a model, a holdout or a scoring rule.

## The claims, in our words

1. **People read a drawn point as exact.** Any chance, line or average we draw will be taken as precise unless the display
   says otherwise.
2. **Frequencies beat percentages for a lay reader.** "About 4 in 10" or a grid of 10 squares with 4 filled is understood
   better than "40%" or a bar at 40%. People count discrete things well and judge areas badly.
3. **Quantile dotplots** (Kay et al. 2016): cut a distribution into equal-chance pieces and draw each as a dot, stacked.
   Use few dots (10 to 20); with 50 the eye sees a smear again. Trading a little precision for a correct reading is worth it
   for a lay audience.
4. **Always say what an interval is.** SD, SE, 80% and 95% intervals look alike and mean different things. An unlabelled
   range gets read as min/max or as "can't fall outside" (*deterministic construal error*). Graded bands (inner darker,
   outer lighter) reduce that error.
5. **Standard deviation is not standard error.** SD = how much single outcomes vary; SE = how precisely an average is known.
   They shrink differently with sample size.
6. **Do not judge a difference by eye from two overlapping bars.** Show the difference and its interval directly.
7. **Hypothetical outcome plots (HOPs, Hullman et al. 2015):** animate through equally likely outcomes, one at a time.
   Avoids the "it's a fixed range" error. Hard switches or fast fades read better than smooth morphs (Kale et al. 2018).
   The outcomes shown must be representative (check the shown share matches the true chance).
8. Fuzzy confidence strips and full density curves look honest but are hard to read precisely.

## Credibility

Textbook synthesis of peer-reviewed perception studies (Kay 2016, Hullman 2015, Kale 2018). Lab studies on general
audiences, not sports bettors; effects are about reading accuracy, not decisions or money. Strong enough to set display
defaults; not evidence that any display changes betting outcomes.

## What we already do (checked on the stage build, 11-30 export)

- Frequency framing for win chances: "Hornets win about 7 times in 10". Matches claim 2.
- The props range is labelled: "half of his nights land between 26 and 37". Matches claim 4.
- Slip check prints "± 0.01%, 2 se": that is the *simulation's* standard error, which a reader takes as the uncertainty of
  the chance (claims 4 and 5). Already item 7 of the 11-30 UI pass (Analyst only, never presented as uncertainty).

## What it changes

- **Correction to Claude's own 11-30 review item 3:** "31 pts · usually 26–37" drops the label. Keep the meaning:
  "31 pts · half his nights 26–37" (or "8 in 10 nights 22–40" when we show the wider band).
- Range popover (11-30 item A): a 10- or 20-dot quantile dotplot of the stat, built from the quantiles the export already
  carries, with the line drawn through it and the dots past the line filled: "over 22.5 = 9 of 20 nights". This is claim 2
  and 3 together and directly answers "what does 49% mean?".
- Before/after script bars: fine as drawn (one leg, two values); never ask the reader to compare two legs by overlap.
- Motion: the script bars sliding from tonight's tick to the script value is a transition, not a HOP; acceptable.
  A future "play 10 games" HOP on the combo screen (hard switches, verified representative) is an idea, PARKED until Devin asks.

Rules extracted to `docs/UX_PLAYBOOK.md` (U1-U6).
