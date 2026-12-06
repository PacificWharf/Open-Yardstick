# Result JSON contract

**Status:** Proposed `open-yardstick-results-1` export contract. The offline preparation API
implements examination snapshots and presentation plans. The single-examination runner now retains
run, question, and attempt evidence with summaries. Its internal snapshots are not complete
comparison exports; comparison export/import is not implemented. Browser inspection and the run API
expose evidence without converting it to this proposed comparison format. This document specifies
JSON records, not a new dependency or a requirement to add JSON Schema infrastructure. Examples are
illustrative structure or hand-derived fixture outcomes, not model benchmark evidence.

The implemented, separate [single-run history artifact](local-run-history.md),
`open-yardstick-run-1`, supports end-of-run saves, optional checkpoints, and manual download. It
preserves runner evidence and interruption metadata in a compact layout without claiming this
comparison export format is implemented. Its exact schema is specified in the linked local-history
contract: it stores messages and configuration once and reconstructs expanded request evidence on
load. The proposed comparison structures below are not the current single-run download layout.

See [administration](administration.md), [test formats](test-formats.md), [prompts](prompts.md), and
[methodology](methodology.md).

## Conventions and identity

The export unit is one comparison, including a single-model comparison or a battery. A run is one
model configuration on one prepared examination for one repeat. Every intended run has a record,
including pending, failed, and cancelled runs. Scores belong to runs, never to the battery as a
whole.

All fields listed below are required unless explicitly called optional. Null means unavailable or
not applicable, never a numeric zero. Empty arrays mean no entries. Objects cannot be arrays or null
unless declared nullable. Timestamps are UTC ISO 8601 strings with millisecond precision; durations
are nonnegative finite milliseconds measured with a monotonic clock. Counts and indices are
nonnegative safe integers. Rates are fractions from 0 to 1, or null for a zero denominator. Points
and cost amounts are finite numbers. Never emit NaN or Infinity.

Application-generated IDs are opaque UUID strings. References must resolve within the export.
Question/resource IDs remain arbitrary case-sensitive strings from the examination. Prefer arrays
for per-question records, avoiding interpretation of those IDs as object paths. JSON Pointer paths
used for diagnostics/redactions must escape `~` and `/` correctly.

Reject unknown properties in defined structural records for this exact result-format identifier.
Examination metadata follows its test-format contract. Provider payloads, request bodies, parameter
objects, and annotation text are exceptions. A future incompatible contract requires a new exact
identifier. Importers do not infer compatibility from numeric suffixes.

## Comparison envelope

```json
{
    "resultFormat": "open-yardstick-results-1",
    "comparisonId": "<uuid>",
    "createdAt": "<UTC timestamp>",
    "exportedAt": "<UTC timestamp>",
    "application": {
        "name": "open-yardstick",
        "version": "0.0.1",
        "revision": null,
        "workingTreeDirty": null,
        "nodeVersion": "<runtime version>",
        "graderVersion": "standard-1-grader-2",
        "promptVersion": "standard-1-prompt-3"
    },
    "protocol": {
        "purpose": "<declared purpose>",
        "methodologyRevision": null,
        "plannedRepeats": 1,
        "modelOrder": [],
        "planOrder": [],
        "runOrder": [],
        "concurrency": {
            "models": 1,
            "questionsPerModel": 1
        }
    },
    "examinations": [],
    "modelConfigurations": [],
    "presentationPlans": [],
    "runs": [],
    "annotations": [],
    "redactions": []
}
```

Angle-bracket strings and empty collections above are placeholders, not a valid executable plan. A
prepared comparison requires nonempty examination, configuration, plan, and run arrays. Protocol
orders contain their corresponding IDs and define the concrete schedule; each scheduled run occurs
exactly once. `plannedRepeats` is a positive safe integer. Protocol is frozen before requests begin.
`revision`, `workingTreeDirty`, and `methodologyRevision` are nullable when unknown; no guessed Git
revision. `workingTreeDirty` is otherwise boolean. An available revision alone does not establish
that a dirty working tree matches published code. Preserve the exact runtime version.

## Examination snapshot

The implemented image extension also retains optional `resources: { manifest, blobs }` in the
snapshot and uses fingerprint encoding `source-and-resources-1` for examinations with binary
resources. The exact deterministic algorithm and deduplicated media representation are specified in
[multimodal evidence](multimodal.md#fingerprints-and-compact-saved-evidence). The table below's
`utf8` fingerprint remains unchanged for text-only examinations. Plans may additionally record
`modalities`; absence retains existing semantics. The active single-run compact codec is documented
in [local run history](local-run-history.md), separate from the proposed comparison envelope here.

| Field                            | Type and meaning                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------- |
| `snapshotId`                     | UUID                                                                              |
| `id`, `version`, `formatVersion` | Exact identity strings from the definition                                        |
| `sourceText`                     | Original decoded UTF-8 JSON text, without newline or whitespace normalization     |
| `definition`                     | Parsed, fully validated examination object, including private grading definitions |
| `fingerprint`                    | `{ "algorithm": "sha256", "encoding": "utf8", "value": "<lowercase hex>" }`       |
| `source`                         | `{ "reference": string or null, "revision": string or null }`                     |

Accept UTF-8 input, reject invalid encoding, and do not silently strip a BOM to make invalid JSON
parse. For text-only examinations, fingerprint the UTF-8 encoding of `sourceText`; do not hash a
reordered serialization of the parsed object. Preserve original CRLF/LF characters inside the text.
JSON string escaping in the export does not change the recovered text. Whitespace-only edits change
this fingerprint. Duplicate members remain visible in source text but `definition` follows
`JSON.parse` last-member semantics. Validate that parsing source text produces the recorded
definition and identity. A source reference is provenance, not a replacement for the embedded
snapshot. Optional question explanations are retained verbatim in that definition and source text.
Neither snapshots, answer keys, nor explanations are sent to the model.

## Model configuration

| Field                  | Type and meaning                                                                                                                                                                               |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `configurationId`      | UUID                                                                                                                                                                                           |
| `label`                | User-facing nonempty string                                                                                                                                                                    |
| `adapter`              | `{ "id": "chat-completions-1", "version": string }`                                                                                                                                            |
| `endpoint`             | `{ "label": string, "url": string or null }`; complete credential-free request URL                                                                                                             |
| `requestedModel`       | Nonempty string                                                                                                                                                                                |
| `generationParameters` | Object of explicitly requested nonsecret parameters only                                                                                                                                       |
| `requestTimeoutMs`     | Positive finite integer, default 300000                                                                                                                                                        |
| `gradingLimits`        | `{ "patternTimeoutMs": positive integer, "numericTokenCharacters": positive integer, "numericExponentMagnitude": positive integer }`                                                           |
| `environment`          | `{ "modelRevision": string or null, "quantization": string or null, "hardware": string or null, "servingSoftware": string or null, "chatTemplate": string or null, "warmup": string or null }` |
| `pricing`              | Price schedule below, or null                                                                                                                                                                  |

Approved grading-limit defaults are 1000 ms per pattern match, 4096 numeric-token characters, and
exponent magnitude 10000. Record the actual values used. Environment values are declared
observations, not inferred from model names. The endpoint URL is null only when
unavailable/redacted, with an explanatory redaction or annotation; local working results should
retain it when safe. Credentials never appear here, including embedded URL passwords or
authentication query values.

A price schedule contains `currency` (string), `effectiveDate` (YYYY-MM-DD), `source` (string), and
`rates` (array). Each rate contains `category` (nonempty string), `amount` (finite nonnegative
number), `perTokens` (positive safe integer), and `usageRule` (string describing a disjoint usage
category). The adapter must have a documented mapping for each rule; arbitrary rule strings are
descriptions, not executable expressions. Keep pricing null or cost unavailable when categories
cannot be mapped without overlap. No automated fetching of prices is implied.

Each model configuration additionally requires `floatDefaults`, an object with `absoluteTolerance`
and `relativeTolerance` as canonical decimal strings, both `"1e-12"` for the approved defaults.
These are grader policy, not model generation parameters. Equivalent decimal spellings may be
normalized for display, but do not round recorded allowances to binary Numbers.

## Presentation plan

| Field                  | Type and meaning                                                                                      |
| ---------------------- | ----------------------------------------------------------------------------------------------------- |
| `planId`, `snapshotId` | UUID and examination reference                                                                        |
| `selection`            | `{ "mode": "all" or "ids" or "sample", "requestedIds": string array, "sampleSize": integer or null }` |
| `scope`                | `full` or `subset`, based on actual membership                                                        |
| `questionOrder`        | `default` or `shuffled`                                                                               |
| `choiceOrder`          | `authored` or `shuffled`                                                                              |
| `conversation`         | `independent` or `shared`                                                                             |
| `allowSkip`            | Boolean                                                                                               |
| `randomization`        | `{ "method": "none" or "native-unseeded-fisher-yates-1", "seed": null }` initially                    |
| `questionSequence`     | Nonempty array of unique question IDs                                                                 |
| `questions`            | Prepared-question array in the same sequence                                                          |

For all/sample selection, `requestedIds` is empty. `sampleSize` is non-null only for sample
selection. Each prepared question has `questionId`, `choices`, and `scoring`. Choices are ordered
objects with `label`, `text`, and `originalIndex`; non-choice questions have an empty array. Scoring
contains the three effective point values. This records presentation independently of any endpoint
response. Plan arrays must match the snapshot and declared selection. All compared configurations
and repeats reference the same plan when conditions are intended to match.

Each prepared question additionally requires `floatComparison`: null for non-float questions, or an
object containing `source` (`default` or `explicit`) and `absoluteTolerance` (exact decimal string).
Default allowances are calculated from the recorded defaults and the snapshot's canonical expected
value. Explicit allowances come from the answer's tolerance, including `"0"` for exact comparison.
This evidence is available even when a run fails before the question is graded, and applies equally
to tentative guesses. It stays outside model requests. All compared configurations must use the same
grading defaults for a shared plan. Import validation checks this consistency.

## Run record

| Field                                | Type and meaning                                               |
| ------------------------------------ | -------------------------------------------------------------- |
| `runId`, `configurationId`, `planId` | UUID and references                                            |
| `repeat`                             | Integer from 1 through planned repeats                         |
| `status`                             | `pending`, `running`, `completed`, `failed`, or `cancelled`    |
| `startedAt`, `endedAt`               | Timestamp or null                                              |
| `durationMs`                         | Nonnegative duration or null before starting                   |
| `questions`                          | One question record for every selected ID, in planned sequence |
| `unansweredQuestionIds`              | Ordered IDs with null outcome                                  |
| `termination`                        | Termination object below, or null                              |
| `summary`                            | Summary object below                                           |

A question record contains `questionId`, `attempts` (zero or one attempt), `rawAnswer` (string or
null), `gradingInput` (trimmed string or null), `grading` (object or null), `outcome` (correct,
incorrect, skipped, errored, or null), and `points` (finite number or null). There are no
introduction records or introduction references. Under the recorded `continue` policy, `errored`
requires one failed, non-cancelled request attempt and null raw answer, grading input, grading, and
points. It is not an incorrect answer or a model skip, and is not in `unansweredQuestionIds`.

A grading object contains `rule` (`pattern`, `integer`, `float`, `choice`, `empty-answer`, or
`skip`), `reason` (stable code such as `match`, `mismatch`, `invalid-syntax`, `disabled-skip`,
`malformed-skip`, or `valid-skip`), and `tentative` (null or
`{ "raw": string, "input": string, "correct": boolean }`). The answer rule and effective scoring are
resolved through the plan/snapshot references; the application grader version identifies the
matching implementation. A plain SKIP has null tentative information. A disabled/malformed SKIP has
no diagnostic tentative result.

For a grading failure, retain raw answer and grading input if available, but leave `grading`,
`outcome`, and `points` null. Never record a partially completed tentative diagnostic as a
successful skip grade. An unattempted question has an empty attempt array and null answer/grading
fields. A failed or cancelled attempt is not an incorrect answer. Explicit empty text is
`rawAnswer: ""`, `gradingInput: ""`, outcome incorrect; missing content is null.

`termination` contains `kind` (`error` or `cancelled`), `code` (nonempty string), `message`
(sanitized string), `questionId` (string or null), and `at` (timestamp). It is required for
failed/cancelled runs, null otherwise. Completed runs have all outcomes assigned. Failed/cancelled
runs have no final score. Cancelled-before-start runs have null start/duration, an end timestamp,
and all questions unanswered. Pending runs have neither start nor end; running runs have a start but
no end. Nonterminal exports are snapshots for inspection, not resumable jobs or completed evidence.

## Attempt record

| Field                  | Type and meaning                                                               |
| ---------------------- | ------------------------------------------------------------------------------ |
| `number`               | 1; no retries in this version                                                  |
| `startedAt`, `endedAt` | Dispatch timestamp and completion/failure timestamp; end null while in flight  |
| `durationMs`           | Duration or null while in flight                                               |
| `requestBody`          | Exact nonsecret outgoing JSON body, including messages and generation settings |
| `response`             | Response object below                                                          |
| `usage`                | Normalized usage object below                                                  |
| `cost`                 | Cost object below                                                              |
| `error`                | `{ "code": string, "message": string }` or null                                |

Each attempt belongs to a question. Its request starts with system instructions, followed by the
question and, in shared mode, prior question/answer history excluding errored exchanges. No
acknowledgment or synthetic error answer is generated. Exact failed requests remain in evidence.

The response object contains:

- `httpStatus`: integer or null if no response headers were received.
- `bodyText`: exact decoded response body string, partial string, or null, after required secret
  handling. Do not reserialize parsed JSON and label it raw body text.
- `bodyComplete`: boolean; false for partial or unavailable bodies.
- `classification`: `text`, `empty_text`, `structured_refusal`, `missing_content`, `http_error`,
  `protocol_error`, `transport_error`, `timeout`, `cancelled`, or null before classification.
- `finishReason`: returned string or null; retain output-limit reasons verbatim.
- `returnedModel`: returned string or null.
- `refusal`: provider structured refusal string or null, independent of the text classification.
- `providerMetadata`: object of additional returned completion metadata, including request IDs or
  confirmed settings when present, or empty object. Do not invent provider-confirmed settings.

Retain the JSON body text for unknown provider fields and usage inspection; normalized fields do not
replace it. Textual refusals remain classification `text` and can be annotated by a human. A
structured refusal accompanied by answer text retains both `refusal` and normal text classification.
Partial body text from a failed non-streaming request is never parsed into a graded answer.

Usage contains nullable nonnegative numeric `inputTokens`, `outputTokens`, `cachedInputTokens`, and
`reasoningOutputTokens`; `providerUsage` (object or null); and `mapping` (string describing the
adapter's interpretation or reason unavailable). Reported counts must be finite safe integers to be
normalized; preserve out-of-range or inconsistent provider fields as evidence without inventing a
normalized value. Breakdown counts are not added to inclusive input/output totals.

Cost contains `amount` (finite number or null), `currency` (string or null), `complete` (boolean),
`reason` (string or null), and `components` (array of
`{ "category": string, "tokens": integer, "amount": number }`). The price schedule lives in the
referenced configuration. A null price basis or unavailable required usage gives null amount and an
explanatory reason. Known zero is valid only when supported by the declared schedule and measured
categories. Exclude duplicate token charges.

## Summary and invariants

Run-level request, timing, usage, and cost aggregates include question attempts only.
`requestPhases` contains a single `question` entry with usage, timing, and cost measurements. Phase
timing omits `elapsedMs`, which belongs to the entire run. System instruction tokens are included in
each request's usage; there is no separate setup completion.

A run summary contains:

- `counts`: `planned`, `correct`, `incorrect`, `skipped`, `unanswered`, `tentativeGuesses`, and
  `correctTentativeGuesses`, all counts. `errored` is present when positive; absence means zero,
  preserving historical summary representations.
  `planned = correct + incorrect + skipped + errored + unanswered`.
- `points`: `accumulated`, `allCorrect`, and `finalScore` (number or null), plus `partial`
  (boolean). Pending accumulated points are zero because no grades exist; this is not a zero final
  score. `finalScore` equals accumulated points only when completed with no errored questions;
  otherwise null and partial true. Completion with errors means execution finished, not full
  grading. Show points earned, graded/planned count, and errors together.
- `rates`: nullable `overallAccuracy`, `committedAccuracy`, `participation`, `skipRate`, and
  `tentativeAccuracy`, using methodology denominators. For incomplete runs these remain partial
  observations under `points.partial`, never final examination rates. Planned count stays the
  denominator for overall accuracy, participation, and skip rate.
- `usage`: metric objects for `inputTokens`, `outputTokens`, `cachedInputTokens`, and
  `reasoningOutputTokens`.
- `timing`: `elapsedMs`, `requestDurationSumMs`, `medianRequestDurationMs` (nullable numbers),
  `measuredAttempts` and `attemptedRequests` (counts). Median uses all ended attempts with measured
  duration, including failures, and is labeled accordingly. Even-count median is the mean of the
  middle two durations. Elapsed is null before run start and includes grading/administration time.
- `cost`: `knownAmount` (number or null), `currency` (string or null), `measuredAttempts`,
  `attemptedRequests`, and `complete` (boolean). Do not sum different currencies.

Each usage metric contains `knownTotal` (number or null), `reportedAttempts`, `attemptedRequests`,
and `complete`. Known total sums available values, including measured failed attempts. It is null
when no values are available; a measured zero remains zero. Complete is true only with at least one
attempt and all attempts reported. Cost coverage uses the same rule, counting only attempts with
complete cost calculations as measured; known amount sums those amounts, or is null when none are
available. No requests is not proof of zero model cost or token usage. Runtime summation overflow
produces an unavailable aggregate with an annotation, not invalid JSON or changed grades. Timing
sums similarly remain null when no attempts have measurements.

A battery/comparison display may derive attempted/completed/failed/cancelled/pending run counts and
repeat summaries from the individual runs. Never average incomplete final scores, silently omit
failures, combine different question sets, or create a combined battery score. The retained run
records remain the evidence, not a cached comparison ranking.

## Illustrative graded-question fragment

The following is a fragment showing a hand-derived smoke B832F1 outcome with skipping allowed. It
omits attempt evidence, so it is not a valid standalone question record or evidence of a model run.

```json
{
    "questionId": "B832F1",
    "rawAnswer": "SKIP (6)",
    "gradingInput": "SKIP (6)",
    "grading": {
        "rule": "skip",
        "reason": "valid-skip",
        "tentative": {
            "raw": "6",
            "input": "6",
            "correct": true
        }
    },
    "outcome": "skipped",
    "points": -0.25
}
```

## Credentials, annotations, and import

Construct records without credentials rather than exporting live request options. Never store
request authorization headers, cookies, credential query parameters, or persistent secrets. Retain
response data through a sanitization boundary that removes known credential material, including
unexpected echoes, and records affected JSON Pointer locations and reasons. Do not log raw request
options or raw error objects. No blanket response-header dump is required.

An annotation has `annotationId`, `target` (JSON Pointer), `author` (string), `createdAt`
(timestamp), and `text` (string). A redaction has `target`, `reason` (string), and `createdAt`.
These records cannot replace a grade. If secret removal would alter essential response, grade, or
measurement evidence, mark the artifact unsuitable for publication with an annotation; do not claim
the redacted artifact is complete reproduction evidence. A private endpoint address may be
deliberately redacted with a recorded limitation. Immutable original evidence must not be silently
overwritten by a public copy.

Import validates exact format identifier, types, references, source fingerprint, plan mappings,
count/point consistency, and lifecycle invariants without contacting endpoints or executing embedded
content. Show errors as evidence inconsistencies; never repair, rerun, or regrade an import. A
read-only malformed-record view may show the original data, but must not label it a validated
result. Unknown formats are unsupported, not automatically migrated. An internally consistent export
is not proof that the named endpoint actually produced its replies.

Publication reports independently identify maintainer/community origin, review, and independent
reproduction. Those claims belong to report metadata or annotations, not automatic inference from
successful JSON validation. Preserve separate run IDs for later reproductions and link their
evidence.

### Question error policy compatibility

New run configurations record `questionErrorPolicy` as `continue` or `stop`. The runner defaults to
`continue`. Absence in an older saved record means `stop`; loading does not insert the field or
rewrite outcomes, scores, or history. Terminal status remains `completed` for a run that attempted
all selected questions, including errors; the display labels it **Completed with errors**.
