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

Coverage includes `src/examinations.js`, `src/preparation.js`, `src/resources.js`, `src/runner.js`,
`src/run-summary.js`, `src/comparison.js`, `src/batches.js`, and all JavaScript modules under
`src/formats/`, `src/endpoints/`, and `src/history/`, including grading helpers, prompts, pattern
workers, and endpoint request/evidence handling. Require **100% lines, branches, and functions** in
this scope; `npm test` exits unsuccessfully if any threshold is missed.
`checks/coverage-scope.test.js` imports every module in that scope so a new, otherwise unimported
module cannot silently disappear from the report. It is coverage setup, not a behavioral test. No
coverage-ignore annotations are used. The coverage feature is currently enabled with Node's
experimental coverage flag.

The current behavioral checks cover parsing, format dispatch, definition validation, metadata,
resources, answer-key constraints, scoring configuration, and summary totals. Grading checks cover
supplied answers, exact numeric comparisons, choice mappings, SKIP diagnostics, pattern workers, and
processing failures. Preparation and prompt checks cover selection validation, bounded native
Fisher-Yates draws, immutable plans, exact template examples, private-field exclusion, raw history
preservation, and grading against prepared choices in all four conversation/choice conditions. They
use the smoke examination and small original definitions, including malformed inputs and numeric
boundaries. Coverage demonstrates execution, not correctness by itself; assertions must verify the
documented outcomes.

Metadata checks cover optional language tags, authorship, structured reference URLs and notes,
limitations, and exclusive categories. Exercise unknown keys, null/empty/invalid values,
unknown/duplicate question assignments, normalized duplicate category names, the reserved
Uncategorized name, unassigned questions, and opaque question IDs. Confirm metadata is preserved in
snapshots and excluded from model messages.

Optional question explanation checks cover absent and multiline values, invalid types and blank
text, exact snapshot/history preservation, and exclusion from independent/shared text and image
requests. Explanations cannot change grading; these are format-system checks, not examination
answer-key tests.

Automated checks verify system behavior using the smoke examination and focused fixtures. Do not add
a dedicated check suite for each examination or duplicate its answer key in code. Review question
content, answer correctness, and passage assignments during examination authoring; use the shared
format validator to check definition structure. Adding or revising examination content alone does
not require expanding the system check suite.

Endpoint checks use an ephemeral loopback HTTP stub with supplied responses and deliberate failures.
They never contact a configured real model. Checks cover request validation, response
classification, nullable usage, timeout/cancellation, partial bodies, redirect rejection, and
credential handling, plus the prepared smoke flow with supplied replies. This is client-side adapter
verification; application Express routes remain manually checked.

Browser JavaScript, Express routes, server startup, and filesystem library discovery remain outside
the automated coverage scope and are checked manually, including custom examination storage. Verify
the complete loading, administration, and result-inspection flows before relying on model
comparisons.

Runner checks cover pending/running/terminal states, isolated histories, scoring, failed and
cancelled partial results, and cancellation winning against late responses or pending grades. All
four conversation/choice combinations run through the real adapter and a controlled local server.
Summary checks cover rate denominators, measurement coverage, phase totals, and numeric overflow.

Comparison checks cover examination/grader compatibility, canonical object equality, multiple runs
and subsets, omitted versus ungraded cells, SKIP denominators, fixed category/ID ordering, opaque
IDs, recurring/mixed outcomes, condition differences, and preservation of recorded responses.
Category comparison summaries verify per-run correct/graded denominators, including skipped answers
while excluding omitted and ungraded questions, with independent denominators for subsets.

Batch checks cover count bounds, idempotent start, prepared-plan reuse, sequential execution through
final saving, cancellation races, model/save/create/start failures, safe errors, and snapshot
isolation. Actual adapter/history checks verify fresh shared/independent conversations, identical
presentations, separate validated saved records, and waiting for a final save before the next run.

History serialization checks must verify that compact records reconstruct the original requests in
both conversation modes, preserve raw answers, grades, source text, and raw response bodies, and
retain malformed/partial response evidence. Check pending, active, completed, failed, cancelled, and
recovered records. Reject inconsistent or incompatible artifacts instead of silently dropping
fields. Use a shared-conversation fixture to check that earlier messages are not copied into every
stored attempt; any size comparison must use supplied-answer fixtures, not invented model results.

## Manual browser and route checks

### Multimodal checks

Use the separate [`smoke-multimodal.json`](../tests/smoke-multimodal.json), preserving the original
text-only smoke regression. Its seven questions cover no resource, text, images, mixed references,
shared and distinct PNG/JPEG images, and all four answer types. `resources.test.js` verifies path
and symlink escapes, file/aggregate/pixel limits, corrupt and unsupported content, caching,
fingerprints, portability, empty selections, and snapshot integrity. `multimodal.test.js` verifies
actual loopback request bodies and shared histories, shuffled choices, ordinary inability/SKIP
grading, endpoint failures without retries, deduplication, and saved evidence after deleting
sources.

Manually inspect figures in the library, run, and comparison views. Test both modality checkboxes,
all/IDs/sample intersections, empty selection rejection, full/subset counts, and repeat setup. Use a
supplied-answer loopback fixture to inspect rendered request messages, historical figures, and
exported results after the original resource directory is unavailable. Uploading a definition alone
must not silently omit unavailable images. Test text-only inspection alongside these checks.

### Other browser and route checks

These are verification procedures, not claims that every browser/device combination has passed. Use
a controlled loopback server with supplied model lists and replies. Real-model requests require
separate authorization of the destination and request scope. Keep route and browser checks manual;
do not add them to the core coverage denominator.

- In examination inspection, search by an exact ID and a mixed-case phrase, then combine category
  and modality filters. ARKA should show 1,431 questions with both modalities, 1,387 text-only, and
  44 image-dependent; Technician plus images should show 12. Text resources alone remain text-only.
  Clearing both modalities or using an unmatched search shows zero and an empty state. Reset
  restores all questions and original numbering. Check Uncategorized on exams without category
  metadata, references and answer displays after filtering, mobile layout, keyboard access, and that
  Set up run does not inherit these viewing filters.

- In live and historical run review, combine search, category, and modalities with each outcome
  filter and both sort orders. Counts and category headings must follow visible cards, while scores
  and category totals stay unchanged. Subset runs must count and show only planned questions. Reset
  filters includes unanswered questions again; live updates preserve the controls and open cards.
  Check successive repeated-batch runs retain the viewing filters. Check historical text-only
  results and exams with no category metadata, no matches, and both modalities unchecked.

- Verify Run history retains its original cards and links, with no checkboxes or comparison button.
  Open Compare runs from the header and confirm `/results/compare` without run parameters shows the
  dedicated picker. Check empty/one-run states, unreadable files, loading failures, and the return
  link from a comparison. Select at least four settled runs, including a smaller subset. Confirm the
  examination dropdown lists only recorded examinations, separates IDs/versions/formats internally,
  shows titles without IDs and versions only for duplicate titles, and filters available runs.
  Switching examinations clears selections; an examination with one run explains the minimum without
  disappearing. Check mouse/touch dragging from card text, padding, and the Run label, with no drag
  starting on the X button. Check drop markers, edge scrolling, pointer cancellation and Escape,
  arrow/Home/End keyboard reordering and focus, the right-aligned X clearing the checkbox,
  reselection appending, and the final URL order. Confirm arranged order becomes column order,
  repeated models remain distinct, and active/saving runs cannot be selected. Check
  `/results/compare` and `/api/runs/compare` with valid, missing, duplicate, insufficient,
  unsettled, incompatible-exam, and incompatible-grader selections. No column may silently
  disappear. The API must retain the existing local run-access restrictions and make no inference
  calls.
- Verify Number of runs defaults to 1 (also through Repeat run), accepts 1–20, and rejects invalid
  server inputs. One retains the single-run flow. Review a batch and verify its run/question/request
  counts before Start, then follow changing run IDs with fresh stats/questions and correct download
  links. Check double Start, cancellation before Start/during requests/saving, failure stopping,
  batch member start/deletion guards, member links, and comparison creation order. Close/reopen the
  browser during execution. Restart only with controlled fixtures and confirm batches disappear
  while saved runs remain inspectable, with no automatic restart. Use a controlled local endpoint,
  not an unapproved real-model workload. No credentials may appear in batch metadata or messages.
- Verify comparison category order, alphabetical IDs, colored symbols and accessible state labels,
  the always-visible Results by Category heading/table, correct/graded counts and per-run subset
  denominators. A category with no grades shows a dash, not 0/0; all-skipped categories show 0/N.
  Question filters must not change category totals. Verify whole fractions are green for all correct
  and yellow otherwise, with muted no-grade dashes, and no comparison configuration JSON block.
  Check category/run order, source-run links, long category names, mobile wrapping without nested
  scrolling, and accessible column/row headers. Verify blank omitted/ungraded cells labeled No
  result, no Ungraded legend or marker, and no Incorrect / graded column. Check every pattern
  filter, empty states, preserved expansion, and full run scores with their own denominators.
  Expanded details show reference links, question, instructions, inline accepted answer/pattern, and
  one response line per run. For choices, check authored option order and resolve each graded letter
  through its own run's mapping to option text and then the displayed reference label, including
  shuffled choices, lowercase or whitespace letters, and labels beyond Z. Tentative guesses remain
  SKIP; plain SKIP, unknown labels, prose, and ungraded replies stay literal. Non-choice replies
  remain literal. Omitted/missing responses are blank; preserve multiline whitespace and render
  markup as text. Source-run header links retain access to original letters, choices, and evidence.
  Check **Any incorrect** includes both mixed correct/incorrect rows and always-incorrect rows,
  including a single incorrect outcome alongside omitted or ungraded cells. Correct/skipped-only
  rows and rows without any graded outcomes must remain hidden. Verify category totals stay
  unchanged and hidden categories and the empty-state message follow the filtered rows. Check
  partial token counts, interrupted runs, configuration differences, and redaction warnings. Click
  the ID, an outcome symbol, and an omitted cell to toggle details exactly once. Verify Enter/Space
  on the ID button, preserved expansion after filtering, and that interacting with detail content
  does not collapse its row. The page must scroll vertically through the full table without nested
  scrollbars in either direction. On mobile, verify compact columns fit the screen, run summaries
  wrap, details remain readable, and labels do not require hover or color alone. Check slide/fade
  expansion and collapse, rapid reversals, filtering with rows open, immediate noninteraction on
  close, and instant transitions with reduced motion enabled.

- In run review and comparison, expand questions with zero, one, and multiple shared resources.
  Check that only resource-backed questions show numbered reference links at the top, in authored
  order, and that opening a link shows the exact recorded passage without repeating it inline. Open
  the same reference from different questions and then switch references; only one modal should
  exist, with no stale passage or scroll position. Check long passages and poetry on mobile,
  preserved whitespace, literal markup, scrolling to the end, and the always-visible Close button.
  Verify keyboard opening, focus staying inside the modal, Escape and Close dismissal, return of
  focus to the invoking link, and preservation of page position, filters, and expanded questions.
  Live run refreshes must not replace an open passage. Exact request/response evidence stays intact.
  Check the modal and backdrop fade on opening and on both Close and Escape dismissal, including
  repeated clicks and closing during the opening fade. Reduced motion should make both immediate.

- Check shared header navigation on all pages: inline links on wide displays and a centered
  hamburger at 760px and below. Mobile opens a full-height right drawer with a dimmed backdrop,
  preserving page layout. Verify current-page highlighting, 44px controls, close button, backdrop
  dismissal, Escape, link selection, and page restoration. Focus enters the drawer and Tab/Shift+Tab
  stay inside; background content is inert and page scrolling is locked. Closing restores focus and
  background interaction immediately. Resize across the breakpoint in both directions, including
  while open: desktop links stay reachable and focus never remains on a hidden control. Check smooth
  open/close and rapid reversals, reduced motion, and short-viewport menu scrolling.

- Verify the initial setup shows only server address, optional API key, and **Load Models**.
  Exercise one model, multiple models, an empty list, authentication failure, malformed discovery, a
  timeout, and an oversized response. Check error color and placement, **Connection options**, and
  manual entry. Discovery must send GET requests only, with no examination content or completion
  calls.
- After discovery, verify **Refresh models**, selection, and the manual dropdown's disabled/visible
  state. Toggle the chat override without editing it: the list should remain. Change hostname or
  port with custom paths set: both full URLs must use the new server. Reject absolute URLs in path
  inputs. Edit settings while discovery is pending and ensure a stale reply cannot restore models.
- Check saved-connection restoration, migration from an older saved URL, confirmation cancel/accept,
  and unavailable browser storage. Verify no API key or model name is saved. Check that timeout is
  300 seconds by default and after disabling its custom checkbox. Inspect desktop and mobile layout.
- Review both a library definition and an upload; cover invalid source, malformed generation JSON,
  subsets, samples, and shuffled choices. Confirm review creates only a pending run and sends no
  completion requests. Validate route error statuses, POST guards, and unknown run IDs.
- Start supplied-answer smoke runs in both conversation modes. All-correct fixtures should produce
  ten correct, 11 points, and ten requests in either mode. Repeating Start must not create another
  execution. Check exact request evidence excludes answer keys.
- Verify pending and in-progress cancellation, endpoint failure, missing usage, and interrupted runs
  retaining earlier grades without a final score. Inspect raw replies, grading reasons, phase
  measurements, and unavailable cost. A mismatched reported model must be visible without changing
  grades; missing names must remain unavailable. Known credential echoes must not appear in
  evidence.
- Check the live Correct, Incorrect, Skipped, Errored, and Remaining counters before starting,
  during a run, and after completion, failure, cancellation, or recovery. Their sum must equal
  planned questions; an in-flight question stays Remaining until graded or errored. Check that all
  five counters stay on one row with numbers above labels in both the summary and category sections
  on desktop and mobile, with matching outcome colors. Verify readable labels, large counts, and
  horizontal scrolling at very narrow widths. Points and elapsed time remain first, with no
  duplicate count summary. The summary panel retains its outer border and horizontal separators,
  without vertical dividers between values.
- Check that score and elapsed time stay side by side and centered on mobile. Score shows
  earned/all-correct points with a final or partial percentage label. Verify weighted and fractional
  points, negative scores, scores above 100%, and an unavailable percentage for a zero denominator.
- Check elapsed time at the one-minute and one-hour boundaries, including a multi-hour run. Precise
  seconds remain in the tooltip; exported timing stays unchanged.
- Confirm the Run results heading sits outside a single panel containing outcome counters, score,
  elapsed time, token totals, measurement notices, and expandable category results, with dividers
  instead of nested boxes. Score/time are largest and tokens smaller. A compact status/control row
  precedes results. Completion appears once; Download JSON, Repeat run, and Delete run belong in the
  three-dot menu to the right of Run results. Refresh appears after fetch/action errors and hides
  after recovery. Verify save and request failures remain visible, progress hides on settled runs,
  and collapsed Run configuration below results retains setup, model reporting, save details, and
  recorded configuration. Run deletion is available from the Run results action menu.
- Repeat a live or saved run and verify setup copies the original source (including uploads and
  changed/deleted library files), endpoint, recorded model, generation parameters, timeout,
  selection, conversation mode, ordering, SKIP, and checkpoint policy. Verify blank API keys,
  editable fields, optional model discovery, and normal review/start with a fresh conversation.
  Sample/shuffle settings must warn that preparation draws again. Check missing/deleted runs,
  invalid source, library-load failure, source switching, reload, and browser Back. No model request
  should occur until explicit discovery or Start; the original evidence must remain unchanged. Fresh
  setup without a repeat ID must retain defaults and last-connection behavior.
- Within the single Run configuration dropdown, verify the technical setup appears directly as JSON,
  including scope, selection, conversation mode, SKIP, timeout, model reporting, and save policy.
  Check pending and settled runs, changing server-reported names and save status, missing names, and
  model mismatch warnings. Render provider text literally and preserve downloaded evidence. Verify
  the closing-page and unfinished-download note shows only while pending, running, or settling;
  settled runs keep only the sharing reminder.
- Check input/output token totals with complete, partial, absent, zero, and mixed reporting, before
  dispatch and during execution. Complete totals need no notice; incomplete totals must stay visibly
  identified. Confirm Measurement details, coverage counts, duplicate phase rows, and additional
  request timing are absent while JSON retains the detailed measurements.
- Verify collapsed Results by category matches recorded outcomes for the included questions only.
  Check authored order, omitted empty categories, partial selections, and generated Uncategorized
  with missing/empty categories or unassigned IDs. The category counts must sum to the run counts,
  update live, and stay unchanged by filtering. Category descriptions and names render as text.
- Verify the Questions heading, sort dropdown, and outcome dropdown align on desktop and wrap on
  mobile without overflow. Defaults are Ask order and All outcomes. Category mode shows category
  headings in authored order, then Uncategorized, preserving ask order within groups. Hide headings
  without matching questions. Check shuffled runs, partial selections, absent categories, and
  switching back to the exact ask order. Sorting retains expanded question/evidence states and does
  not change data. Outcome counts always reflect the full run. Check both sort modes with every
  outcome, including zero-count empty states, before/during/after runs. Remaining includes in-flight
  and terminal ungraded questions. Live grading must update counts/visibility without resetting the
  selected filter; hidden rows retain their expanded question/evidence states and original order. If
  a focused row becomes hidden, focus returns to the dropdown. Verify keyboard operation, selected
  options, mobile sizing, reload defaults, and unchanged source evidence. Check smooth collapse/fade
  and expansion/fade when filtering, including expanded rows and rapid filter changes. Exiting rows
  must immediately stop accepting focus or interaction. Reduced motion and unsupported browsers
  should filter instantly.
- Verify question rows start collapsed with only ID and outcome visible. The entire header toggles
  with click/tap or keyboard activation and has a visible focus indicator. Correct is green;
  incorrect retains yellow. Expanded rows show question, instructions, referenced text, and choices
  in their actual presented order. Check marked selections and correct choices, canonical versus
  lowercase/whitespace choice replies, invalid labels, SKIP guesses, and empty/missing responses.
  Non-choice incorrect and skipped replies show an expected value or explicitly labeled Accepted
  pattern; skipped choice replies mark the correct option. Correct and unanswered outcomes must not
  show a duplicate expected answer. Check plain SKIP and correct/incorrect tentative guesses: retain
  the literal response, explain the recorded tentative outcome, and preserve skip scoring. Verify
  short format-error explanations and weighted/negative/null points without regrading. The nested
  evidence dropdown preserves exact attempts plus full question/setup and grading JSON, including
  conditions and literal HTML-like text. Live updates must preserve both disclosure states. Verify
  mobile/desktop wrapping, smooth opening and closing, rapid toggles, and long content without
  clipping after expansion. Reduced motion and unsupported browsers retain functional instant
  toggles.
- Across run results, examination inspection, run setup, and history, verify disclosure arrows
  rotate from right to down on expansion and back on collapse, with the content sliding both ways.
  Check mouse/tap, Enter/Space, rapid reversals, nested sections, long content, and mobile wrapping.
  Reduced motion must disable both animations; browsers without intrinsic-size transition support
  must retain usable instant content toggles. Closed content must remain out of keyboard navigation.
- For shared-context runs, verify the evidence dropdown retains the attempt JSON layout with only
  the latest user message in `requestBody.messages`. A formatted summary above the JSON must explain
  the omission and count all omitted messages, including separate counts for system instructions,
  previous questions, and responses. Check first/last shared turns. Independent requests must show
  the complete original attempt JSON, including system instructions, with no omission summary.
  Preserve every other attempt field exactly, including empty, null, malformed, incomplete,
  redacted, and error response bodies. Keep grading details beneath the attempt JSON, preserve
  expansion state, and leave downloads/source evidence unchanged.
- Verify run history rows show model, earned/all-correct score, exam, conversation mode, readable
  elapsed time, local start date, status, and save state. Check newest-first ordering with pending
  runs first, and whole-row keyboard/touch links. Cover weighted/negative scores, pending/running,
  failed/cancelled/interrupted records, partial checkpoints, saving, and save failures. Do not label
  partial scores final. Verify empty/error/recovery states, collapsed storage details and unreadable
  records with a visible count, and long model/title wrapping on mobile. Confirm list API mode and
  duration match recorded plan/summary without changing downloaded evidence. History has no Refresh
  button or polling; browser reload updates the list and fetch errors explain how to retry.
- Verify history Examination and Model filters default to All, list only recorded values, and
  combine without changing card contents or ordering. Check separate exam identities/versions,
  duplicate-title version labels, exact model matching, no matching runs, an empty history, and the
  Showing N of M count excluding unreadable files. Keep unreadable warnings visible regardless of
  filters. Returning to the same page retains available selections and resets removed options;
  filters do not persist across a fresh page load. Confirm filter changes make no requests, errors
  disable the controls, and desktop side-by-side controls stack and fit on mobile. Check smooth
  collapse/fade and expansion when filtering, including rapid reversals. Exiting cards must not
  receive clicks or keyboard focus. Reduced motion and unsupported browsers should switch visibility
  immediately, with no leftover card spacing.
- Check the three-dot menu on a deletable history card opens without navigating, stays above the
  card, and closes on outside click or Escape. Confirm the run-page menu is aligned with Run results
  and contains Download JSON, Repeat run, and Delete run, without separate links below the panel.
  Check download/repeat targets and that those links remain available when deletion is hidden,
  including on batch pages. Check the full menu fits near viewport edges on mobile. Verify the
  deletion dialog identifies exam, model, date, and run ID, focuses Cancel, traps focus, and cancels
  with Escape without sending a request. Confirm one request per submission; a failed request keeps
  the card and shows the error in the dialog. Successful history deletion collapses the card,
  updates filter options/counts (including the last run), and focuses the heading. Run-page deletion
  returns to history. Check active/saving run protection, server rejection for active batch members,
  mobile placement, keyboard use, and reduced motion. Use disposable local fixtures for deletion
  checks, never real saved results without authorization.
- For HTTP failures, check the status code, question number/ID, and sanitized server explanation in
  both live and saved runs. Cover `error.message`, string `error`, top-level `message`, missing or
  non-string messages, omitted raw bodies, and long-message truncation. Server text must render
  literally, including HTML-like text; cancellation and grading failures must not show a stale
  server message. Full retained evidence remains available in the question details.
- Reopen runs through **Run history** and direct URLs. Closing a page must not cancel execution.
  Verify end-only and N-question saving, checkpoint recovery after restart, read-only historical
  controls, download, confirmed deletion, corrupt-file warnings, and visible save errors. Browser
  connection preferences persist; save policy returns to end-only on new setup.

## Browser integration organization

`src/run-routes.js` exposes run history and discovery routes; `src/app.js` mounts them.
`src/history/record.js` validates single-run artifacts; `codec.js` compacts and reconstructs
recorded evidence; `store.js` owns filesystem access and atomic replacement; `runs.js` coordinates
live execution, save policy, and recovery. The browser's `run-setup.js` handles
examination/configuration review and preferences, `model-connection.js` handles model discovery and
endpoint controls, `run-progress.js` renders snapshots, and `session-runs.js` lists live and
historical records. `run-ui.js` supplies shared DOM, HTTP, and measurement-formatting helpers. These
modules reuse the existing preparation, adapter, runner, and grading contracts.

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
- `history.test.js` checks record validation, exact save boundaries, cancellation cleanup,
  checkpoint/final-save failures, recovery, ownership, atomic replacement, and deletion using
  isolated temporary directories and supplied answers. No real model is contacted.
- `coverage-scope.test.js` is coverage setup. It imports every module in the configured core scope
  so an otherwise unimported module cannot disappear from the coverage report. It does not call
  those modules' functions or replace behavioral checks. It runs as an ordinary discovered test
  file; it does not need to run before the other files.

For source attribution, inspect an examination with author and reference metadata, then open a run
and comparison of that examination. Inspection and comparison should offer one collapsed **Sources
and licenses** entry with complete reference notes and source links. Inspection puts the author in
the overview and hides the credits entry when there are no references; comparison may show author
credits alone. Run results should include author and references only in Run configuration, without a
separate credits section. Confirm keyboard expansion, readable mobile wrapping, no entry when both
fields are absent, and no credits on history or comparison selection. Saved runs must use their
recorded metadata rather than the current library file. Reference text must display literally, and
unsafe URL schemes must not become links.

For the examination overview, load the smoke and mathematics exams and an upload with optional
metadata absent. Verify title, description, version, level, language, and author against the loaded
JSON. Level labels must be Elementary, Secondary, Undergraduate, or Postgraduate on both library
cards and examination details. Uploads with missing or unsupported levels must fail validation and
must not be saved. Missing language must say Unspecified. Absent author, limitations, or references
and empty instructions must not leave empty sections or stale content from the previous exam. Check
category descriptions, derived membership counts, and the Uncategorized remainder (all 10 questions
for smoke; six categories totaling 100 for mathematics). Smoke should show 11 all-correct points,
default scoring of 1 / -0.25 / 0, and its one question with different scoring. Questions must retain
their effective scoring, resources, choices, and answer-key inspection. Check multiline and
HTML-like metadata as literal text, long names on mobile, and keyboard access to instructions and
sources.

For answer explanations, inspect an exam containing explanations and one without them. Each authored
explanation must appear in a collapsed **Answer explanation** section on its question card, with no
empty section when absent. Check mouse and keyboard expansion, exact multiline and HTML-like text
(displayed literally), readable wrapping on a narrow window, and preservation when filtering and
resetting the question list. Check both choice and numeric/pattern questions.

For the library/detail split, confirm `/examinations` shows metadata cards, Custom Exams above
Bundled Exams, and no inline question inspector. Open bundled and custom cards, refresh their detail
URLs, go Back, and use Set up run to preselect the exact source without contacting a model. Check
keyboard card/button access, mobile wrapping, an empty library, missing files, invalid bundled
files, and literal HTML-like metadata. The setup selector must offer both groups and retain
repeat-run behavior. A missing requested exam must not silently select a different one.

Download JSON from both a bundled and a saved custom exam's inspection page. Compare the downloaded
UTF-8 text with the loaded source, including formatting, metadata, references, and answer keys. The
filename should be the bundled filename or the custom exam ID with a `.json` extension and unsafe
filename characters replaced. Missing or invalid exams must not offer a download link. The title's
three-dot menu contains Download JSON and, for custom exams, Delete exam. Back to Examinations and
Set up run remain in the navigation row. Check mobile wrapping, keyboard activation, Escape/outside
dismissal, and focus returning to the menu toggle after cancelling deletion.

Check the level selector against custom and bundled exams: All levels restores every card, each
level shows only exact matches, and empty matches show a message. Invalid entries remain visible
under All levels. Change filters rapidly and verify fade/slide transitions, keyboard focus and
hidden-card tab exclusion, and immediate filtering with reduced motion. Custom Exams and its Create
and Upload links must remain visible when empty or filtered to no matches. An empty custom library
must not show a redundant empty-state message; a populated library filtered to no matches still
shows its filter notice.

Open `/examinations/upload` directly and refresh it. Check file selection and drag-and-drop, single
file and size rejection, invalid JSON/UTF-8/definitions, and network errors. Validation must not
save a file; only Add exam may do so. Replacing a selection must clear its confirmation immediately,
and late validation responses must not restore stale files. Confirm duplicate clicks/drops cannot
replace or resubmit an in-progress save, save failures permit retry, and duplicates link to the
existing exam. Verify literal metadata rendering, keyboard file selection, and mobile layout. Open
`/examinations/create` directly and refresh: it must clearly be an editor placeholder, with no
creation or editing actions that pretend to work.

Use an isolated temporary `YARDSTICK_EXAMS_DIR` to check custom uploads: valid UTF-8 JSON saves
exact source bytes, identical uploads reuse one entry, different source bytes remain separate even
with matching exam IDs, and a fresh server process can read them. Invalid JSON, invalid definitions,
a BOM, invalid UTF-8, unsupported content types, and files exceeding 5 MiB must not add entries.
Verify failed saves, unreadable custom storage, invalid custom files, temporary-file exclusion, and
unknown or path-like keys. Missing application headers, foreign origins, and unapproved hosts must
not add files; unapproved hosts must not read custom metadata. Confirm bundled exams remain
available when custom storage fails. Do not run these storage-failure checks against the real exam
directory.

In isolated custom storage, verify Delete exam appears only for custom entries, including invalid
definitions. Cancel and Escape must leave files intact; confirmation removes only the selected
custom file and returns to the library. Check duplicate clicks, missing files, permission failures,
error display and retry, and keyboard focus. Bundled deletion URLs, malformed/path-like keys,
directories, and symbolic links must not delete files. Missing application headers, foreign origins,
and unapproved hosts must be rejected. Saved-run files and downloaded evidence must remain unchanged
and readable after deleting their source custom exam. Never use real user exams for deletion checks.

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

### Continuing after question request errors

Core checks cover continue/stop policies, request-error classification without grading or retries,
shared-history omission and exact reconstruction, incomplete score accounting, malformed-record
rejection, legacy records, error checkpoints, and repeated runs through a controlled HTTP stub.
Manually verify the setup policy (including repeat prefilling), Completed with errors labels,
graded/error counts, error filters and details, comparison markers/category counts, downloads, and
that existing historical runs retain their original status and score. Use a local fixture endpoint
and isolated history directory; do not start real-model benchmarks for verification.
