# Local run history and download

**Status: Implemented.** End-of-run saving is the default, with optional question-count checkpoints,
interrupted-run labeling, stopping on checkpoint failure, indefinite retention with confirmed
deletion, and manual download. [Repeated-run batches](repeated-runs.md) use these same per-run
saves; batch state is transient and never resumes after restart. Uploaded-result import and
multi-model scheduling remain deferred.

## Storage and ownership

Use a per-user application-data directory outside the repository:

| Platform | Default history directory                                                                |
| -------- | ---------------------------------------------------------------------------------------- |
| Windows  | `%LOCALAPPDATA%/Open Yardstick/runs`                                                     |
| macOS    | `~/Library/Application Support/Open Yardstick/runs`                                      |
| Linux    | `$XDG_DATA_HOME/open-yardstick/runs`, or `~/.local/share/open-yardstick/runs` when unset |

`YARDSTICK_RUNS_DIR` overrides the history directory with an absolute path. Reject relative paths
and unavailable platform defaults with a clear configuration error. Show the resolved location in
the local history interface; do not embed it in downloaded records. Do not silently fall back to a
temporary directory or memory-only execution when persistent storage is unavailable.

Store one JSON file per application-generated run UUID. Derive filenames from validated UUIDs, never
examination titles, model names, uploaded filenames, or client-provided paths. Keep storage outside
version control. No database, account system, or persistent credential store is introduced. Only one
application process may write a history directory at a time; a second writer must fail clearly
rather than replace another process's checkpoints. Ownership uses a loopback TCP listener on a port
derived from the canonical, case-folded directory path. It receives no application data and is
released by the OS when the process exits, including crashes. A port/hash collision fails closed
with an ownership error; choose another history directory if that port is occupied by another
service. Use local storage, not a directory shared between machines. This is an ownership guard, not
an authentication mechanism.

## Save policy and failure behavior

Keep the live run and its evidence in memory. The default is **Save at end**: make no run-file write
at review, at start, or during execution. Save one complete snapshot when execution completes,
fails, or is cancelled, after request/grading cleanup settles. A cancelled-before-start run also
receives a terminal save. There is no journal, time threshold, or per-request save. Directory
initialization and ownership checks are separate from writing run evidence.

An optional **Save every N questions** checkbox reveals a positive safe-integer interval. Record
this as `savePolicy.checkpointEveryQuestions`: null means end-only; a positive integer enables
checkpoints. Set the policy before starting and keep it fixed for that run. Fresh setup pages
default to end-only; Repeat run prefills the policy from the source run. This preference is not
saved in browser storage.

Count questions with committed outcomes, including correct, incorrect, skipped, and errored
questions. An errored outcome counts as processed, not graded. Unanswered questions and fatal
grading-processing failures do not count. At each multiple of N, save a complete accumulated
snapshot before dispatching another request. Always save the settled terminal snapshot even if the
next threshold has not been reached. If the last question also reaches a threshold, coalesce that
checkpoint into the terminal save. For a completed 1,000-question run with N equal to 100, this
means ten run snapshots; with the default policy it means one. An interval exceeding the question
count results in only the terminal save.

Each save serializes a compact form of the in-memory evidence without rereading the previous file.
It replaces the whole accumulated record; it is not an incremental write. Shared conversation
messages are stored once rather than repeated inside later requests. Serialize saves so an older
snapshot cannot replace a newer one. Write a temporary sibling file, flush and close it, then
atomically replace the run file. Preserve the last complete file when replacement fails. Temporary
files are not history records. Atomic replacement reduces partial-file risk; it does not guarantee
zero loss on power failure or disk failure.

Check storage configuration before allowing a run to start and reject known-unavailable storage. Do
not create an initial run checkpoint merely to test writability. Preflight checks cannot guarantee
that the eventual save will succeed.

A checkpoint failure during a nonterminal run stops further dispatch and terminates execution as an
application failure with code `storage_error`. Keep committed grades and newer evidence in memory,
with no final score. Do not misclassify the model's answer or automatically retry the failed write
or model requests. If a terminal save fails, preserve the already completed, failed, or cancelled
outcome. Visibly distinguish the last saved checkpoint (or no saved record) from newer unsaved
evidence, and allow manual download of that evidence.

Cancellation still immediately prevents further grade commits. After cleanup settles, save its final
available evidence once; save failure must not undo cancellation. A run is fully saved only when its
settled terminal snapshot is written successfully. Credentials remain transient and are cleared when
execution terminates.

With end-only saving, a crash before a successful terminal save leaves no local history record. With
checkpoints enabled, only the last successful checkpoint is recoverable; before the first threshold
there is likewise no saved record. No time-based protection is implied: a slow question can leave a
long interval between saves. Show this tradeoff with the save-policy control.

## Recovery and interrupted runs

Read and validate saved records on startup without contacting model endpoints or regrading answers.
Completed, failed, and cancelled records retain their original outcomes. Pending runs are not
automatically saved. A pending snapshot created by manual download is labeled **Not started** and
cannot become a resumable job. A fresh run requires fresh setup and validation.

A recovered checkpoint whose execution status was running is shown as **Interrupted**. Preserve the
execution snapshot exactly as saved and record recovery separately. This is an explicit history
lifecycle state, not a fabricated model failure or a retroactive cancellation. In particular:

- Keep committed grades, partial points, and settled request evidence.
- Questions after the checkpoint remain unanswered in saved history; do not infer whether later
  requests or grades occurred.
- Do not invent a response, request completion time, shutdown time, or duration since the
  checkpoint.
- Automatic checkpoints occur between graded questions, not at dispatch boundaries. A manual
  in-progress download may include an active phase; it is not proof of a completed request.
- Record the time interruption was detected separately from any execution timestamps. A running
  snapshot has no final score, and recovery must not create one.
- Never automatically resume, repeat a request, or alter historical scores.

Malformed, unsupported, or inconsistent files remain untouched and are reported as unreadable
history entries, not valid results. Do not silently repair them or overwrite them with an empty
record. Loading a saved run is read-only except for recording the first detected interruption in a
new atomic checkpoint; preserve the original evidence and detection time across later restarts. If
that recovery write fails, show the interrupted view and an unsaved-recovery warning.

## Single-run file and manual download

Use the exact identifier `open-yardstick-run-1` for this single-run artifact. This is separate from
the still-proposed `open-yardstick-results-1` comparison envelope: a local history file must not
pretend to contain a comparison schedule or publication metadata that was never collected. The same
single-run format is used for history and manual downloads.

This is an approved early-development reset of that identifier. Previous expanded-snapshot files are
incompatible and are not migrated, regraded, or silently reinterpreted. Leave them untouched and
report them through the same unreadable-history mechanism as other incompatible files. Examination
definitions remain `standard-1`; compaction does not change prompt wording, administration, or
grades.

The file presents the recorded summary near the top and stores the supporting evidence once. Object
order is for readability; consumers must address fields by name.

| Field                | Meaning                                                                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `resultFormat`       | Exact string `open-yardstick-run-1`                                                                                  |
| `runId`              | UUID identifying the run                                                                                             |
| `summary`            | Recorded counts, points, rates, token usage, timing, and cost; no duplicate question-phase summary                   |
| `recordedAt`         | UTC assembly time; not proof that a write succeeded                                                                  |
| `checkpointSequence` | Nonnegative safe integer, increasing for each new record                                                             |
| `savePolicy`         | `{ checkpointEveryQuestions: null }` for end-only, or a positive safe integer interval                               |
| `application`        | Name, version, runtime version, and nullable source revision/dirty-state metadata                                    |
| `evidence`           | Compact configuration, examination source, plan, messages, question records, grading settings, and diagnostics       |
| `recovery`           | Null, or `{ kind: "interrupted", detectedAt, checkpointSequence }` identifying the last running checkpoint recovered |

Within `evidence`:

- `configuration` records the model, endpoint, generation parameters, adapter/prompt/grader
  identifiers, and limits once. No attempt repeats these settings.
- `snapshot` retains the exact `sourceText`, fingerprint, identity, and source metadata. It does not
  repeat a parsed `definition`; loading parses the retained source. No external exam file is needed.
- `plan` retains selection and administration settings. Its ordered questions and question sequence
  are recovered from the ordered run question records instead of stored again.
- `prompts.system` stores the system instructions once. Each ordered `run.questions` record stores
  its exact rendered `prompt` and `presentation` (prepared choices and effective scoring), as well
  as its ID, raw answer, grading input, grading outcome, points, and attempts. Pending or unanswered
  questions retain their prepared prompt but never acquire invented answer/attempt evidence.
- Run identity references come from the enclosing record, configuration, and plan. The unanswered
  question list is derived from null outcomes rather than duplicated. Run lifecycle, timestamps,
  duration, and termination remain recorded evidence.
- `gradingDefaults` contains grading-condition properties common to all recorded conditions.
  `gradingProfiles` stores distinct differences; each question's `gradingProfile` is a profile index
  or null when no grading conditions were recorded. Expanding a profile restores the original
  conditions and question reference without grading the answer again.
- `usageMappings` contains distinct adapter interpretation strings. Each attempt's `usage.mapping`
  is an index into that list. Nullable normalized measurements remain recorded values; loading does
  not reinterpret provider counts under new adapter rules.
- Active phase, annotations, redactions, and publication-suitability state remain explicit.

An attempt retains its status, timing, error, original `response.bodyText`, body-completeness flag,
selected normalized response fields, normalized usage, and cost. It does not store `requestBody`,
copied `response.providerMetadata`, or copied `usage.providerUsage` by default. Provider metadata
and provider usage are available by parsing the retained body for inspection. When those original
sanitized fields cannot be recovered exactly from the body, an optional `providerEvidence` object
retains `providerMetadata` and `providerUsage`. This includes the case where credential handling
omitted the raw body but retained safe parsed evidence. Never restore redacted credentials to make
reconstruction possible.

Keep each original response body once, including malformed or partial text. Body text is exact only
after the existing credential-handling boundary: where that policy omits unsafe raw text, retain
null and the redaction record. Do not serialize parsed JSON and label it the original body.
Extracted answers and normalized measurements intentionally coexist with raw bodies so results
remain readable without understanding a provider's response format.

### Reconstructing inspection evidence

Image examinations add `snapshot.resources`, containing a generated manifest and one Base64 blob per
unique content hash. Compact question prompts contain ordered text/image references, not repeated
data URLs. Reconstruction resolves those references from the saved snapshot, including all earlier
images in shared conversations. No original filesystem access is required. The result inspector
renders figures and request messages; existing text-only records remain valid. The
[multimodal contract](multimodal.md#fingerprints-and-compact-saved-evidence) specifies exact
hashing, limits, deduplication, and validation. The plan also retains enabled `modalities` and
actual selected IDs. Historical files without this optional field retain their existing selection
semantics.

For each settled attempt, reconstruct its request from the saved configuration, system instructions,
exact question prompt, and conversation mode. Independent requests contain system instructions and
the current user question. Shared requests additionally contain each preceding question and its
actual answer in order. Do not regenerate question text using the current prompt template,
substitute an answer key, or summarize previous replies. The serializer must verify that this
reconstruction matches the recorded request before discarding the repeated request body.

Loading expands this compact representation into the existing inspection snapshot. Parse the
examination source and provider bodies as data only; restore references, prepared plans, grading
conditions, and the question-only phase summary. Expansion never changes a recorded grade, sends a
request, or converts an inspection snapshot into a runnable preparation.

Saved examination metadata may retain a legacy nonempty-string `level`. History loading accepts that
original label without rewriting the source, fingerprint, or results; all other definition and
evidence checks still apply. Newly loaded examinations and new run preparations require the four
standardized levels. To repeat a run whose source uses an old label, select an updated examination
or update and upload its definition first.

Effective history status is `interrupted` when recovery is present; otherwise it is the saved
execution status. Recovery does not mutate `evidence.run.status`. Diagnostic and redaction targets
retain their existing meanings relative to the **expanded inspection snapshot**, not the compact
file's JSON paths. Application metadata must use null for unavailable source revision information.

Validate the exact identifier, field types, IDs/references, examination fingerprint, presentation
mappings, lifecycle, and count/point consistency before displaying saved records as valid. Preserve
the exact source text, prompts, replies, and grades; validation is not regrading. Free-form provider
metadata remains untrusted data and must never be executed or rendered as HTML. A valid record is
not proof that the identified model produced its responses.

Download takes a coherent snapshot and uses the run UUID as the filename. It is available for saved
history and live runs, including unsaved evidence after a storage error. Downloading must not mark
the local checkpoint saved, change run status, or issue model requests. Pending/running downloads
are explicitly incomplete inspection snapshots, never resumable jobs. API keys, authorization
headers, and storage paths are excluded. Existing redaction and publication limitations remain
visible; model URLs and examination content remain part of the evidence and require review before
sharing. Importing downloaded files through the browser is deferred.

## History interface and deletion

Replace the session-only list with local run history, including current runs and validated saved
records. Expose status, saved/unsaved state, inspection, and download. Loaded historical records
must never expose Start or Resume controls. Retain records until explicitly deleted; do not add
expiration, a run-count cap, or automatic cleanup in this increment.

Present history as compact, whole-row links led by the requested model and earned/all-correct
points. Each row includes the examination title, conversation mode, readable elapsed time, local
start date/time, effective status, and save state. Show final scores only when recorded; incomplete
runs retain an explicit Partial score label and graded/planned count. Runs completed with errors
show points earned, incomplete grading, graded/planned count, and errors. Save failures remain
visible. Sort started runs newest first, with unstarted pending runs at the top. Unknown start times
are not invented. Rows open the existing run detail page rather than introducing comparisons.

Above the cards, provide Examination and Model dropdowns, defaulting to All examinations and All
models on a new page. Populate both from readable runs in the loaded history, not the examination
library or model server. Identify examinations by recorded ID, version, and format; show only the
title unless multiple entries have that title, in which case append the version. Match model names
exactly as recorded. Options remain available regardless of the other filter, and both filters must
match for a card to be shown. Keep the existing order and card contents.

Show **Showing N of M runs**, where M is the total readable runs in the loaded history. Unreadable
files retain their separate notice and are not included in that denominator. An empty match shows
**No runs match these filters**, distinct from an empty history. Filter changes operate locally
without new requests or polling. Stack the controls on narrow screens. Preserve still-available
selections when returning to the same page; reset missing options to All. Do not persist filters in
storage or add them to saved results. Disable the controls when no runs are loaded or a fetch fails.
Cards collapse and fade out when filtered away, and expand and fade back in. Disable interaction
with exiting cards immediately. Reduced-motion preferences and browsers without the required CSS
transition support use instant visibility changes.

Keep New run beside the page title. Load the list on page navigation or reload; do not poll or show
a separate Refresh button. Storage guidance and the server directory belong in collapsed History
details. Unreadable records have a visible count and a collapsed list of filenames and errors;
retain the files unchanged. Empty lists and fetch failures remain explicit. The list API supplies
`conversation` and `elapsedMs` from the recorded plan and run summary; this does not alter saved
artifacts or measurement definitions.

Provide a compact three-dot action menu at the upper-right of each deletable history card, with
Delete run inside. Keep opening the run separate from opening its action menu. On the individual run
page, place the menu to the right of the Run results heading, containing Download JSON, Repeat run,
and Delete run. Download and repeat remain available while deletion is hidden for protected runs.
Remove the separate links below the results panel. Deletion opens a modal identifying the
examination, model, start date (or Not started), and run ID, with Cancel and Delete run buttons and
an explanation that the app has no undo. Focus Cancel first; Escape cancels before submission. While
deletion is pending, prevent duplicate submissions. After successful deletion, collapse the history
card, update filter options and counts, and move focus to the history heading. Deleting from a run
page returns to history. On failure, retain the run and show the error in the dialog. Downloaded
copies are unaffected. Disallow deletion of live pending/running runs or runs still finishing
cleanup; cancel and settle them first. Existing server safeguards also prevent deleting members of
active batches. Delete only the selected run's owned file and in-memory history entry. Report
deletion failure without removing the visible entry. A previously downloaded copy is unaffected.

## Acceptance checks

Use supplied-answer fixtures and controlled local endpoints, not paid or real-model runs. Verify
zero run-file writes before termination under the default policy, exact N-question boundaries, skip
counting, non-counted failed processing, final-threshold coalescing, invalid intervals, and
intervals exceeding examination length. Verify checkpoint recovery, absence of history before the
first save, cancellation cleanup, unavailable storage, checkpoint and terminal-save failures,
stale-write prevention, corrupt/unsupported files, credential exclusion, and deletion failures.
Validate download round trips through the file validator without adding a browser import feature.
Verify that reconstructed requests have exactly the original messages and generation settings in
both conversation modes, including shuffled presentations and raw prior answers. Preserve original
response text exactly after credential handling, including malformed JSON and incomplete bodies.
Check that snapshot parsing and evidence expansion do not regenerate prompts or regrade results.
Reject unknown fields, incompatible layouts, invalid references, and inconsistent summaries.
Exercise replacement behavior on the supported Windows runtime. Core serialization and persistence
checks use Node's built-in test runner; Express-route and browser verification remain manual under
the existing testing policy.
