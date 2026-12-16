# Ask Dynasty — direction and ideas

Captured 2026-12-16, after the review of commits `d83fd62`..`ac6b33a`. This is a
working document about where the chat should go, not a record of how it is built.
For setup, deployment and operating limits see [ask-dynasty.md](ask-dynasty.md).

## The goal

The dashboard has grown to seven tabs, 133 published measures and two seasons, and
digging anything out of it has become slow. Ask Dynasty exists to fix that: a
conversational way into the same data, in the broad spirit of ChatGPT or Claude,
so that finding a number does not require remembering which tab holds it.

That is a usability goal, not a novelty one. It should be judged on whether it is
genuinely the fastest way to answer a question about the dynasty.

## What already works and should not be rebuilt

These are settled. Changes to the chat should preserve them.

**The model never does arithmetic.** The planner turns a question into a typed
query, `assets/ask-data.js` executes that query locally against the published
season files, and the writer only narrates rows it was handed. Every number in an
answer comes from the same code that builds the site. The common alternative —
putting the data in the context and asking — would hallucinate totals. This design
structurally cannot.

**The year guard checks the model's claim against the source.** `assets/ask.js`
requires the planner to quote the exact text that specifies a time period, then
verifies that text actually appears in the question and looks like a time
expression before narrowing the seasons. This defends against silently invented
scope, which is a failure mode that is easy to miss entirely.

**Missing data stays missing.** `available` and `eligible` are reported
separately, partial coverage is labelled, and nothing substitutes a zero. The
writer prompt reinforces it. Verified end to end: asking for a dynasty-only field
across the national field returns 138 available, 3 eligible, no invented values.

**Cost fails toward off.** The Worker refuses to serve when `LIMITS` is unbound,
and the burst guard runs before the D1 write so rejected requests do not consume
quota.

## The core tension

The empty state says "Ask anything about the dynasty." ChatGPT can make that
promise because its domain is unbounded. Ask Dynasty's domain is large but
bounded, and it has a particular shape — filters, sorts, summaries, season
deltas, head-to-head — that a blank box does not reveal.

Commit `3312a1d` removed the suggested prompts. For a narrow tool those are not
training wheels; they are the map. Nobody guesses "how many teams had a tougher
schedule and fewer wins than Western Michigan in 2027" from an empty input, and
that question is the best single demonstration of what the planner can do. Both
of the products this is modelled on show suggestions on their empty state.

## Ideas, in priority order

### 1. An empty state that teaches the surface

Restore suggested prompts, chosen to span the query language rather than to look
impressive: one filtered count, one two-team comparison, one season-over-season
change, one player lookup, one methodology question. Rotate them against the
published seasons so they never name a year that is not available.

Cheapest change here, and the most informative — the questions people try next
will show which parts of the surface are discoverable and which are not.

### 2. Let the chat drive the dashboard

The biggest win, and the one that actually addresses "cumbersome".

Today the chat and the dashboard are parallel worlds: you ask, you read prose,
then you still click through tabs to see it. Instead, answers should link into
the view that displays them.

- A quadrant answer links to Schedules filtered to those games.
- A two-team comparison offers Quad Maps with both axes pre-set.
- A national leaderboard answer deep-links the National tab.

The chat becomes the index and the dashboard stays the thing that displays 138
rows well, which prose will never do. The routing already exists (`?season=`,
`?view=`), and Quad Maps is the best display surface in the project. The planner
already knows which `kind` a question is, so the mapping from result to view is
mostly mechanical.

### 3. For multi-row results, lead with the table

The writer is capped near 120 words with no Markdown. That is right for a single
fact and wrong for exploration. The rows are already computed and already sitting
in "Show data", collapsed.

Since the model is deliberately not allowed to compute, there is little reason to
have it narrate fifteen rows either. For multi-row answers, render the table and
let the sentence caption it. Keep the current shape for single facts.

### 4. Restate the interpretation in the answer

Wrong numbers are off the table; right numbers for the wrong question are not,
and that failure is invisible — fluent, specific and correctly calculated.

"Show data" is the only detector today and it is opt-in, so the people most
likely to be misled are the least likely to expand it. Have the writer open with
a clause naming the reading, not just the year: *"Sorting by INT% ascending
across 2026–27…"*. The prompt already says to state the year; this extends the
same move to the query, which is where the real ambiguity lives.

This becomes more important, not less, as the chat takes over from the dashboard.

### 5. Close the direction-of-goodness gap

The `vocabulary` string in `cloudflare/worker.js` hardcodes which direction is
better for roughly 42 core fields. The other 91 published measures reach the
planner only through the runtime `teamFields` catalog, which carries a display
name and nothing else. **25 of those are lower-is-better**, so a loose question
("who was best at X") can be sorted backwards and then narrated with complete
confidence and perfectly accurate arithmetic.

Emitting `higherBetter` into the `teamFields` catalog alongside the label closes
it in a few lines and costs nothing per call. It is the same class of problem as
the hand-maintained `lower` flags in `assets/views/quad-map.js`: a partial mirror
of `statMeta` that drifts as measures are added.

The affected keys, as of 2027:

```
ptsa deff torate pint pintrate sackstaken sacktakenrate ptsa2 tda yppa
pcompa pcpcta ptda ncaaa nfla ypcara rtda fda d3ca d3pcta d4ca d4pcta
rzsa rzpcta penypg
```

### 6. Run the JavaScript tests in CI

`tests/ask-dynasty.mjs` is built for exactly this — mock API traffic, a local
SQLite counter, no credentials — and nothing runs it automatically. The Python
layer has 101 tests gated on every push while the chat, the largest and most
logic-dense recent addition, has none that fire on their own. Adding a Node job
to `.github/workflows/validate.yml` is the cheapest insurance in the project.

## What will not close, and should not

The writer refuses causal claims, outside knowledge and speculation. So "why did
Eastern collapse in November" will never work, and that limitation is
load-bearing — it is part of why the numbers can be trusted.

The honest target is not "ChatGPT for the dynasty". It is the fastest path to any
number or comparison across the published seasons, plus the view that shows it.
That is a better tool than the one originally aimed at, and most of it is built.

## Smaller notes

- `/answer` trusts client-supplied `facts`, so a crafted request can make the bot
  assert anything. There is no third party to mislead, so this is self-deception
  only and not worth fixing.
- The `Origin` check is a spoofable header, not an access control. The D1 caps are
  what actually bound exposure.
- The typing animation replays an answer that already arrived whole. Harmless, and
  the only place the presentation claims something the system does not do.
