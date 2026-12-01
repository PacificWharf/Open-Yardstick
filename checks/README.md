# Code checks

This directory contains automated checks for Open Yardstick's core logic. Examination materials,
including the smoke examination, live in [`tests/`](../tests/); they are inputs to the application,
not executable code tests.

## Running checks

From the repository root, run:

```sh
npm test
```

Node's built-in test runner prints named groups and individual outcomes, followed by a coverage
report. No Jest or additional test dependencies are required. The command fails if a check fails or
coverage falls below any required threshold.

## Coverage policy and scope

Coverage includes `src/examinations.js`, `src/preparation.js`, `src/runner.js`, `src/run-summary.js`,
and all JavaScript modules under
`src/formats/` and `src/endpoints/`, including grading helpers, prompts, pattern workers, and
endpoint request/evidence handling. Require **100% lines, branches, and functions** in this scope;
`npm test` exits unsuccessfully if any threshold is missed. `checks/coverage-scope.test.js` imports
every module in that scope so a new, otherwise unimported module cannot silently disappear from the
report. It is coverage setup, not a behavioral test. No coverage-ignore annotations are used. The
coverage feature is currently enabled with Node's experimental coverage flag.

The current behavioral checks cover parsing, format dispatch, definition validation, resources,
answer-key constraints, scoring configuration, and summary totals. Grading checks cover supplied
answers, exact numeric comparisons, choice mappings, SKIP diagnostics, pattern workers, and
processing failures. Preparation and prompt checks cover selection validation, bounded native
Fisher-Yates draws, immutable plans, exact template examples, private-field exclusion, raw history
preservation, and grading against prepared choices in all four conversation/choice conditions. They
use the smoke examination and small original definitions, including malformed inputs and numeric
boundaries. Coverage demonstrates execution, not correctness by itself; assertions must verify the
documented outcomes.

Endpoint checks use an ephemeral loopback HTTP stub with supplied responses and deliberate failures.
They never contact a configured real model. Checks cover request validation, response
classification, nullable usage, timeout/cancellation, partial bodies, redirect rejection, and
credential handling, plus the prepared smoke flow with supplied replies. This is client-side adapter
verification; application Express routes remain manually checked.

Browser JavaScript, Express routes, server startup, and filesystem library discovery remain outside
the automated coverage scope and are checked manually. Verify the complete loading, administration,
and result-inspection flows before relying on model comparisons.

Runner checks cover pending/running/terminal states, isolated histories, scoring, failed and
cancelled partial results, and cancellation winning against late responses or pending grades. All
four conversation/choice combinations run through the real adapter and a controlled local server.
Summary checks cover rate denominators, measurement coverage, phase totals, and numeric overflow.

## Organization

- `examinations.test.js` checks parsing, format dispatch, and examination summaries.
- `preparation.test.js` checks selection, ordering, snapshots, plans, and supplied-answer
  integration.
- `formats/standard-1.test.js` checks the `standard-1` definition contract, grouped by rule area.
- `formats/standard-1-grading.test.js` checks answer grading and supplied-answer smoke totals.
- `formats/standard-1-pattern.test.js` checks worker lifecycle handling and deadline behavior.
- `formats/standard-1-prompts.test.js` checks exact message content and conversation assembly.
- `endpoints/chat-completions.test.js` checks the adapter, evidence handling, and local stub flow.
- `runner.test.js` checks single-run execution, preflight, cancellation, and adapter integration.
- `run-summary.test.js` checks scoring summaries and measurement aggregation.
- `coverage-scope.test.js` is coverage setup. It imports every module in the configured core scope
  so an otherwise unimported module cannot disappear from the coverage report. It does not call
  those modules' functions or replace behavioral checks. It runs as an ordinary discovered test
  file; it does not need to run before the other files.

## Adding checks

Use files named `*.test.js` and mirror the relevant source responsibility. Put checks for a new
format in `formats/` and name its top-level group with the exact format identifier. Keep grading
checks grouped under their owning format as well.

Use descriptive groups and test names that explain the expected behavior. Cover accepted inputs,
rejections, and boundaries with assertions against documented outcomes. Use the smoke examination
where appropriate and small original fixtures for focused cases. Keep code checks separate from real
model requests.

When the core coverage scope changes, keep the include patterns in `package.json` and module
discovery in `coverage-scope.test.js` aligned with the policy in this guide.
