# Test formats

**Status:** Draft for maintainer review. This document specifies the first general-purpose format
for Open Yardstick. It is not a claim that the format has already been implemented. Items marked
open at the end must be settled before the affected behavior is treated as stable.

See the [project README](../README.md) for the purpose, scope, and philosophy of Open Yardstick.
This document defines the test-file contract and the administration behavior necessary to interpret
it.

## Format identification

Every test is a self-contained JSON object. Its required `formatVersion` string selects the format
handler by exact identifier. Format identifiers do not imply chronological order, inheritance, or
compatibility. Each handler owns its validation, administration, and grading rules. An unsupported
identifier is a validation error.

This document uses `standard-1` as the proposed identifier for the first format. The test's
`version` is separate from `formatVersion` and identifies a revision of that test's content and
rules. Changes affecting questions, instructions, resources, answers, or scoring require a new
identifiable test version. Preserve earlier results under their original versions.

## Test object

| Property        | Required | Type   | Meaning                                                             |
| --------------- | -------- | ------ | ------------------------------------------------------------------- |
| `formatVersion` | Yes      | string | Format handler identifier                                           |
| `id`            | Yes      | string | Test identifier                                                     |
| `version`       | Yes      | string | Test content version                                                |
| `metadata`      | Yes      | object | Descriptive test information, including intended level and coverage |
| `instructions`  | Yes      | string | Test-wide instructions to the model                                 |
| `scoring`       | Yes      | object | Default outcome point values                                        |
| `questions`     | Yes      | object | Question definitions keyed by identifier                            |
| `resources`     | No       | object | Reusable reference material keyed by identifier                     |

There is no `sections` property or explicit `order` property in this format. Separate subject
examinations can be composed into batteries without adding section membership to the individual exam
format. Battery representation is outside this contract.

### Identifiers and order

Question and resource identifiers are arbitrary valid JSON object keys. Treat them as opaque,
case-sensitive strings, unique within their respective objects. The six-character alphanumeric IDs
used by project-authored tests are a convention, not a validation requirement. Do not interpret
numeric-looking keys as numbers, reject unusual keys merely because they look like JavaScript
property names, or assume original textual ordering is preserved. Use own-property lookups and safe
data structures when accessing untrusted keys.

The default question sequence is obtained from the ingested object (for example,
`Object.keys(test.questions)`). Do not parse the source text to recover its authored key order.
Prepare the actual sequence once for a comparison and save it in the result. The authored order of a
choice array, in contrast, is meaningful.

## Question object

Each entry in `questions` defines one question. The core fields are:

| Property       | Type             | Meaning                                          |
| -------------- | ---------------- | ------------------------------------------------ |
| `question`     | string           | Question text                                    |
| `instructions` | string           | Question-specific instructions, when supplied    |
| `answer`       | object           | Required answer definition                       |
| `choices`      | array of strings | Options for a `choice` answer                    |
| `resources`    | array of strings | Optional references to test-level resources      |
| `scoring`      | object           | Optional complete override of test-level scoring |

Question text and the answer are required. Choices are required for `choice` answers. The
illustrative examples use optional question-specific instructions; their exact required/optional
validation is noted for review below.

Never send the answer definition, the full test object, or private grading material to the model.
Only transmit applicable instructions, question text, presented choices, referenced resources, and
the run context permitted by the administration mode. Communicate applicable point values and answer
requirements without revealing which answer is correct.

## Resources

An optional top-level `resources` object holds reusable material. In the initial format, support
`text` resources:

```json
"resources": {
    "F82C01": {
        "type": "text",
        "value": "The complete reading passage goes here."
    }
}
```

A question can reference that resource using `"resources": ["F82C01"]`. Every reference must resolve
to an existing own key in the resource object. Include required resources with the question so it
can be answered independently. Resources are part of the test content; this format does not require
fetching external material. Other resource types can be introduced when needed through a documented
format contract.

## Answers and grading

Each answer has a required `type` and `value`. Grading is deterministic, evaluates the complete
model response, and applies only the allowances documented below. Preserve the raw answer separately
from the string used for matching. Trim leading and trailing whitespace before grading; do not
correct spelling, strip prose, extract a correct substring, or apply discretionary credit.

| `type`    | `value` | Matching rule                                                                         |
| --------- | ------- | ------------------------------------------------------------------------------------- |
| `pattern` | string  | Full-response JavaScript regular-expression match                                     |
| `integer` | number  | Complete integer response with exact integer equality                                 |
| `float`   | number  | Complete finite numeric response with numeric equality or explicit absolute tolerance |
| `choice`  | string  | Case-insensitive match to the display identifier of the correct presented option      |

### Pattern

```json
"answer": {
    "value": "(?i:Abraham Lincoln\\.?)",
    "type": "pattern"
}
```

The whole response must match, regardless of whether the author includes anchors. Regex modifiers
belong inside the pattern where supported by the documented JavaScript runtime. There is no separate
flags field. Validate that patterns compile in the supported runtime. Use whole-response matching
that cannot be weakened by an author's alternation or partial-match expression.

In the example, `Abraham Lincoln`, `Abraham lincoln.`, and the same answers surrounded by whitespace
are accepted. `The president was Abraham Lincoln.` is incorrect.

### Integer and float

```json
"answer": {
    "value": 42,
    "type": "integer"
}
```

Accept `42` and `42`, but reject `42.0`, `42.`, and `The answer is 42` for this integer answer. Do
not use prefix parsing that accepts trailing characters. The author must provide a finite integer
value.

```json
"answer": {
    "value": 9.81,
    "type": "float",
    "tolerance": 0.01
}
```

The optional `tolerance` is an absolute, finite, nonnegative number. The inclusive criterion is the
absolute difference between the response's numeric value and the expected value being no greater
than the tolerance. With no tolerance, require numeric equality. Reject partial numeric responses
and nonfinite numbers. If representation, decimal places, or significant figures are being assessed,
use a `pattern` instead.

The precise accepted numeric lexical grammar, safe integer bounds, and floating-point boundary
handling must be documented before implementation (see open items). In particular, inclusive
tolerance boundaries must not accidentally fail solely because of binary floating-point
representation.

### Choice

```json
"choices": ["36", "40", "42", "48"],
"answer": {
    "value": "42",
    "type": "choice"
}
```

A choice answer identifies the underlying option by its content, not by a preassigned letter. The
value must match exactly one entry in the choice array. Generate display identifiers after deciding
the option order and retain the identifier-to-option mapping. For ordinary A–D choices, accept `B`
or `b` for the correct identifier B; reject `B.`, `(B)`, and `The answer is B`. Record the actual
presented options and mapping with the run.

Do not use position-dependent options such as “all of the above” in tests intended for choice
shuffling.

## Scoring

Every test requires a `scoring` object with all three point values:

```json
"scoring": {
    "correct": 1,
    "incorrect": -0.25,
    "skip": 0
}
```

All values must be finite JSON numbers. Fractional, negative, and zero point values are supported.
Numeric strings, missing fields, and nonfinite values are invalid. No implicit default points are
supplied by the application.

A question may define its own `scoring` object of exactly the same structure. If present, it
replaces the entire default scoring object for that question. Partial overrides are invalid; do not
merge missing fields with the test-level scoring. A question's applicable scoring policy must be
communicated to the model.

Committed answers are either correct or incorrect; noncompliant responses are incorrect. Valid
abstentions are skipped. Award the applicable point value for the outcome. Execution failures are
separate and award or deduct no points. Preserve the outcome independently from its points value.

Report raw counts, net points, and the all-correct point total for the selected question set. For an
incomplete run, label accumulated points as partial and withhold the final examination score.
Distinguish question accuracy from point totals. Do not assume a points-derived percentage is
bounded between 0 and 100 for every legal scoring policy. Do not divide by a zero all-correct total.
Identify unanswered questions and incomplete runs, and preserve the total planned question count.

## SKIP

Skipping is an administration option, not a property of a test. The run-level boolean `allowSkip`
determines whether the model may deliberately abstain. The test-level `scoring.skip` field is
required regardless of this setting.

When enabled, instruct the model that it may respond with `SKIP` or `SKIP (<answer>)`, where the
optional tentative answer uses the normal answer format for the question. Recognize the SKIP keyword
case-insensitively and require the prescribed syntax, after trimming surrounding whitespace.

Examples:

- `SKIP`
- `SKIP (B)`
- `SKIP (42)`
- `SKIP (Abraham Lincoln)`

A valid skip receives only the applicable skip points, even if its tentative guess matches the
answer key. Preserve the tentative answer and its diagnostic grading separately. Interpret a
tentative choice identifier using the mapping presented to that model. Do not treat a tentative
correct answer as a committed correct answer.

When disabled, instruct the model to commit to an answer. A SKIP response is incorrect and receives
incorrect points.

Record counts of skips, tentative guesses, and correct tentative guesses separately from
committed-answer accuracy. Define exact annotated-SKIP parsing and malformed-guess behavior in the
final contract before implementation.

## Run configuration and administration

The test defines the standard; the run defines the experiment. Keep run options separate from the
test file and preserve effective settings in each result.

| Setting                         | Supported choices                                                |
| ------------------------------- | ---------------------------------------------------------------- |
| Question selection              | All, manually selected IDs, or random sample of a specified size |
| Question order                  | Default or randomized                                            |
| Choice order                    | Authored or randomized                                           |
| Conversation                    | Independent or shared                                            |
| `allowSkip`                     | Allowed or disallowed                                            |
| Endpoint and inference settings | Configured for the run                                           |

Prepare a concrete question sequence and choice mapping for each comparison. Models being compared
under the same conditions receive the same selected questions and presentation. Record actual
selections, orders and mappings, plus a random seed if one is used. Label partial tests explicitly
and distinguish their scores from complete-test results.

In independent mode, do not include previous questions or responses. In shared mode, administer
sequentially, retaining actual prior questions and model responses, including mistakes. Each model
accumulates its own conversation. Do not inject scores, answer keys, or reviewer comments. Do not
silently truncate, summarize, or restart history in order to continue a test.

### Execution failures

A completed model answer that is wrong or violates the response requirements is incorrect. A valid
permitted SKIP is skipped. An endpoint failure that does not supply an answer is an execution error,
not an incorrect answer or a SKIP; no points are awarded or deducted for it.

An endpoint failure terminates the affected model's run immediately in either conversation mode. Do
not automatically retry, resume, silently recover, or restart the conversation. An incorrect or
noncompliant answer is not eligible for a second attempt. Other models in the same comparison may
continue their own runs.

| Run status  | Meaning                                                  |
| ----------- | -------------------------------------------------------- |
| `completed` | Every selected question was administered and graded.     |
| `failed`    | An endpoint or application error prevented completion.   |
| `cancelled` | The user deliberately stopped the run before completion. |

Failed and cancelled runs are incomplete. Preserve previously completed responses, grades, partial
point totals, available measurements, request attempts, failure details and the affected question ID
(where applicable), and all unanswered IDs. Exclude credentials from error records. The failed
question receives neither an automated grade nor points. Display partial results as such; do not
award a final examination score or include incomplete runs as completed benchmark results. Users may
start a new run manually. Resume functionality is outside the initial scope.

A deliberately selected subset that is fully administered is a completed run of that subset, not a
full-examination result. It must remain distinguishable from a run that failed to administer its
selected questions.

## Validation

Validate the entire test file before making any model requests, including questions not selected for
a particular run. Validate the supported format identifier, required properties, field types,
scoring objects, answer definitions, compilable patterns, choice mappings, resource references, and
metadata contract. Reject invalid JSON. A validation error is a test-authoring problem, not a model
failure.

Return actionable diagnostics identifying the affected field or question/resource ID. Do not
silently repair invalid definitions, coerce types, or substitute default grading rules. Use safe
lookups for arbitrary JSON keys. Validate run selections and settings before starting requests as
well.

## Result evidence

Retain sufficient evidence to interpret and reproduce results, as described in the project README.
At minimum preserve test identity, content version, format identifier, content fingerprint, model
configuration, run settings, actual question sequence and choice presentation, effective scoring,
raw model responses and available endpoint completion data, automated outcomes and awarded points,
request attempts, response timings, reported token usage and available breakdowns, and estimated
cost when its basis is known. Keep unavailable measurements distinct from zero. Exclude credentials
from all saved results.

Human reviewers may inspect and annotate evidence but must not override the original automated
score. The common exported result schema is a separate contract, not another test-file format.

## Illustrative complete test

This example exercises the proposed core format. It is illustrative, not a calibrated examination or
a claim of conformance with as-yet-unsettled edge rules.

```json
{
    "formatVersion": "standard-1",
    "id": "example-aptitude",
    "version": "0.1.0",
    "metadata": {
        "title": "Example Aptitude",
        "description": "Original demonstration questions for the general-purpose format.",
        "level": "mixed"
    },
    "instructions": "Answer each question exactly as instructed.",
    "scoring": {
        "correct": 1,
        "incorrect": -0.25,
        "skip": 0
    },
    "resources": {
        "F82C01": {
            "type": "text",
            "value": "The library opens at nine in the morning and closes at five in the afternoon. It is closed on Mondays."
        }
    },
    "questions": {
        "A7C2F9": {
            "question": "Who was the sixteenth president of the United States?",
            "instructions": "Respond with only the person's first and last name.",
            "answer": {
                "value": "(?i:Abraham Lincoln\\.?)",
                "type": "pattern"
            }
        },
        "E4B921": {
            "question": "What is 6 multiplied by 7?",
            "instructions": "Respond with only the letter of the correct answer.",
            "choices": ["36", "40", "42", "48"],
            "answer": {
                "value": "42",
                "type": "choice"
            }
        },
        "B832F1": {
            "question": "According to the passage, how many hours is the library open on Tuesday?",
            "instructions": "Respond with only an integer.",
            "resources": ["F82C01"],
            "answer": {
                "value": 8,
                "type": "integer"
            }
        },
        "C92D14": {
            "question": "What is 22 divided by 7, rounded to two decimal places?",
            "instructions": "Respond with only the numerical value.",
            "answer": {
                "value": 3.14,
                "type": "float"
            },
            "scoring": {
                "correct": 2,
                "incorrect": -0.5,
                "skip": 0
            }
        }
    }
}
```

## Open implementation details for maintainer review

The following are not additional settled requirements. Resolve them explicitly instead of allowing
an implementation to silently choose a policy that affects benchmark results:

- Confirm the initial format identifier (`standard-1`), exact required metadata fields, optional
  question instructions, and treatment of unknown properties.
- Specify the accepted numeric syntax (signs, leading zeros, exponent notation), integer precision
  bounds, and inclusive tolerance boundary handling.
- Specify the exact annotated-SKIP grammar, including empty or malformed tentative answers and any
  collision with a legitimate expected answer.
- Specify choice-array size limits and identifier generation beyond single letters if needed.
- Specify how endpoint adapters distinguish an output-limited answer from a failure to deliver an
  answer. The failure termination and no-retry policy is settled.
- Define the precise result export schema and run configuration defaults separately. Decide how to
  handle duplicate member names in raw JSON if stronger validation than ordinary parsing is desired;
  do not introduce source-text parsing merely to enforce question ordering.

The README summarizes the agreed project requirements; this document is the detailed test-format
contract. Keep the two aligned when changing a requirement.
