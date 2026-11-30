# Administration and endpoint contract

**Status:** Milestone 1 contract for final review; no application or endpoint implementation exists.
Approved decisions are recorded here. Proposed resolutions to additional ambiguities are listed
explicitly at the end. Do not begin Milestone 2 until the maintainer approves the completed
contracts.

See [test formats](test-formats.md), [prompts](prompts.md), [results](result-format.md), and
[methodology](methodology.md).

## Runtime and responsibilities

Use Node.js 24 or later, ESM, existing Express, browser JavaScript, and native runtime facilities.
No additional dependency is required for this milestone or proposed for initial implementation. The
server owns validation, prepared plans, endpoint communication, execution, grading, and results. The
browser owns configuration and inspection. Format handlers own format-specific rules; endpoint
adapters never receive answer keys. Module names are responsibility boundaries, not mandatory files.

Bind to `127.0.0.1` by default. Permit explicit listening address and port configuration; proposed
settings are `HOST` and `PORT`, with port `3000` by default. Listening settings are distinct from
the model endpoint URL. The initial verification target is a user-configured local llama.cpp server;
its URL, model identifier, serving configuration, and supported parameters must be supplied/verified
before an authorized run. No endpoint has been contacted as part of contract preparation.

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
| Repeats               | `1`                      | Positive safe integer; declare before execution       |
| Model concurrency     | `1`                      | Sequential model runs initially                       |
| Question concurrency  | `1`                      | Sequential questions in both modes initially          |
| Request timeout       | `300000` ms              | Positive finite integer, configurable and recorded    |
| Generation parameters | Omitted                  | Send only explicitly selected parameters; record them |
| History management    | None                     | No shortening, summarizing, restart, or resume        |
| Retries               | None                     | No retry of introduction or question requests         |

Validate the entire examination and all settings before issuing any requests. Reject unknown,
repeated, or empty selected IDs, empty selections, noninteger sample sizes, and samples outside 1
through the examination's question count. Explicit ID selection defines membership, not custom
ordering. Filter the ingested `Object.keys(questions)` sequence, then shuffle only if requested.
Classify scope as full when every question is selected, regardless of selection method; otherwise
classify it as a subset. Retain the method separately.

Use unbiased Fisher-Yates shuffling with native random integers. Sampling uses a shuffle without
replacement; default ordering then follows the filtered object iteration sequence. Save the concrete
sequence and all choice mappings once, and reuse them across compared configurations and repeats.
Initial randomness is recorded as `native-unseeded-fisher-yates-1`, with `seed: null`. A saved plan,
not an absent seed, is the replay evidence. Do not claim identical model outputs are reproducible.

A battery is an ordered list of examination snapshots and their prepared plans. Each model,
examination, and repeat combination has a separate run and fresh conversation. No history crosses
examinations, models, or repeats. Retain each examination's score independently; there is no
combined battery score. Record the concrete run schedule before execution. Proposed schedule order
is repeat, then examination, then model, respecting their declared orders. A failed run ends that
run only; subsequent scheduled runs may proceed. Cancellation targets must be explicit (one run or
all pending and active runs). Record cancelled-before-start runs rather than silently removing them.

## Introductory exchange

Use the [plain-text prompt template](prompts.md). Shared runs send one introduction before the first
question. Independent runs send a fresh introduction before every question. Each question request
explicitly includes its introduction and actual assistant reply; shared requests also include
preceding questions and answers. Every model and repeat obtains its own replies.

Introduction replies are ungraded, including unexpected text, textual refusals, empty strings, and
output-limited text. Never assess whether the model understood or agreed. Preserve actual replies in
history and evidence; do not synthesize or reuse acknowledgments. Only the later question answer is
graded. Transport/protocol failures still stop the run without retry, and a structured refusal
without answer content fails the run with no grade or points.

For N completed questions, shared mode makes N + 1 requests and independent mode makes 2N. Record
introduction attempts separately, include their time/usage/cost in run totals, and do not count them
as questions or affect score denominators. Use the same configured model parameters and 300-second
default configurable request timeout for both phases; do not add an unrecorded setup budget. Failed
introductions retain their evidence, leave the associated question(s) unanswered, and terminate the
run. Cancellation also applies during introductions.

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

The grading actions in the following table apply to question responses. For a successful
introduction, string content is retained without grading; the failure classifications still apply.

| Observed response                                           | Classification and action                                                     |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------- |
| String `message.content` with non-whitespace text           | Grade the entire text normally                                                |
| String content with `finish_reason` indicating output limit | Grade normally; preserve reason without retry                                 |
| Explicit empty or whitespace-only string                    | Record `empty_text`; grade incorrect                                          |
| Refusal expressed in ordinary answer text                   | Grade normally; do not use a heuristic to reinterpret its meaning             |
| Structured refusal metadata plus string answer content      | Preserve refusal metadata and grade content, including explicit empty content |
| Structured refusal and absent/null content                  | Record `structured_refusal`; fail the run without a grade or points           |
| Absent/null content without structured refusal              | Record `missing_content`; fail run with no grade or points                    |
| Tool calls or unsupported content blocks                    | Record `protocol_error`; fail without executing anything                      |
| Non-success HTTP, invalid JSON, malformed completion        | Record HTTP/protocol failure; preserve available sanitized evidence, no grade |
| Transport error or timeout                                  | Fail run; preserve partial body/measurements if available, no grade           |
| User cancellation                                           | Cancel run; preserve completed grades and any partial attempt evidence        |
| Application/grading error                                   | Fail run without assigning a grade to the affected question                   |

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
plain-text introduction and question flow were also approved. The updated public float wording is
recorded as prompt revision `standard-1-prompt-3`; its wording remains available for final
inspection.

The proposed run scheduling and cancellation details remain subject to final contract review. Local
endpoint connection details and usage conventions are deferred to adapter verification, not guessed.
These documentation updates do not authorize Milestone 2, dependency installation, publication, or
real model requests.
