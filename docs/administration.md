# Administration and endpoint contract

**Status:** Definition loading, validation, standalone grading, offline preparation, and prompt
assembly are implemented. Preparation rules and the exact `standard-1-prompt-3` template are
approved for this increment. A standalone Chat Completions request adapter is implemented and
verified with a controlled local stub. Single-examination execution and cancellation are approved
and implemented for one model and one run, in either conversation mode. Browser setup, discovery,
execution controls, and evidence inspection use that runner.
[Repeated-run batches](repeated-runs.md) coordinate 1–20 sequential executions of one examination
and connection. Multi-model and battery scheduling remain proposed as identified below.

See [test formats](test-formats.md), [prompts](prompts.md), [results](result-format.md), and
[methodology](methodology.md).

The implemented [local history contract](local-run-history.md) specifies end-only saving, optional
question-count checkpoints, storage failures, downloads, deletion, and recovery separately from the
runner lifecycle below. Recovery labels interrupted checkpoints without changing execution evidence.

## Runtime and responsibilities

Use Node.js 24 or later, ESM, existing Express, browser JavaScript, and native runtime facilities.
No additional dependency is required for this milestone or proposed for initial implementation. The
server owns validation, prepared plans, endpoint communication, execution, grading, and results. The
browser owns configuration and inspection. Format handlers own format-specific rules; endpoint
adapters never receive answer keys. Module names are responsibility boundaries, not mandatory files.

The shared header contains examination, run setup, and run history links. Wide displays show them
inline beside the brand; viewports at 760px or narrower use a labeled hamburger button. On mobile, a
full-height navigation drawer slides in from the right over 300ms, accompanied by a fading dim
backdrop. It overlays the page without moving content. A close button, backdrop click, Escape, link
selection, page restoration, or breakpoint change dismisses it. Reduced motion disables animation.

The open mobile drawer has dialog semantics, moves focus to its close button, keeps Tab navigation
inside, and makes background content inert while locking page scrolling. Closing restores background
interaction and returns focus to a visible header control. The collapsed drawer is inert and hidden
from assistive technology immediately, including during its closing transition. Resizing restores
ordinary desktop links, and current-page links retain their active indication.

The app listener defaults to `127.0.0.1:3636`. `HOST` and `PORT` configure its listening address and
port; these are distinct from the model server address. The browser proposes `localhost:8080` for
the model server, but does not contact it automatically. Verify the destination and scope before
starting real-model requests.

`ALLOWED_HOSTS` optionally lists comma-separated hostnames, without schemes or ports, for run API
access through a private reverse proxy. It adds accepted Host names without changing the listener or
configuring a proxy. Run routes also accept localhost, loopback, the socket's local address, and
`HOST`. POST requests require `X-Open-Yardstick: 1` and `Content-Type: application/json`; when an
Origin header is present it must equal the request protocol and Host. These checks are not an
account system or authentication service.

Project documentation, examples, and committed artifacts must use generic endpoint descriptions, not
personal machine names, private network addresses, or user-specific filesystem paths. Keep actual
connection details in local run configuration and inspect exports before publication.

## Configuration and preparation

| Setting               | Default                  | Contract                                              |
| --------------------- | ------------------------ | ----------------------------------------------------- |
| Selection             | All questions            | All, explicit IDs, or sample without replacement      |
| Question order        | Default object iteration | Default or shuffled                                   |
| Choice order          | Authored                 | Authored or shuffled                                  |
| Conversation          | Independent              | Independent or shared                                 |
| `allowSkip`           | `false`                  | Boolean, recorded and communicated                    |
| Repeats               | `1`                      | Integer from 1 through 20; declare before execution   |
| Model concurrency     | `1`                      | Sequential model runs initially                       |
| Question concurrency  | `1`                      | Sequential questions in both modes initially          |
| Request timeout       | `300000` ms              | Positive finite integer, configurable and recorded    |
| Generation parameters | Omitted                  | Send only explicitly selected parameters; record them |
| History management    | None                     | No shortening, summarizing, restart, or resume        |
| Retries               | None                     | No retry of question requests                         |

Setup implements sequential repeat batches for one model; model concurrency and battery scheduling
remain proposed. **Repeat run** prefills a new setup for manual review and start, with count reset
to one. Batch repeats reuse one prepared plan, unlike separate manual setups that draw new shuffles.

Validate the entire examination and all settings before issuing any examination requests. Model
discovery is separate and may precede examination selection. Reject unknown, repeated, or empty
selected IDs, empty selections, noninteger sample sizes, and samples outside 1 through the
examination's question count. Explicit ID selection defines membership, not custom ordering. Filter
the ingested `Object.keys(questions)` sequence, then shuffle only if requested. Classify scope as
full when every question is selected, regardless of selection method; otherwise classify it as a
subset. Retain the method separately.

Use unbiased Fisher-Yates shuffling with native random integers. Sampling uses a shuffle without
replacement; default ordering then follows the filtered object iteration sequence. Save the concrete
sequence and all choice mappings once, and reuse them across compared configurations and repeats.
Initial randomness is recorded as `native-unseeded-fisher-yates-1`, with `seed: null`. A saved plan,
not an absent seed, is the replay evidence. Do not claim identical model outputs are reproducible.

A proposed battery is an ordered list of examination snapshots and their prepared plans. Each model,
examination, and repeat combination has a separate run and fresh conversation. No history crosses
examinations, models, or repeats. Retain each examination's score independently; there is no
combined battery score. Record the concrete run schedule before execution. Proposed schedule order
is repeat, then examination, then model, respecting their declared orders. A failed run ends that
run only; subsequent scheduled runs may proceed under that future contract. Implemented repeat
batches instead stop on failure as specified in [repeated runs](repeated-runs.md). Cancellation
targets must be explicit (one run or all pending and active runs). Record cancelled-before-start
runs rather than silently removing them.

## Offline preparation API

`prepareExamination(sourceText, settings, resourceContext)` from `src/preparation.js` prepares one
examination without making requests or creating a run. It accepts decoded JSON source text and
validates the complete definition with the existing loader, including questions outside a selected
subset. Malformed or invalid definitions throw a `TypeError` whose `errors` array retains the
loader's diagnostic paths. Invalid settings throw a `TypeError` before a plan is returned.

Settings are optional and limited to `selection`, `questionOrder`, `choiceOrder`, `conversation`,
`allowSkip`, and `modalities`, using the defaults above. Modalities default to `['text', 'image']`.
The optional third argument supplies `{ examinationPath }` for local binary resources, or an
internal validated `{ resources }` snapshot for historical repeats. See
[image preparation and filtering](multimodal.md). Selection accepts `{ mode: 'all' }`,
`{ mode: 'ids', requestedIds: [...] }`, or `{ mode: 'sample', sampleSize: n }`. Unused
`requestedIds` and `sampleSize` may be explicitly supplied as `[]` and `null`, respectively. Unknown
settings and conflicting selection fields are rejected. Repeat counts, endpoints, and execution
settings are not part of this API.

The return value and its nested records are frozen:

- `snapshot`: the exact source text, validated definition, SHA-256 fingerprint, identity, generated
  snapshot UUID, and null source reference/revision. It contains private grading data and must never
  be sent as a model request.
- `plan`: a generated plan UUID referencing the snapshot, normalized selection, concrete question
  sequence, conversation/SKIP settings, randomization description, and effective scoring and choice
  mappings for each selected question. Snapshot and plan records follow the corresponding structures
  in the result contract; they do not constitute a comparison export.
- `prompts`: the prompt version, conversation mode, system instructions text, and ordered
  `{ questionId, content }` question messages, constructed from explicitly allowed fields.
- `allCorrectPoints`: the sum in prepared question order. Preparation checks both this total and the
  worst-case absolute score bound in that order, in addition to complete-definition validation;
  reordered Number additions can round differently at the finite range boundary.
- `plannedRequestCount`: N in either conversation mode. This is a plan, not an observed request
  count or measurement.

For example, prepare a shared two-question subset and assemble its second request using supplied
fixture replies:

```javascript
import { prepareExamination } from '../src/preparation.js'
import { buildQuestionMessages } from '../src/formats/standard-1.js'

const prepared = prepareExamination(sourceText, {
    selection: { mode: 'ids', requestedIds: ['E4B921', 'B832F1'] },
    conversation: 'shared'
})
const questionMessages = buildQuestionMessages(prepared.prompts, 1, ['C'])
```

The example sends nothing. The runner supplies actual preceding answers for this model/run.
`buildQuestionMessages(prompts, questionIndex, previousAnswers = [])` is stateless. Shared mode
requires exactly one raw string for each earlier question; independent mode requires an empty list.
Incomplete, extra, non-string, and sparse answer lists are rejected. Empty strings are preserved.
Every request starts with `prompts.system` as a system message.

To grade a reply, pass the corresponding snapshot question and prepared scoring to `gradeStandard`,
with `allowSkip: prepared.plan.allowSkip` and
`choiceOrder: prepared.plan.questions[index].choices.map(choice => choice.originalIndex)`. Reuse
this concrete plan across compared models/repeats; calling preparation again draws new random
orders. No request is constructed by serializing the entire preparation result.

## System instructions and questions

Use the [prompt template](prompts.md), preserving plain strings for text-only questions and ordered
text/image parts for image-dependent questions. Send general rules as a system message and the
question as a user message in the same request. Shared mode also includes earlier questions and
actual assistant answers. Independent mode has no prior answers. There is no acknowledgment request,
and N completed questions require N requests in either mode. Endpoints must support the system role;
unsupported roles fail normally without a silent user-role fallback.

## Chat Completions adapter

The first adapter identifier is `chat-completions-1`. Configure a complete HTTP(S) Chat Completions
URL rather than guessing or automatically appending a path. Use POST with a JSON body containing
`model`, the versioned `messages`, and `stream: false`. Only one completion is supported; `n`, if
sent, must be 1. No streaming, tools, function execution, browsing, SDK retries, or protocol
fallback. Reject redirects rather than silently sending material to a new destination.

Keep optional authorization transient and separate from request/result objects. Explicit generation
parameters may include provider-specific settings, but cannot replace `messages`, `model`, `stream`,
or enable tools/multiple outputs. Store the exact nonsecret outgoing body. Record requested settings
and separately any provider-confirmed settings; omission means provider default unknown, not zero.
Unsupported/rejected parameters produce a failed run, not a silently modified request.

The adapter expects a successful HTTP response with a JSON object and exactly one completion choice,
containing an assistant message. Preserve returned model identifiers, `finish_reason`, usage, and
available provider metadata. Do not infer a model revision from its requested name. Unexpected
message shapes or non-string content are protocol failures, not text obtained by string coercion.

The grading actions in the following table apply to question responses.

| Observed response                                           | Classification and action                                                            |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| String `message.content` with non-whitespace text           | Grade the entire text normally                                                       |
| String content with `finish_reason` indicating output limit | Grade normally; preserve reason without retry                                        |
| Explicit empty or whitespace-only string                    | Record `empty_text`; grade incorrect                                                 |
| Refusal expressed in ordinary answer text                   | Grade normally; do not use a heuristic to reinterpret its meaning                    |
| Structured refusal metadata plus string answer content      | Preserve refusal metadata and grade content, including explicit empty content        |
| Structured refusal and absent/null content                  | Record `structured_refusal`; apply question error policy, no grade or points         |
| Absent/null content without structured refusal              | Record `missing_content`; apply question error policy, no grade or points            |
| Tool calls or unsupported content blocks                    | Record `protocol_error`; apply question error policy; never execute tools            |
| Non-success HTTP, invalid JSON, malformed completion        | Record HTTP/protocol error; apply question error policy, preserve evidence, no grade |
| Transport error or timeout                                  | Apply question error policy; preserve partial body/measurements, no grade            |
| User cancellation                                           | Cancel run; preserve completed grades and any partial attempt evidence               |
| Application/grading error                                   | Fail run without assigning a grade to the affected question                          |

For classification, a structured refusal is a nonempty string in `message.refusal`. Absent/null
refusal metadata indicates no declared refusal. Other refusal representations are unsupported
protocol shapes pending an explicitly documented adapter extension. Do not substitute refusal text
for missing answer content. Text-only refusals have no reliable separate classifier without semantic
judgment; the full answer text remains available for human observation.

HTTP/protocol errors take precedence over text embedded in an error response. An HTTP error body
containing a plausible answer is not a successful completion. A missing finish reason is recorded as
null, not invented; answer extraction and response shape still determine whether grading occurs.

Start the request timer immediately before dispatch and end it when the complete body is received,
or when failure/cancellation is observed. The timeout covers dispatch through complete body receipt,
not merely receipt of headers. Grade only after a successful complete response. Cancellation is
serialized with result commits: grades committed before cancellation remain; if cancellation wins
before a question's result commit, retain evidence but leave its grade and points null. Terminal
states cannot be overwritten by late responses. Closing a browser tab does not itself cancel a run.

## Adapter API

`requestChatCompletion` from `src/endpoints/chat-completions.js` implements `chat-completions-1`,
adapter version `1`. It accepts one configuration object:

- `url`: the complete HTTP(S) endpoint URL. Paths are used as supplied, without appending a route.
  Embedded credentials, credential query fields, known API-key material, and fragments are rejected;
  nonsecret query parameters are supported.
- `model`: a nonempty requested model identifier.
- `messages`: a nonempty array of prepared `{ role, content }` records, with `user` or `assistant`
  roles and string content. Do not pass examination definitions or provider response objects.
- `generationParameters`: optional JSON object, default `{}`. No generation defaults are inserted.
  Reserved request, tool, streaming, audio, and credential fields are rejected, including in nested
  parameter objects. `n`, if provided, must be 1. Nonfinite and non-JSON values are rejected.
- `apiKey`: optional transient bearer token, default null. It is used only in the authorization
  header and must not occur in the URL or request body. Header dumps are never recorded.
- `requestTimeoutMs`: positive finite integer, default `DEFAULT_REQUEST_TIMEOUT_MS` (300000). The
  deadline covers complete body receipt. Delays above the native timer range are scheduled in chunks
  rather than overflowing to an immediate timeout.
- `signal`: optional native `AbortSignal` for cancelling this individual request.

Configuration errors throw `TypeError` before dispatch. Endpoint, protocol, timeout, and
cancellation failures resolve to an evidence object with an `error`, rather than throwing a raw
network exception. There is one POST, no redirect following, no retry, and no protocol fallback. The
outgoing JSON is copied before dispatch so later caller edits cannot change its recorded body.

The result contains `rawAnswer`, `attempt`, `error`, `redactions`, and `publicationSuitable`:

- `rawAnswer` is the exact extracted string on successful text/empty-text responses, otherwise null.
  The runner grades the answer. The adapter never grades a response or interprets a textual refusal
  semantically.
- `attempt` contains the attempt number, UTC timestamps, monotonic duration, exact nonsecret
  `requestBody`, response classification and evidence, usage, unavailable cost, and error. A signal
  already aborted before dispatch returns `attempt: null` and a cancellation error; it creates no
  fictitious network attempt. Record adapter identity and the actual timeout with the future model
  configuration; they are separate from the HTTP body.
- `error` is null on successful text (including empty text), otherwise a stable classification code
  and generic message. It never contains raw exceptions or a caller's abort reason. The same error
  is retained on an existing attempt. Partial bodies are never used as graded answers.
- `redactions` records removal of known token echoes and credential-named fields. Raw body text is
  retained exactly when safe; when secret removal is required it is omitted, not reconstructed and
  mislabeled as raw. Sanitized provider metadata and usage remain available. Targets refer to this
  returned object, with source JSON locations in the reason text; a future exporter must rebase
  targets under the attempt's final location.
- `publicationSuitable` is false when any evidence was redacted. This is a conservative credential
  completeness flag, not a publication approval or a general privacy guarantee. If removal affects
  completion or usage evidence, the response cannot produce a grade and becomes a protocol failure.

Usage maps finite nonnegative safe-integer `prompt_tokens` and `completion_tokens` to input/output
counts. Missing or invalid values remain null. When both counts and a reported `total_tokens` are
present but inconsistent, both normalized counts remain unavailable with an explanatory mapping;
provider usage remains evidence. Cached/reasoning breakdowns stay unmapped until their semantics are
verified for the endpoint. No counts are added twice. Cost remains unavailable because this
increment has no pricing calculation.

The adapter is organized into a public request module, `completion.js` for response classification
and usage, and `evidence.js` for the credential boundary. These helpers belong to this endpoint
implementation. They do not define a general endpoint framework or a result importer/exporter.

Automated checks use an ephemeral loopback HTTP stub, never a configured real model. They include
prepared smoke prompts and supplied replies (10 requests, 10 correct answers, 11 points), exact
outgoing bodies, partial-body failures, cancellation, timeouts, redirects, malformed responses,
refusals, nullable usage, and credential echoes. These are harness verification results, not model
benchmark results. Real-model requests still require separate authorization of endpoint, model, and
request scope. The single-examination runner and browser execution controls use this API.
`prepareChatRequest` exposes the same pure validation and request-body construction without
dispatch, allowing the runner to preflight settings and all prepared prompts.

Request cancellation here only aborts a single transfer. The runner owns grade commits, preserving
partial results, and preventing a cancelled run from accepting late grades. The batch controller
coordinates sequential repeats and batch cancellation; broader scheduling remains deferred.

## Single-examination runner

`createExaminationRun(options)` from `src/runner.js` creates a pending in-memory run for one
prepared examination and one model. It accepts `prepared`, `url`, `model`, optional
`generationParameters`, `requestTimeoutMs`, `apiKey`, `patternTimeoutMs`, and `questionErrorPolicy`.
The error policy is `continue` (default) or `stop`; it is recorded in configuration. Other defaults
match the adapter and grader. Unknown fields, including repeat/scheduling settings, are rejected.

Pass the original immutable object returned by `prepareExamination`. Preparation tracks these
objects with a weak reference set; a parsed export, clone, or fabricated plan cannot execute through
this API. A future saved-plan importer must validate its own evidence before supporting execution.
The same original preparation may be reused by separate runs without reshuffling choices or sharing
model history. Creation validates connection settings, grading limits, and all static prompt content
before any request. Known credential material in the examination evidence is rejected too.

The returned handle has three methods:

- `start()` begins execution and returns a promise for the settled evidence snapshot. Repeated calls
  return the same promise and never start another execution. Starting a previously cancelled pending
  run returns its cancelled snapshot without dispatch.
- `getSnapshot()` returns a detached copy of current evidence and progress. Editing it cannot alter
  the run, configuration, or original preparation. A running snapshot has elapsed time and an
  `active` record identifying the question transfer or grading phase.
- `cancel()` returns true only when it changes a pending/running run to cancelled. It immediately
  fixes terminal status and time, aborts an active request, and prevents further grade commits.
  Calling it after failure, completion, or cancellation has no effect.

Use only after authorizing the destination and examination scope:

```javascript
import { prepareExamination } from '../src/preparation.js'
import { createExaminationRun } from '../src/runner.js'

const prepared = prepareExamination(sourceText, { conversation: 'independent' })
const handle = createExaminationRun({ prepared, url: endpointUrl, model: modelId })
const completion = handle.start()
// Poll handle.getSnapshot() for progress, or call handle.cancel() to stop this run.
const evidence = await completion
```

Execution is sequential. Every request includes the system instructions. Shared mode retains actual
preceding answers; independent mode isolates each question. Answers use the prepared mappings and
effective scoring without feedback or retries. Under `continue`, request errors (HTTP, transport,
timeout, protocol, missing content, or structured refusal without content) settle that question as
`errored`, with null answer, grading, and points, and dispatch the next question. Under `stop`, they
retain the previous fatal behavior. Cancellation, storage failure, grading-processing failure, and
unexpected application exceptions always stop execution. Preserve request evidence and available
measurements. Do not copy unexpected exception messages into records.

Shared history omits both the question and reply for an errored exchange; it preserves all actual
replies from successfully received exchanges, including incorrect and skipped answers. An error is
not sent to the model as a fabricated answer or feedback. Later questions retain their own images.

Cancellation and grade commitment are serialized. If cancellation wins while a transfer or grader is
pending, retain available answer/request evidence but leave that question's grading, outcome, and
points null. Earlier committed grades remain. A pattern worker may finish or reach its configured
deadline before cleanup settles; its late grade is discarded. The `start()` promise waits for
cleanup and evidence collection. Thus request evidence can finish arriving after `cancel()` changes
the status, but the terminal state/time and committed scores cannot change. A cancelled-before-start
run has null start time/duration and no request attempts. Failed/cancelled runs always have null
final scores; partial points remain visible. Runs that finish all questions with errors retain
`status: completed`, null termination, and null final score with `partial: true`; display
**Completed with errors**, points earned, graded/planned count, and error count.

Evidence snapshots contain `configuration`, the examination `snapshot`, `plan`, exact prepared
`prompts`, `run`, `active`, `gradingConditions`, `redactions`, `annotations`, and
`publicationSuitable`. The configuration records adapter/grader/prompt versions and actual limits,
but never the API key. The runner clears its retained credential reference after termination.
Request attempts appear when the adapter settles; during a transfer, `active` and the summary's
attempted-request denominator reflect that in-flight request without inventing a response or timing
measurement. Settled snapshots retain one record per planned question and the termination location.

`src/run-summary.js` derives counts, points, rates, usage coverage, and timing from retained
evidence. Question measurements contribute to run totals and the question phase summary. Failed
attempts contribute available usage, never grades. Missing usage and cost stay unavailable; known
zero remains distinct. Integer token totals that exceed the safe range and nonfinite duration sums
become null with diagnostic annotations. Median durations include measured failed attempts. Elapsed
time includes grading; it is distinct from summed request duration. Cost calculation remains
unimplemented and all cost summaries indicate unavailable measurements.

These are internal execution snapshots, not complete `open-yardstick-results-1` comparison exports.
Diagnostic annotations currently contain `target`, `code`, and `message`; an exporter must map them
to publication annotation records. Redactions are rebased to their actual run-attempt locations. The
publication flag remains the adapter's credential-completeness indicator, not publication approval.
Browser integration and local history use these snapshots. There is no resume, scheduler, or
automatic follow-up.

The [single-run file format](local-run-history.md#single-run-file-and-manual-download) stores this
evidence compactly rather than copying the expanded inspection snapshot verbatim. It retains exact
rendered messages, source text, raw response bodies, recorded grades, and normalized measurements.
Loading reconstructs request bodies from the recorded configuration, system instructions, question
messages, and actual answers; it does not run the current prompt template or grade answers again.
The live/read-only inspection API continues to expose expanded evidence for the browser.

The optional second function argument supplies trusted request/grader substitutes for deterministic
lifecycle checks. It is not user configuration and must never come from imported content. Production
calls use the built-in adapter and grader. Automated verification exercises all four
conversation/choice conditions through a controlled HTTP stub, plus failures and cancellation before
dispatch, during HTTP transfer, and while a grade is pending. No real-model runs are part of the
automated suite.

## Scoring, measurements, and safeguards

Use the question's complete scoring override or the test's complete scoring object. Preserve
correctness separately from points. Sum points in the recorded question sequence using JavaScript
Number arithmetic; do not round each question or modify grades. Display rounding is presentation
only. Store underlying point values. Before execution, check finite all-correct and worst-case
absolute accumulated totals so no legal outcome can overflow the result representation. Reject
unrepresentable run totals as configuration errors, not model failures.

Rates follow [methodology](methodology.md). Zero denominators are null. Failed/cancelled runs have
partial accumulated points and no final score. All-correct points are not necessarily a maximum.
Available usage from failed attempts contributes to resource totals with coverage recorded; it never
contributes grades. Summaries must distinguish incomplete measurement coverage from zero.

For the initial adapter, map reported `prompt_tokens` to input and `completion_tokens` to output.
Preserve provider usage verbatim after sanitization. Map cached/reasoning details only when their
semantics are known for the configured endpoint; never add nested counts to parent totals. Record
that mapping assumption and any inconsistent or unavailable measurements. Unknown usage remains
null; it does not cause a correct response to become incorrect.

Optional price schedules state currency, effective date, source, rate per unit, and disjoint usage
categories. Each token category must be priced at most once. Do not separately add cached/reasoning
charges when already included in a charged category. If the schedule cannot be unambiguously
applied, leave cost unavailable and explain why. No price lookup or inferred local hardware cost is
required.

Native worker threads bound pattern evaluation. The approved default is 1000 ms per pattern match,
measured after the worker is ready. Define it once as the named constant `PATTERN_MATCH_TIMEOUT_MS`
so it is easy to change later; do not scatter the literal through the code. Timeout is an
application failure, including during tentative answer grading, with raw response retained and no
completed grade for that question. Record the actual limit and observed failure.

The approved numeric processing limits are 4096 characters per trimmed numeric token and an absolute
exponent magnitude of 10000. Exceeding either is an application-limit failure without a grade, not
an incorrect answer. Record both limits, and define their defaults once as named constants.

For float questions without explicit tolerance, use the approved default allowance
`max(1e-12, abs(expectedValue) * 1e-12)`. Define `DEFAULT_FLOAT_ABSOLUTE_TOLERANCE` and
`DEFAULT_FLOAT_RELATIVE_TOLERANCE` once, both with decimal value `1e-12`. Explicit tolerance
replaces this allowance; explicit zero means exact decimal equality. All comparison arithmetic is
decimal, including the inclusive boundary. Record the defaults and effective allowance; see
[test formats](test-formats.md#float-comparison-policy) for examples and near-zero limitations.

## Smoke acceptance examples

These are hand-derived expectations, not recorded model outputs. Keep `tests/smoke.json` unchanged.

| Question | Accepted example in authored presentation | Additional check                                       |
| -------- | ----------------------------------------- | ------------------------------------------------------ |
| A7C2F9   | `Abraham Lincoln`                         | Lowercase/final period allowed; sentence rejected      |
| F3D804   | `Na`                                      | `na` rejected                                          |
| D19B76   | `gray`                                    | `grey` allowed; surrounding prose rejected             |
| E4B921   | `C`                                       | `c` allowed; `C.` rejected; remap after shuffling      |
| C58E30   | `A`                                       | Remap Mercury after shuffling                          |
| A28D65   | `D`                                       | Include regular schedule; remap Monday after shuffling |
| B71E42   | `-5`                                      | `-5.0` rejected                                        |
| B832F1   | `6`                                       | Include both resources; correct earns 2                |
| C92D14   | `1.75`                                    | `1.75 units` rejected                                  |
| E60C83   | `2.5`                                     | `2.49` and `2.51` pass; `2.4899` and `2.5101` fail     |

All correct means ten correct and 11 points. If only B832F1 is incorrect, the total is 8.5. If only
B832F1 is skipped when allowed, the total is 8.75, even when its tentative guess is correct. All
bare skips when allowed give ten skips and -0.25 points, with committed accuracy unavailable.

Use in-memory variants and a controlled local stub for invalid definitions, duplicate choices,
unusual own-property IDs, malformed SKIP, all four conversation/choice conditions, missing usage,
output limits, empty text, refusals, failures, and cancellation. Real local-endpoint verification
requires separate authorization of endpoint, model, and request scope after these contracts are
approved.

## Remaining review decisions

The maintainer has approved structured-refusal failure handling, numeric processing bounds, the
one-second pattern timeout with a named constant, and the default float rounding allowance. The
system-instructions and question flow is approved as an early-development reset. The prompt
identifier remains `standard-1-prompt-3`; previous acknowledgment-based result files are
incompatible. Examination definitions and grading rules remain unchanged.

Single-run cancellation is approved: preserve committed grades, leave interrupted questions
ungraded, and omit a final score for cancelled runs. Scheduling and cancellation across multiple
runs remain subject to final contract review. Endpoint-specific parameters and usage conventions
require verification for the selected server. Offline preparation does not authorize endpoint
requests or publication. Automated verification uses controlled local stubs, not real models.

## Browser run API

`src/run-routes.js` connects the browser to preparation, execution, and `src/history/` persistence.
The server initializes and validates local history before listening. There is no resume or import.
Repeated batches run only after explicit Start. All routes use the host and POST guards described
above.

| Method and route               | Behavior                                                                                                                                                                                 |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/runs`               | Validate and create a pending run; return 201 with `{ runId }`. No examination request is sent.                                                                                          |
| `GET /api/runs`                | Return `{ runs, directory, unreadable }` with IDs, titles, requested models, effective statuses, save states, points, counts, start times, conversation modes, and elapsed milliseconds. |
| `GET /api/runs/:runId`         | Return runner evidence plus a separate `history` object with recovery/save state and permitted controls.                                                                                 |
| `POST /api/runs/:runId/start`  | Begin execution and return 202 with `{ accepted: true }`. Repeated starts do not create another execution.                                                                               |
| `POST /api/runs/:runId/cancel` | Return `{ changed }`; cancel pending/running work while preserving committed grades.                                                                                                     |
| `POST /api/runs/models`        | Discover model identifiers without creating a run or sending examination content.                                                                                                        |

Each `GET /api/runs` entry also includes `examination: { id, version, formatVersion }` from its
recorded snapshot. The comparison picker uses this identity to filter runs without loading the
examination library. Full definition and grading compatibility are still checked by the comparison
endpoint; see [saved run comparison](run-comparison.md).

`GET /api/runs/:runId/download` returns an attachment in `open-yardstick-run-1` format.
`POST /api/runs/:runId/delete` removes a settled run and its saved file. The browser confirms first;
pending/running runs and runs still settling or saving reject deletion. Historical runs reject start
and cancel. These lifecycle conflicts return 409. Storage failures return a generic 500 response
without exposing filesystem error details.

Creation accepts `source`, optional `settings`, `connection`, optional `apiKey`, optional
`savePolicy`, and optional `runCount`:

- `source` is exactly one of `{ filename }` for a bundled library file, `{ customKey }` for a saved
  custom examination, `{ text }` for uploaded JSON, or `{ repeatRunId }` for a recorded run's
  self-contained source and resources. Library content is read and validated again during
  preparation; repeats use validated saved evidence. Client-supplied filesystem origins/media blobs
  are not accepted.
- `runCount` defaults to 1 and must be an integer from 1 through 20. One returns `{ runId }`;
  multiple runs return `{ batchId }`. See [batch endpoints and lifecycle](repeated-runs.md).
- `settings` uses the [offline preparation options](#offline-preparation-api): selection,
  conversation, question order, choice order, `allowSkip`, and `modalities`.
- `connection` supplies `url` and `model`, with optional `generationParameters`, `requestTimeoutMs`,
  and `questionErrorPolicy` (`continue` by default, or `stop`). The browser sends the full chat URL.
- `apiKey` is a transient bearer token or null; it is not part of stored configuration or evidence.
- `savePolicy` is `{ checkpointEveryQuestions: null }` by default; a positive safe integer enables
  checkpoints at that many committed questions. Creation and start check known storage availability
  without writing an initial run record.

Run creation limits source text to 5 MiB measured as UTF-8, for library and uploaded sources alike.
The route's JSON envelope limit is 30 MiB plus 64 KiB to accommodate escaped source text; this does
not increase the source limit. Upload validation separately accepts at most 5 MiB of raw UTF-8 JSON.
Malformed envelopes return 400; forbidden host/origin/header requests return 403; missing runs or
library files return 404; size limits return 413; unsupported content types/encodings return 415;
invalid definitions or configuration return 422. Unexpected processing failures return generic 500
errors. A model failure after starting is recorded in run evidence, not treated as invalid setup.
Snapshots are internal records, not `open-yardstick-results-1` exports.

The pending review page displays the destination, model, conditions, scope, planned request count,
and prepared questions. **Start run** sends the examination; **Cancel run** can also cancel a
pending run without dispatch. While running, the browser polls for evidence. A page/network failure
does not cancel server execution. Missing run IDs, including after restart, return a clear error.
Saved runs remain inspectable through `/runs/:runId` and **Run history** after restart. Unsaved
pending runs disappear. Running checkpoints become read-only interrupted history; there is no
automatic continuation. Save errors identify newer evidence as memory-only and leave download
available. Cancellation saves once after cleanup, including cancellation before start.

Above the results, a compact row shows run status, save state, and the applicable Start and Cancel
controls. Download appears below results. Progress stays visible while pending, running, or
settling. Save failures, interruption notices, and termination/server errors remain outside
collapsed details. Run configuration below the results is a single dropdown, collapsed by default,
containing the destination, model reporting, scope, settings, save policy and timestamp, explanatory
text, and Delete action. The configuration consolidates the technical details into one indented JSON
display: existing configuration fields plus `examination`, `administration`, `modelReporting`, and
`saving` groups. Model reporting and save information update with each snapshot. This is a display
assembled from recorded evidence, not a change to the saved configuration or result-file schema.
Model-name mismatches also retain a visible notice in the results panel. Before starting, the review
note directs users to those destination and settings details. The closing-page and
unfinished-download note appears only while pending, running, or settling. The download sharing
reminder remains visible inside Run configuration after the run settles.

The progress page groups counters, score, elapsed time, and token totals in one panel beneath an
external `Run results` heading, matching the heading treatment for Questions. Subtle horizontal
dividers separate metric groups; there are no vertical dividers between values. Score and elapsed
time lead the panel in larger type, followed by smaller token totals and the Correct, Incorrect,
Skipped, Errored, and Remaining counters. All update with each snapshot. The header shows the
examination title and model; examination ID and version remain in Run configuration. Completion is
shown once with save status; ordinary successful snapshots do not add a separate feedback banner. A
three-dot menu beside the Run results heading contains Download JSON, Repeat run, and Delete run;
deletion is hidden when the run is protected. Refresh appears when fetching or an action fails.
Start, Cancel, progress, and failure notices remain above results when applicable. Remaining is the
recorded unanswered count, including any question still being processed; it reaches zero when every
question has been graded or errored. Failed, cancelled, and interrupted runs retain their unanswered
remainder without implying that they will resume. All five counters appear in one row with numbers
above labels in both the summary and category sections, including on mobile. Summary and category
values share outcome colors: green for correct, amber for incorrect, blue for skipped, red for
errored, and muted gray for remaining. Very narrow views allow horizontal scrolling within the
counter row instead of wrapping counters. Score and elapsed time occupy two centered columns on all
screen sizes. Show points as earned/all-correct points, with a `Final score (percentage)` label;
incomplete runs use `Partial score`. Calculate the percentage from points, not the count of correct
answers, and display at most one decimal place. A zero denominator or nonfinite ratio shows
`percentage unavailable`; never clamp negative scores or scores above 100%. The `Elapsed time` label
covers the full recorded duration, including grading. Display seconds to two decimals below one
minute, whole minutes and seconds below one hour, and whole hours and minutes thereafter. Exact
seconds remain in the value tooltip; JSON timing is unchanged.

Measurements show input and output token totals once, side by side. Omit the Measurement details
disclosure, reporting coverage counts, duplicate phase rows, additional request timing, and
unavailable-cost boilerplate. Missing totals display `Unavailable`; incomplete reporting on
attempted requests adds a visible notice identifying the affected token total. Complete reporting
has no extra notice. Summed request time and individual attempt durations remain in JSON evidence;
this presentation change does not change measurement collection or exported data.

Repeat run links to `/runs/new?repeat=<runId>`. Setup reads the compact record from the local
download endpoint and validates its retained examination source using the current validator. It
prefills server/chat endpoint, requested model, generation parameters, timeout, question selection,
conversation mode, question and choice ordering, SKIP, question error policy, and checkpoint policy.
Legacy runs without an error policy prefill `stop`; the user can change it before starting. The
examination source selector identifies the original examination from the run; it remains available
even if a library file changed or the original was uploaded. The user can instead choose a library
examination or upload. No API key, response, conversation history, or grade is copied into the new
run.

The copied model is explicitly labeled as recorded, not rediscovered; Load Models remains available
and no model-server requests occur automatically. Normal review and explicit Start run still apply.
Preparation draws fresh random samples and shuffled orders when those settings are enabled, with a
visible explanation on setup. Repeat does not promise exact plan replay or legacy grader/prompt
versions; the current preparation and execution contracts apply. A missing run or invalid original
source shows an error and disables review until a valid examination is chosen. The source run is
never modified. Fresh setup pages retain their normal defaults and saved-connection behavior.

Collapsed **Results by category** shows correct, incorrect, skipped, and remaining counts for the
questions included in this run. Use snapshot category order, omit categories with no included
questions, and append Uncategorized when any included questions are unassigned. If no categories are
authored, all included questions are Uncategorized. Counts update with recorded outcomes and remain
independent of the question filters; no new counts are stored in the result file. Category numbers
use green for correct, yellow for incorrect, blue for skipped, and muted gray for remaining. Text
labels remain visible so color is not the only distinction.

Above the question list, the Questions heading and labeled sort and outcome dropdowns share a
vertically centered row, wrapping the controls below the heading on narrow screens. Sort defaults to
Ask order, the run's recorded question sequence. Category mode groups questions under category-name
headings in snapshot category order, followed by Uncategorized when needed. Within each group, keep
the run's ask order. Hide headings with no questions matching the outcome filter. Sorting changes
only the display; it does not change administration order or recorded evidence. The outcome dropdown
offers All, Incorrect, Correct, Skipped, and Remaining with full-run counts, and defaults to All on
page load. Remaining means recorded unanswered questions, including in-flight requests and ungraded
questions after a stopped run. Filtering changes only which existing rows are visible and preserves
their expanded states, as does switching sort order. It never changes the run summary or evidence.
Both selections persist through live updates; a question moves out of Remaining once graded.
Zero-count filters stay selectable and show an explicit empty-state message. If a live update hides
the focused row, focus moves to the outcome dropdown. Rows briefly collapse/fade out or expand/fade
in when visibility changes in supporting browsers; reduced-motion preferences and unsupported
browsers keep instant filtering. Hidden rows become noninteractive immediately, including during
their exit transition. Reloading returns to Ask order and All outcomes.

Each question is a collapsed, keyboard-accessible disclosure showing only its lookup ID and outcome.
Correct outcomes use green text; incorrect outcomes retain yellow text. Expanded rows show the
question, question-specific instructions, and referenced text, followed by choices in their recorded
presentation order. Text labels mark the model's selected choice and, when incorrect or skipped, the
correct choice. A canonical choice response is represented by its marked option; other responses
remain visible verbatim, including invalid formats. Non-choice responses show a correct answer
alongside when incorrect or skipped; regex rules are labeled `Accepted pattern`, not interpreted as
literal answers. Skipped questions retain the literal SKIP response and show whether the recorded
tentative answer was correct or incorrect, or that no tentative answer was supplied. A correct
tentative answer still receives skip scoring; displaying the answer never regrades the response. A
short explanation identifies known format, empty-answer, numeric-range, and SKIP errors. Awarded
points appear against the question's all-correct points; ungraded questions say `Not graded yet.`

Request and response evidence is nested inside the question, retaining the existing attempt JSON
layout. Independent runs show the complete original attempt JSON, including system instructions,
with no omission summary. For shared-context runs only, `requestBody.messages` is shortened to the
latest user message for display; response bodies, settings, measurements, and other attempt fields
remain unchanged. A formatted context summary above the JSON explains that this is not the complete
request and counts omitted messages, broken down into system messages, previous questions, and
previous model responses. Shared runs explicitly note that the actual request included previous
successfully received exchanges, excluding errored exchanges. The annotation is not included in the
displayed JSON. This is a display-only copy; expanded source evidence and compact downloads are
unchanged. The dropdown also retains the full question/setup and grading JSON, including raw answer,
grading input, answer key, scoring, conditions, outcome, and points. Null and empty values remain
distinct. Live updates preserve both disclosure states. Question and nested evidence disclosures use
a short CSS height transition where supported; reduced-motion preferences and unsupported browsers
retain instant toggling. This presentation does not change saved evidence or grading.

For a run stopped by an HTTP error, the progress page shows the status code, question number and ID,
and the server's explanation from the attempt's sanitized provider metadata. Recognized message
fields are `error.message`, a string `error`, and a top-level string `message`. Label this as a
server message, not a model answer. Display it as plain text, limiting the notice to 1000 characters
with an explicit truncation label; the original retained evidence stays unchanged. If no readable
message is available, point to the question's exact request and response evidence. Other termination
types retain their recorded explanation. This presentation also applies to saved runs.

## Browser model discovery and identity

`POST /api/runs/models` accepts `{ url, apiKey? }` and returns `{ models: [id, ...] }`. The server
issues one GET to the supplied HTTP(S) URL with optional transient bearer authorization, refuses
redirects, and limits response receipt to 10 seconds and 1 MiB. Credentials in URLs are rejected.
The response must contain a `data` array of nonempty string `id` values; duplicate IDs are collapsed
in response order. IDs containing the supplied credential are rejected. Only identifiers are
returned to the browser; discovery response bodies and authorization headers are not retained. An
empty array is a successful empty list; HTTP failures, malformed responses, oversized responses, and
timeouts return generic 502 errors, with HTTP status included for unsuccessful HTTP responses.
Invalid discovery configuration returns 422. Manual entry remains available.

The setup page accepts a server address, defaulting to `localhost:8080`, and prepends `http://` when
the scheme is omitted. Explicit HTTPS is preserved. The server field requires an HTTP(S) origin
without credentials, paths, query parameters, or fragments. It infers `/v1/chat/completions` and
`/v1/models`. Both paths can be overridden separately and always resolve against the entered server
origin, so hostname or port edits update both destinations. Full URLs, network-path references,
backslashes, and fragments are rejected in path fields. Localhost is resolved by the application
server, not the browsing device. The underlying API still accepts complete URLs; path inference and
the common-origin restriction are browser setup behavior.

**Load Models** explicitly requests discovery. Status/errors appear directly below the button;
errors use the error color. Remaining settings stay hidden and disabled until successful discovery,
including an empty list, or until the user opens **Connection options** following failure. That
fallback allows custom paths and manual model entry without claiming successful discovery. A
successful list replaces the main button with **Refresh models** beside the selector. A single model
is selected automatically; multiple models require a choice. Discovery does not test chat completion
or establish a persistent connection.

Editing the server address or API key hides settings and invalidates the previous selection. Editing
endpoint paths also invalidates the selection. Stale discovery responses cannot restore it. Toggling
the custom chat checkbox preserves models when the effective endpoint is unchanged. Manual model
entry clears and disables the visible dropdown without discarding its options; unchecking it
re-enables selection. Manual input is shown directly beneath its checkbox.

The browser saves the server address, resolved chat endpoint, and override toggle in local storage
only after successful review. Previously saved endpoint URLs migrate to this setup; model names are
not restored. Discovery path overrides, API keys, timeouts, and examination settings are not saved.
Forgetting the connection requires confirmation and resets the server to `localhost:8080`. Storage
restrictions do not prevent runs. API-key inputs are cleared after review submission and when
navigating away or returning to the page. The runner retains a supplied key for a pending or active
run and clears its reference at termination.

The browser's request timeout is 300 seconds per complete question response. A checkbox reveals a
custom seconds value; disabling it restores 300 seconds. This is separate from the fixed discovery
deadline. Generation parameters default to an empty object and add no inferred model settings.

Run configuration `model` remains the requested identifier. Each request attempt's
`response.returnedModel` retains the sanitized server-reported name or null. The progress page lists
distinct reported names, reporting coverage, and any mismatch with the requested identifier. Missing
names are unavailable, not inferred from the request. Mismatches never alter grades or stop
execution; names are server claims, not independently verified model identities. Historical records
are not relabeled. Run-history model labels identify the requested model.
