# Saved run comparison

**Status: Implemented.** This increment compares existing local runs; it does not schedule model
requests or implement the proposed comparison export format in [result JSON](result-format.md).

Compare multiple runs of the same examination to find recurring errors and varying outcomes.
Different models, administration settings, and question subsets may appear together. Preserve those
differences as context, without treating the display as a controlled experiment or a model ranking.

## Selecting runs

Opening `/results/compare` without `run` query parameters shows a dedicated selection page, reached
through **Compare runs** in the header navigation. Run history retains its original inspection cards
with no selection checkboxes or comparison button. An examination dropdown lists only examinations
represented by readable runs, identified internally by ID, version, and format. Show only the exam
title; append the version only when multiple entries have the same title. Do not display exam IDs.
The first examination in title order is selected initially. Changing examinations clears the run
selection. The filtered list shows runs newest first, with model, score, question count, mode, date,
and status. Checkboxes add runs to a numbered **Comparison order** list. Drag anywhere on a card
except its X button with a mouse, pen, or touch to set column order; a line previews the drop
location, and dragging near the viewport edges scrolls the page. Keep the drag symbol beside the Run
label, without visible instructions below the section heading. The label also supports Up/Down and
Home/End keys, with screen-reader instructions. Escape or a cancelled pointer gesture leaves the
order unchanged. An X button at the right of each Run heading removes that run and clears its
checkbox. New selections append to the list. **Compare selected** shows the selected count. Require
at least two readable, settled runs. Allow more than two, including completed subsets and failed,
cancelled, or interrupted runs. Pending and active runs are outside this first increment. Preserve
the arranged order as column order and label columns Run 1, Run 2, and so on, with each run's model,
date, and link available in its header. Repeated runs of the same model remain separate columns.

Disable selection for pending, active, saving, and settling runs. If fewer than two runs are
available for the chosen examination, explain that more settled runs are needed. Keep examinations
with just one run selectable. Identify unreadable files without silently treating them as selectable
results. The **Choose runs** link on a comparison returns to the selection page. No polling or model
calls are performed while choosing runs.

The dropdown groups by recorded identity, not title alone; full compatibility is still checked when
opening a comparison. Validate examination compatibility before displaying results. Require the same
examination ID, content version, format, and parsed examination definition. Compare values without
treating JSON whitespace or object-property order as content differences; preserve array order and
exact string values. Matching names, versions, or question IDs alone is insufficient. Changed
definitions should produce an explanation, without repairing or merging historical evidence. This
conservative first version also requires matching metadata, including categories.

Require the same recorded grader version and grading limits/defaults, so per-question outcomes use
the same grading implementation. Model identity, generation parameters, timeout, prompt version,
conversation mode, SKIP setting, selection, question order, and choice presentation may differ. Show
recorded differences rather than blocking these comparisons. A matching request configuration does
not establish matching server defaults, hardware, or actual model identity.

## Page layout

Place the examination title above a compact run overview and then the question grid. Do not put a
large configuration block ahead of the outcomes. Each run overview shows its model/date, completion
state, actual question count, final or partial score, elapsed time, and token totals. Keep missing
measurements unavailable and incomplete totals identified. Keep each run's own score denominator; a
60-question score is not a score out of 100. Do not rank runs by raw points or combine different
question sets into one overall score.

Show conversation mode and SKIP policy in the overview. Leave detailed configuration in the linked
source runs rather than displaying a comparison configuration JSON block. Distinguish differing
realized question sequences and choice mappings even when both runs requested the same shuffle
settings. Differences are factual context, not errors.

Above the question grid, provide an always-visible **Results by Category** heading and table with
categories as rows and runs as columns in the same order as the question grid. Each cell shows
correct/graded counts for that run and category. Graded includes correct, incorrect, and skipped
outcomes; omitted and ungraded cells do not contribute. Use a dash with the accessible label **No
graded results** when the denominator is zero. Color the entire fraction green when correct equals
graded and yellow otherwise; leave no-grade dashes muted. These are question counts, not weighted
points. Preserve each run's own denominator rather than restricting the table to shared questions.
Explain the denominator briefly. Category totals cover the full selected runs and remain unchanged
by question-pattern filters. Use the existing category order, with Uncategorized last and empty
categories omitted. The compact table wraps within the page width without a nested scroll box.

The following grids are an illustrative layout with invented IDs and outcomes, not benchmark
evidence. Category headings separate the groups; symbols use the colors specified below.

**Fractions**

| Question | Run 1 | Run 2 | Run 3 | Run 4 |
| -------- | ----- | ----- | ----- | ----- |
| Q1       | ×     | ×     | ×     | ×     |
| Q2       | ×     | ×     | ×     |       |
| Q3       | ×     | ×     | ✓     | ✓     |

**Geometry**

| Question | Run 1 | Run 2 | Run 3 | Run 4 |
| -------- | ----- | ----- | ----- | ----- |
| Q4       | ✓     | ✓     | ○     | ×     |
| Q5       | ✓     | ✓     | ✓     |       |

Rows cover the union of questions included in the selected runs. Match exact question IDs within the
verified examination definition. Do not align by request position, wording similarity, or
multiple-choice letter. Questions absent from every selected run need no row.

Use symbols instead of visible outcome words in the grid cells, with the existing outcome colors:

| State        | Visible cell  | Color           |
| ------------ | ------------- | --------------- |
| Correct      | ✓ check mark  | Green           |
| Incorrect    | × cross       | Existing yellow |
| Skipped      | ○ open circle | Blue            |
| Not included | Blank         | None            |
| Ungraded     | Blank         | None            |

Correct, incorrect, and skipped represent recorded graded outcomes. Not included means this question
was omitted from the run's prepared selection. Ungraded means it was included but has no recorded
grade; a partial response or failed request remains ungraded in the evidence. The grid displays both
states as blank with the accessible label `No result`. Do not show an Ungraded legend entry or
separate marker; use `Blank: no result` for both. Retain the distinction in recorded data.

Include a compact legend and accessible state labels for every cell, including visually blank cells.
Do not rely on color alone or require hovering to understand a state.

Neither absent state counts as incorrect, skipped, or zero points. A valid SKIP is a graded outcome;
its tentative guess does not become a correct or incorrect answer in the comparison.

The table grows to its full height and scrolls with the page, without a separate scroll box in
either direction. Use a full-width fixed table layout, a compact question-ID column, evenly shared
run columns, short wrapping headers, and small centered outcome symbols. Expanded details occupy the
full table width with wrapping text. Run summaries wrap into two compact columns on mobile instead
of scrolling horizontally. Support keyboard access to controls and details and visible focus.

## Reviewing patterns and responses

Always group questions beneath category headings in the exam's recorded category order. Within each
category, list question IDs alphabetically using a deterministic, case-sensitive lexicographic order
of the exact IDs (JavaScript string order, not locale-dependent or numeric sorting). Unassigned
questions appear under Uncategorized after the authored categories, in the same ID order. There is
no sort dropdown or optional grouping mode. Preserve each run's exact ask positions in its evidence;
the comparison's fixed display order does not change administration order.

Provide a question-pattern selector:

- **All questions.**
- **Always correct:** at least two graded outcomes and every graded outcome is correct. Not-included
  and ungraded cells are excluded; a skipped outcome does not qualify as correct.
- **Any incorrect:** at least one selected run has a recorded incorrect outcome. This includes
  questions that every graded run answered incorrectly and questions with only one graded outcome
  when that outcome is incorrect. Skipped, not-included, and ungraded cells do not count as
  incorrect.
- **Always incorrect:** at least two graded outcomes and every graded outcome is incorrect.
  Not-included and ungraded cells are excluded.

Do not show an Incorrect / graded summary column. Pattern calculations still use recorded graded
outcomes (correct, incorrect, and skipped), excluding omitted and ungraded cells. Patterns describe
the selected runs, not a model's permanent capabilities. Different models and conditions remain
visible when interpreting repeated failures.

Clicking anywhere on a question's outcome row toggles its details. The question ID remains a native
button for keyboard activation with Enter or Space and reports its expanded state. Detail content
does not toggle its parent row when interacted with. Details slide and fade open or closed over 240
milliseconds, with immediate transitions for reduced-motion preferences. Closing immediately makes
detail controls inert and hides them from assistive technology. Filtering preserves each row's open
state without waiting on animation timers. Expanded details start with numbered reference links when
the question uses shared resources. Each link opens its recorded text in a reusable modal, with
preserved paragraph/poetry line breaks, a visible Close button, and Escape dismissal. The modal and
backdrop fade in and out over 180 milliseconds, or appear and close immediately with reduced motion
enabled. Closing returns focus to the link. Multiple references retain their question-defined order;
questions without resources have no reference links. Passages are not repeated inline in each
question. The same reference presentation is used in single-run review. Other details contain the
question wording, question-specific instructions when present, an inline `Correct answer: ...` line
(or `Accepted pattern: ...` for pattern rules), and one `Run N: ...` response line. Omitted
questions and missing/empty responses leave that response line blank; the grid shows no-result cells
as blank. Color response text to match its outcome symbol: green for correct, yellow for incorrect,
blue for skipped, and muted gray for ungraded. Keep the run labels neutral. Preserve response
whitespace and wrap long or multiline replies.

For multiple-choice questions, list options once in the examination's original order with explicit
labels A, B, ..., Z, AA, and so on. These are reference labels, not a claim about any run's
presentation. Resolve a graded letter response against that run's recorded choice mapping, then
match the selected option text to the displayed list and show its reference label. Use the recorded
grading input, including the grader's existing trimming and case handling; do not infer selections
from prose or unknown labels. Resolve valid tentative choice guesses in the same way but retain
`SKIP (reference label)` so a guess is never presented as a committed answer. Plain SKIP,
invalid/unrecognized responses, and ungraded response text stay literal. The correct-answer line
uses the correct option's reference label. Non-choice answers and responses retain their existing
presentation.

Do not repeat outcomes, ask positions, resource lists, grading disclosures, or evidence links inside
the expanded comparison details. The run links in column headers and the overview still open the
full source record, including original response letters, actual choice mappings, referenced
material, grading, and exact evidence. Choice relabeling is display-only; never change saved
replies, reinterpret patterns, or regrade anything.

Filtering preserves the fixed category/ID order and expanded details, and never changes the saved
run or its summary. Hide category headings with no visible questions. Empty pattern selections have
a clear empty-state message.

## Scope and verification

`/results/compare?run=<id>&run=<id>` preserves selected run order in the URL. The page reads
`GET /api/runs/compare` with the same repeated `run` query parameters. The endpoint uses the
existing local run-access restrictions. Invalid selection syntax returns 400, unavailable runs
return 404, and duplicate, unsettled, or incompatible selections return 409. The comparison payload
includes one examination definition, run summaries and conditions, category rows with per-run
`summaries` containing `correct` and `graded` counts, and per-cell response and grading details. It
does not duplicate full request/response bodies; those remain in the source runs.

This is a read-only view of local evidence. No inference calls, imports, automatic repeat runs,
comparison scheduling, aggregate benchmark score, new comparison export, or persistent comparison
record is included. Missing/deleted/unreadable selected runs must produce a clear error rather than
silently dropping a column. Reloading reads current local records; no polling is needed for settled
runs.

Verify at least four runs, including a smaller subset, changed administration settings, skipped
answers, and stopped runs. Check the row union, exact ID alignment, per-cell absence states,
denominators, fixed category/ID order, all pattern filters, and unchanged source records. Verify
colored symbols, accessible labels, and blank omitted/ungraded cells with no Ungraded legend.
Exercise different question and choice orders, repeated model names, metadata-safe text rendering,
and incompatible exam/grading rejection. Check the mobile grid, keyboard navigation, and expanded
response evidence manually, following the project's existing verification boundary.

This exploratory view follows the disclosure principles in [methodology](methodology.md). Controlled
benchmark comparisons still need a planned protocol and matched conditions where appropriate.

## Question request errors

Show errored outcomes with `!`, labeled Errored (not graded), and offer an Any error filter. Errors
do not count as correct, incorrect, skipped, or graded. Category cells retain correct/graded counts
and additionally show their error count when nonzero. Run overviews show points earned, incomplete
grading, graded/planned count, and error count. Completed execution with errors is labeled
**Completed with errors**. Differences in `questionErrorPolicy` are reported; absent legacy policies
mean `stop`. Comparisons never regrade or repair historical results.
