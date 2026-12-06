# Repeated examination runs

**Status: Implemented.** Run setup accepts **Number of runs**, an integer from 1 through 20,
defaulting to 1. One preserves the ordinary single-run flow. Two or more creates a transient batch
for one examination and one connection. No database, queue service, new dependency, or model
concurrency is introduced. Separate user-started batches are independent; this is not a global
queue.

## Preparation and review

Validate the count on the server before creating a run. Prepare the examination once, including
question selection, question order, shuffled choice mappings, system instructions, and question
prompts. Every repeat uses that exact prepared plan and the same recorded connection, generation,
timeout, conversation, SKIP, and save settings. A fresh setup or **Repeat run** defaults to one run;
batch count is not a saved connection preference or inferred from a historical result.

Review creates only the first pending run, with no model requests and no initial run save. The batch
review shows the requested number of runs, questions per run, and their product as planned model
requests, alongside the existing configuration and prepared questions. **Start batch** explicitly
authorizes all those requests. Repeated start requests reuse the same execution promise.

## Execution and stopping

The controller calls the existing history manager and runner. Each repeat has its own run ID,
configuration ID, response history, measurements, grading, and saved result. Independent mode still
has no earlier-question context; shared mode starts a new conversation for every repeat. The
controller creates the next run only after the current run finishes and its final save succeeds.
Incorrect and skipped answers are ordinary results and do not stop a batch.

Runs completed with question errors under the `continue` policy count as completed for batch
progress, retain incomplete grading, and allow the next repeat to start. The same recorded error
policy applies to every repeat. A fatal execution failure, stop-policy request error,
checkpoint/final-save failure, or failure to create/start a later run stops the batch. No automatic
retry or continuation after these fatal failures is allowed. **Cancel batch** cancels the current
run and prevents further requests in later repeats, including cancellation during run creation or
saving. Existing run cancellation and evidence rules remain authoritative. A run created during a
cancellation race is cancelled without dispatch. Cancellation before Start sends no model requests.
Cancellation cannot reverse grades already committed or completed saves.

The batch retains credentials only in server memory while pending or executing, so later repeats can
authenticate. Release retained connection options when the batch settles. Never put credentials in
batch snapshots, logs, saved results, browser persistence, or error messages.

Closing a page does not stop execution. Server restart loses the batch and its queued work; it never
resumes automatically. Previously saved results remain in Run history. Unsaved work is lost and
saved running checkpoints follow the existing interrupted-run recovery rules.

## Browser and API

`POST /api/runs` accepts optional `runCount` (default 1). It returns `{ runId }` for one run or
`{ batchId }` for multiple runs. Batch IDs use the first run's ID in a separate URL namespace.

- `/batches/:batchId` uses the run progress page, follows the current run, and resets displayed
  questions and statistics when the run ID changes. It shows Run N of M, completed count, batch
  state/errors, and links to each created run. Scores and token counts belong to the displayed run,
  not a fabricated combined score. The final page offers **Compare these runs** when at least two
  created runs have settled. The comparison uses batch creation order.
- `GET /api/runs/batches/:batchId` returns `{ batch, evidence }`, where evidence is the current
  run's existing snapshot (or null if subsequently deleted). Batch metadata includes requested
  count, questions per run, total planned requests, created IDs, current ID, completed count,
  status, stopping flag, and a safe error message.
- `POST /api/runs/batches/:batchId/start` starts once and returns 202 immediately.
- `POST /api/runs/batches/:batchId/cancel` stops remaining work and returns `{ changed }`.
- Missing batches return 404, explaining that batch state does not survive restart.

These endpoints use the same Host, Origin, JSON, and application-header guards as existing run
routes. Single-run inspection adds a separate `batch` field while that server still knows the
association. A member run links back to its batch; direct member start is rejected, and member
cancellation cancels the batch. Deleting members is blocked while their batch is pending or running,
and individual saving/settling protections still apply afterward.

Run history retains its individual-run cards. Saved/downloaded run JSON is unchanged: each record is
an independent execution with `run.repeat: 1`. Batch ordinal and membership are transient UI
metadata, not a new persistent export contract. After restart, select saved runs manually to
compare. Batch import/export, durable queues, resume, battery scheduling, and multiple-model
scheduling are deferred.

## Verification

Core checks cover 1/20 boundaries and invalid counts, idempotent start, exact plan reuse, sequential
execution including final-save ordering, cancellation before/during execution and lazy creation,
failure stopping, safe errors, isolated snapshots, and actual adapter/history execution in both
conversation modes. Browser and Express checks remain manual: review scope, progress transitions,
batch controls, single-run regression, links, missing batches, deletion guards, and restart
behavior.
