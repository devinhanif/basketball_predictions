# Roadmap: clear numbers, and a question box (started 2026-12-01)

Devin, 2026-12-01: make every prediction very clear and intuitive, make the parlay builder's output clean enough
that a local LLM can answer questions about it inside the app, and keep spend low. This file is the plan; each
phase lists what "done" means. Decisions go in DECISIONS.md as usual.

## The one design rule

**The LLM never makes a number.** It chooses a question template, the app's own read-only API answers it, and
the LLM puts that answer into words. A checker refuses any reply that contains a number not present in the API
response. Consequences:

- Every display lock (calibrated-only, LINE_CAL_LIVE, the market lens, the betting switch) carries over for
  free, because the LLM sees exactly what the screens see and nothing else.
- A small local model is enough: it phrases answers; it does not reason about basketball.
- A wrong number is caught by code, not by trusting the model.

## Phase 1: one honest source per number

| Step | Done when | State 12-01 |
|---|---|---|
| 1a App stack (UI pass, alt lines, Play 20 nights, fix rounds) | adversary block lifted, Devin's phone check, merged (app/ only) | fix rounds done to 9572d461; live-card hide in progress; phone check pending |
| 1b 4a calibration pairing | oracle IDENTICAL, merged | merged caf0d942 |
| 1c LINE_CAL_LIVE look | run the morning after D, holdout row first, Devin's go | waiting for D (>= 200 games) |
| 1d If TRANSPORTS: Pinnacle line_cal wiring (rule s9) | review, oracle, Devin's go | not started |
| 1e Whole-distribution recalibration (one forecast feeds every screen) | rule frozen before any fit; fit after 1c; forward-scored | draft in progress (agent/modeler-dist-recal) |

## Phase 2: a facts layer

A tidy, documented layer over the nightly export, owned by app/ (read-only, so it is off the live path and needs
no oracle).

- `facts_props`: one row per (game, player, stat) with the line, the book and when it was posted; the checked
  chance OR null plus a plain reason; range bands; chance to play; projected minutes; known-at time; source tags.
- `facts_slip`: what the parlay builder returns for a slip: the legs, the joint chance, the chance if the legs
  were independent, the chance counting a DNP, and the assumptions in words.
- `facts_games`: the tip time, status, win chance where checked, and game scripts with their own chance.
- A data dictionary written for a stranger (docs/contracts/facts_v1.md), plus a test that fails when the export
  and the dictionary drift apart.
- Endpoints: GET only, through the same lens and lock code as the screens.

Done when: every number on every screen can be traced to exactly one facts row, and the dictionary test passes.

## Phase 3: the question box (local, on the Mac)

- **Hardware:** this Mac has 8 GB of memory (A18 Pro). A 7-8B model at 4-bit uses about 5 GB and would compete
  with the nightly jobs (replay peaks above 1.1 GB, and DuckDB more). Plan: a 3-4B-class instruct model with
  tool calling, run through Ollama or llama.cpp, loaded only on demand and unloaded after idle. The exact model
  is chosen by the test set below, not from memory.
- **About 15 question templates to start:**
  - "why is X's chance N%"
  - "what changes if Y sits"
  - "explain this slip"
  - "what does the range mean"
  - "how has X done this season" (a count only, per the LINE_CAL_LIVE lock)
  - "which game scripts are likely tonight"
- **The guard:** every number in a reply must appear in the tool output. Replies that recommend a bet are
  refused, using the app's existing wording rules (UX_PLAYBOOK).
- **The test set:** 50 fixed questions with answers taken from one night's export. The bar, written down before
  the first run: 100% of the numbers correct, 0 bet recommendations, and a median answer under 10 s on this Mac.
  This is a product gate, not a model claim.
- **Reach:** on the Mac, through the same private link as the stage app. Public access would mean server cost
  and is Devin's decision.

## Spend

- Most of the cost is agent rounds, not models. So: one adversary review per phase, not per commit; checks that
  run on their own (the visual gate, the no-raw-chance tests, the dictionary test, the 50-question set); full
  finding lists handed to builders up front.
- The local LLM costs nothing per question. The facts layer is a DuckDB view. There is nothing new to host.

## Needs from Devin

- Phone check of the stage app, then the merge go (1a).
- The list of app changes that make it "way cooler" (queued into 1a or straight after the merge).
- Install Ollama when Phase 3 starts (a terminal command will be given).
- The go for the LINE_CAL_LIVE look when D lands (1c).
