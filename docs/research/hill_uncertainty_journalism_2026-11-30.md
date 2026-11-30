# Hill, "Visualizing Uncertainty: Developing an Experiential Language for Uncertainty in Data Journalism" (reading log, 2026-11-30)

Source: Mac Hill, design master's thesis (research through design), ~2018, 72 pages. PDF supplied by Devin as material on
FiveThirtyEight 2016 and the NYT needle (kept in git-ignored `data/library/uncertainty-viz/`). Read: abstract and intro
(pp. 4-8) and the principles (pp. 57-58), text only. Not read: theory (9-21), the 16 prototype studies (22-56),
appendices. Verdict: **IDEAS ONLY**. No playbook rule rests on this source: the prototypes were never tested on users
(the author lists usability testing as future work and disclaims statistical expertise).

## What it says about 538 and the needle

- **538, 2016:** the forecast was shown as percentages and odds; readers took Clinton's lead as near-certain. Silver's own
  post-mortem: "a failure to appreciate uncertainty". The lesson for us is about *reading*, not the model: a 71% chance
  loses about 3 times in 10, and a percentage alone does not make people feel that.
- **The NYT needle, 2016:** a jittering gauge that put the forecast's uncertainty into motion. An object of "obsession and
  derision" (hashtags, memes). Motion made the uncertainty felt; it also made people anxious.

## Principles (untested), and how each lands here

| Principle | Here |
|---|---|
| Motion can stand for uncertainty (back-and-forth = indecision) | Fits the HOP plan, but the needle shows the cost: motion makes people anxious and keeps them watching. Supports the "no slot machine" guard on Play 20 nights (no sound, no flashing, exact number on screen, pause). |
| Blur as a static metaphor for uncertainty | Conflicts with Wilke §16.2 (fading bands are hard to read precisely). Not adopted. |
| Familiar contexts and metaphors (scales, dashboards) | Supports frequency framing in basketball terms ("10 of 20 nights like tonight") and the four game scripts as stories a fan already knows. |
| User control over the analysis (sliders, step-by-step, rollovers) | We already do this with the script switch and tap-to-see-range; the line slider stays display-locked. |
| Part-to-whole groupings beat percentages for non-experts | Same direction as Kay 2016's dots, which is the tested version. |

## One concrete change it suggests (for Devin's phone test, not built)

Win chances near 70% should also say the other side once, plainly: "Hornets win about 7 times in 10. Wizards still win
about 3 in 10." That targets the 538 misreading without adding a chart. Proposed; it is not a playbook rule until we test it.
