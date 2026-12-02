# Local run history and download

**Status: Implemented.** End-of-run saving is the default, with optional question-count checkpoints,
interrupted-run labeling, stopping on checkpoint failure, indefinite retention with confirmed
deletion, and manual download. Uploaded-result import and comparison scheduling remain deferred.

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
checkpoints. Set the policy before starting and keep it fixed for that run. Each new setup defaults
to end-only; this preference is not saved in browser storage in this increment.

Count questions with committed outcomes, including correct, incorrect, and skipped answers.
Introductions, attempts, unanswered questions, and grading-processing failures do not count. At each
multiple of N, save a complete accumulated snapshot before dispatching another request. Always save
the settled terminal snapshot even if the next threshold has not been reached. If the last question
also reaches a threshold, coalesce that checkpoint into the terminal save. For a completed
1,000-question run with N equal to 100, this means ten run snapshots; with the default policy it
means one. An interval exceeding the question count results in only the terminal save.

Each save serializes the in-memory snapshot without rereading the previous file. It replaces the
whole accumulated record, including growing shared-conversation evidence; it is not an incremental
write. Serialize saves so an older snapshot cannot replace a newer one. Write a temporary sibling
file, flush and close it, then atomically replace the run file. Preserve the last complete file when
replacement fails. Temporary files are not history records. Atomic replacement reduces partial-file
risk; it does not guarantee zero loss on power failure or disk failure.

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

| Field                | Meaning                                                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resultFormat`       | Exact string `open-yardstick-run-1`                                                                                                                                             |
| `runId`              | UUID matching `evidence.run.runId`                                                                                                                                              |
| `recordedAt`         | UTC timestamp when this record was assembled; not proof that a write succeeded                                                                                                  |
| `checkpointSequence` | Nonnegative safe integer, increasing for each new record for this run                                                                                                           |
| `savePolicy`         | `{ checkpointEveryQuestions: null }` for end-only, or a positive safe integer interval                                                                                          |
| `application`        | Name, version, runtime version, and nullable source revision/dirty-state metadata                                                                                               |
| `evidence`           | Complete sanitized runner snapshot: configuration, examination snapshot, plan, run, active phase, grading conditions, annotations, redactions, and publication-suitability flag |
| `recovery`           | Null, or `{ kind: "interrupted", detectedAt, checkpointSequence }` identifying the last running checkpoint recovered                                                            |

Effective history status is `interrupted` when recovery is present; otherwise it is the saved
execution status. Recovery does not mutate `evidence.run.status`. Within `evidence`, diagnostic and
redaction targets retain their existing snapshot-relative meanings. Application metadata must use
null for unavailable source revision information rather than guessing it.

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

Deletion requires a confirmation identifying the run and explaining that the app has no undo.
Disallow deletion of live pending/running runs or runs still finishing cleanup; cancel and settle
them first. Delete only the selected run's owned file and in-memory history entry. Report deletion
failure without removing the visible entry. A previously downloaded copy is unaffected.

## Acceptance checks

Use supplied-answer fixtures and controlled local endpoints, not paid or real-model runs. Verify
zero run-file writes before termination under the default policy, exact N-question boundaries, skip
counting, non-counted introductions and failed processing, final-threshold coalescing, invalid
intervals, and intervals exceeding examination length. Verify checkpoint recovery, absence of
history before the first save, cancellation cleanup, unavailable storage, checkpoint and
terminal-save failures, stale-write prevention, corrupt/unsupported files, credential exclusion, and
deletion failures. Validate download round trips through the file validator without adding a browser
import feature. Exercise replacement behavior on the supported Windows runtime. Core serialization
and persistence checks use Node's built-in test runner; Express-route and browser verification
remain manual under the existing testing policy.
