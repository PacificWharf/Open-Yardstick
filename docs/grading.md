# Grading implementation

The `standard-1` handler exports definition validation, choice presentation, and answer grading.
These functions do not contact a model, administer conversations, or write run results. The grading
rules are defined in [test formats](test-formats.md); the implementation follows grader revision
`standard-1-grader-2` from the approved result contract.

## Organization

- `src/formats/standard-1.js`: public format entry point and definition validation.
- `src/formats/standard-1/grading.js`: answer classification, SKIP, scoring, and choice
  presentation.
- `src/formats/standard-1/numeric.js`: exact integer/decimal matching and numeric policy constants.
- `src/formats/standard-1/pattern.js`: worker lifecycle and pattern deadline.
- `src/formats/standard-1/pattern-worker.js`: whole-answer regex evaluation off the main thread.

These are parts of one format handler, not a general grading framework. The split keeps the
validation and numeric/worker mechanics readable while retaining one public format entry point.

## Calling the grader

Validate the complete examination first. Pass a validated question and the examination's complete
scoring policy to the asynchronous `gradeStandard` function:

```javascript
import { gradeStandard } from '../src/formats/standard-1.js'

const result = await gradeStandard({
    question: examination.questions[questionId],
    scoring: examination.scoring,
    rawAnswer: '42',
    allowSkip: false
})
```

`question.scoring`, if present, replaces `scoring` completely. `allowSkip` defaults to false and
must be a boolean. Optional `patternTimeoutMs` defaults to `PATTERN_MATCH_TIMEOUT_MS` (1000 ms) and
must be an integer from 1 through 2147483647, the native timer's maximum delay. Larger values are
rejected rather than allowing timer overflow to shorten the deadline. The actual limit is recorded
in the returned conditions. Invalid call configuration throws a `TypeError`; the
[single-examination runner](administration.md#single-examination-runner) validates its settings
before model requests and treats unexpected grading exceptions as application failures.

For choices, optional `choiceOrder` is a complete permutation of zero-based authored option indices.
Omission means authored order. `presentChoices(question, choiceOrder)` returns the exact ordered
`{ label, originalIndex, text }` mapping, including labels beyond Z. Invalid, duplicate, sparse, or
incomplete permutations throw. The runner uses the prepared order both to construct the prompt and
grade its reply. Neither function randomizes choices.

The grader receives extracted text, not provider response objects. Textual refusals and answers
returned at an output limit use normal grading. The endpoint adapter remains responsible for
transport errors, structured refusals, and response-shape classification. Missing or non-string
content passed directly to the grader produces an ungraded failure, never coerced text.

## Returned evidence

The returned object contains:

- `rawAnswer` and `gradingInput`: the exact string and its outer-trimmed form, or null when no
  string answer was supplied.
- `outcome`: `correct`, `incorrect`, `skipped`, or null on failure.
- `points`: the applicable outcome's points, or null on failure.
- `grading`: `{ rule, reason, tentative }`, following the question-record contract. A tentative
  guess preserves its raw annotation contents, trimmed input, and diagnostic correctness.
- `failure`: null on success, otherwise `{ code, message }` with a stable failure code and a generic
  message that does not expose worker errors or machine paths.
- `conditions`: grader version, actual pattern timeout, numeric processing limits, decimal float
  defaults, and `effectiveFloatTolerance` (an exact decimal string for float questions, otherwise
  null). Equivalent decimal spellings are allowed; for example `1000000e-12` represents `0.000001`.
- `choices`: the actual presentation mapping, or an empty array for non-choice questions.

This object supplies evidence for the [result format](result-format.md); it is not a complete run
export. The runner retains conditions, prepared choices, question IDs, attempts, timestamps, and
termination information in its internal evidence snapshot. A future comparison exporter must map
this evidence into the complete export contract, including explicit/default float comparison source.

Ordinary mismatches and invalid answer syntax earn incorrect points. Explicit empty text is also
incorrect. A valid allowed SKIP earns only skip points, even if its tentative answer is correct.
Malformed or disabled reserved SKIP syntax cannot fall through to a pattern match.

Failure codes are `missing-content`, `invalid-content`, `numeric-token-limit`,
`numeric-exponent-limit`, `pattern-timeout`, `pattern-worker-error`, and `pattern-worker-exit`.
Failures retain available text but leave `grading`, `outcome`, and `points` null, including when a
tentative guess could not be graded. The runner terminates the affected run without a final score;
this standalone function does not own run state or accumulate totals.

## Arithmetic and bounded matching

Numeric limits and float defaults are named constants in `numeric.js`. Decimal quantities use a
BigInt coefficient and a base-ten exponent. Comparisons align exponents and perform exact integer
arithmetic. Number conversion is only the required finiteness check, never the comparison itself.
Token length and exponent limits are checked before expensive conversion or arithmetic.

Each pattern match uses a fresh native worker. The deadline begins after the worker reports ready,
and covers compilation and matching. Success, timeout, worker error, and unexpected exit all clean
up the worker before resolving. No automatic retry occurs. Worker construction and exit handling
have focused lifecycle checks; matching and timeout checks also exercise real workers.

Run `npm test` for the grouped grading checks, all approved float examples, SKIP precedence,
presentation mappings, processing limits, and supplied-answer smoke verification. See the
[code-checks guide](../checks/README.md) for coverage policy. No model endpoint is needed.
