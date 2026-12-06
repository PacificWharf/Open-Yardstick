# Test formats

**Status:** Approved contract. Definition loading, validation, and standalone standard-1 answer
grading are implemented, along with offline selection, presentation preparation, and prompt
assembly. Single-examination execution and browser setup, progress, cancellation, and saved-run
inspection are implemented. See the [grading implementation](grading.md) and
[administration contracts](administration.md).

See the [project README](../README.md) for the purpose, scope, and philosophy of Open Yardstick.
This document defines the test-file contract and the administration behavior necessary to interpret
it.

## Format identification

Every test is a self-contained JSON object. Its required `formatVersion` string selects the format
handler by exact identifier. Format identifiers do not imply chronological order, inheritance, or
compatibility. Each handler owns its validation, administration, and grading rules. An unsupported
identifier is a validation error.

The first format identifier is `standard-1`. The test's `version` is separate from `formatVersion`
and identifies a revision of that test's content and rules. Changes affecting questions,
instructions, resources, answers, or scoring require a new identifiable test version. Preserve
earlier results under their original versions.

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

There is no `sections` property or explicit `order` property in this format. Optional metadata
categories classify questions for reporting; they do not define separately administered sections or
impose an order. Separate subject examinations can be composed into batteries. Battery
representation is defined in [administration contracts](administration.md).

### Structural validation

An object means a non-null JSON object, not an array. Require nonempty strings for `id`, `version`,
metadata `title` and `description`, and each question's `question`. Nonempty means that JavaScript
`trim()` leaves at least one character; validation does not rewrite the stored text. Versions are
opaque strings, not required to follow semantic versioning. Require at least one question. Test
`instructions` is a required string and may be empty. Question `instructions` is optional and may be
empty. Missing optional collections mean no entries; explicit null is invalid.

Reject unknown properties in test, metadata, reference, category, question, answer, scoring, and
resource objects. The tables and answer-type definitions enumerate their permitted fields. Never
forward metadata to a model. Question/resource dictionary keys remain unrestricted. Scoring contains
exactly `correct`, `incorrect`, and `skip`. An answer contains `type` and `value`, with `tolerance`
permitted only for `float`. `choices` is permitted only for a `choice` question.

Parse JSON using ordinary `JSON.parse`: duplicate member names resolve to the last value. The
validator sees that resulting object, not overwritten members. This limitation applies to all
objects, including question IDs. Preserve source text in exports so the limitation is inspectable.
Do not implement a second parser to recover textual property order. Invalid JSON is rejected.

### Metadata

Metadata describes the examination for authors and readers. It does not add model instructions or
change grading. These are its only permitted fields:

| Property      | Required | Type                       | Meaning                                                          |
| ------------- | -------- | -------------------------- | ---------------------------------------------------------------- |
| `title`       | Yes      | nonempty string            | Examination display title                                        |
| `description` | Yes      | nonempty string            | Description of the examination                                   |
| `level`       | Yes      | string enum                | Intended educational level; one of the four values defined below |
| `language`    | No       | string                     | Primary examination language tag, validated as described below   |
| `author`      | No       | nonempty string            | Person, organization, or team credited with authorship           |
| `references`  | No       | array of reference objects | Supporting sources and attribution                               |
| `limitations` | No       | array of nonempty strings  | Limits on coverage, assessment method, or interpretation         |
| `categories`  | No       | array of category objects  | Exclusive question classifications for reporting                 |

An absent optional field is unspecified. Explicit null is invalid. Empty arrays are allowed for
references, limitations, and categories. Strings are preserved as authored; validation does not
rewrite them. Authorship is descriptive, not identity verification or proof of reuse permission.
Source attribution belongs in author and reference notes. There is no `source`, `answerPolicy`,
`coverage`, or `questionGuide` metadata field. The question instructions and answer definitions
express the actual answer requirements.

`level` is required and must exactly match one of these lowercase values:

| Value           | Intended scope                                                                                                                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `elementary`    | Primary-school knowledge and skills: basic reading comprehension, arithmetic, and everyday concepts. Includes basic capability checks and examinations targeting a particular elementary grade.             |
| `secondary`     | Middle- and high-school knowledge and skills, including introductory vocational or technical material. Questions may require algebra, broader subject knowledge, or applying concepts across several steps. |
| `undergraduate` | College-level study that builds on secondary education, including disciplinary concepts, methods, and applications normally taught in an undergraduate degree.                                              |
| `postgraduate`  | Advanced, specialized study that assumes undergraduate preparation, including deeper theoretical analysis, advanced professional applications, or research methods.                                         |

Classify the examination by its intended target level. Including prerequisite questions does not
change that target. Put a specific grade, grade range, or narrower audience in the title or
description. There are no `foundational` or `mixed` levels. Free-form labels, alternate casing,
surrounding whitespace, missing values, and non-string values are invalid.

Level describes intended coverage, not a calibrated educational equivalency or a credential earned
by a model's score. The Smoke Test and Grade 5 mathematics examination are `elementary`.

Saved run inspection also accepts the previous nonempty-string level labels, preserving them as
recorded. This exception applies only to reading historical evidence. Loading or preparing an
examination for a new run, including repeating a saved run, requires one of the four current values.

When supplied, `language` must be a Unicode BCP 47 locale identifier accepted by the supported
Node.js runtime's `Intl.Locale`, with a primary language recognized by
`Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' })`. Use tags such as `en`, `en-US`,
`es`, or `zh-Hant-TW`; regional and script variants are supported. Validation checks tag structure
and the runtime's primary-language name data, not an online registry or the language of the actual
question text. It does not independently verify region/script/variant registration. Missing language
stays unspecified; it is never inferred as English. `und` is not an explicit language selection;
omit the field when unknown. Do not limit accepted languages to a project-maintained shortlist or
silently canonicalize the stored tag. See the
[ECMAScript internationalization specification](https://tc39.es/ecma402/2026/#sec-intl.locale) for
the runtime's language-tag syntax.

#### References

Each reference permits exactly these fields:

| Property | Required | Type            | Meaning                                                                |
| -------- | -------- | --------------- | ---------------------------------------------------------------------- |
| `title`  | Yes      | nonempty string | Source title                                                           |
| `url`    | Yes      | string          | Absolute HTTP(S) URL, without credentials or literal whitespace        |
| `note`   | No       | nonempty string | How the source was used, such as coverage guidance or adapted material |

Require URL parsing to succeed and an explicit `http://` or `https://` scheme. Links may include
queries and fragments. Validation never fetches a reference or establishes its accuracy,
availability, endorsement, or permission to reuse content. Reference documents are not model
resources; use the separate `resources` contract for text the model needs to answer a question.

#### Categories

Each category permits exactly these fields:

| Property      | Required | Type                      | Meaning                                 |
| ------------- | -------- | ------------------------- | --------------------------------------- |
| `name`        | Yes      | nonempty string           | Category display name                   |
| `description` | No       | nonempty string           | Description of what the category covers |
| `questionIds` | Yes      | nonempty array of strings | Assigned question IDs                   |

Category names must be unique after trimming and lowercasing for comparison; stored names are not
modified. Reserve `Uncategorized` under the same comparison for the application's generated group of
unassigned questions. Authors do not list that group themselves.

Every assigned ID must reference an existing own key in `questions`, using exact, case-sensitive
equality. IDs retain the general identifier rules, including empty or unusual strings. Reject
duplicate IDs within one category and across categories. Questions need not be assigned: the
unassigned remainder is Uncategorized, including all questions if categories are absent or empty.
For subset runs, category results use only the questions selected for that run. Derive counts from
membership and recorded outcomes; never store redundant coverage counts. Empty categories in a
particular run need not be shown. Categories affect neither question order nor scoring, and their
array order is only a reporting presentation order. Overlapping learning objectives are not part of
this contract. The run page derives live category summaries and can group questions by category,
with outcome filtering in either category or ask order, using the recorded snapshot and included
questions.

```json
"categories": [
    {
        "name": "Fractions",
        "description": "Operations on fractions and their applications.",
        "questionIds": ["A1958B", "AFCD04"]
    }
]
```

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

| Property       | Type             | Meaning                                             |
| -------------- | ---------------- | --------------------------------------------------- |
| `question`     | string           | Question text                                       |
| `instructions` | string           | Question-specific instructions, when supplied       |
| `answer`       | object           | Required answer definition                          |
| `explanation`  | string           | Optional reviewer-only worked solution or reasoning |
| `choices`      | array of strings | Options for a `choice` answer                       |
| `resources`    | array of strings | Optional references to test-level resources         |
| `scoring`      | object           | Optional complete override of test-level scoring    |

Question text and the answer are required. Choices are required for `choice` answers.
Question-specific instructions are optional strings.

`explanation` is an optional nonempty string. When present, it must contain non-whitespace text;
null, empty strings, and other types are invalid. Preserve its exact text and line breaks. Authors
may record a worked solution, the reasoning behind the answer, relevant assumptions, or why other
choices fail. Refer to choice text rather than presentation letters, which can be shuffled. This is
reviewer material, not instructions for the examinee and not executable code or a grading rule. The
`answer` definition alone determines correctness; an explanation cannot override it.

Explanations remain in the source JSON, downloaded definitions, and full examination snapshots in
saved results. They are optional for every answer type; existing definitions without them remain
valid under `standard-1`. Adding or revising explanations requires an identifiable examination
version, and changes the source fingerprint. It does not change the prompt or grader version.

Never send the answer definition, explanation, full test object, or private grading material to the
model. Only transmit applicable instructions, question text, presented choices, referenced
resources, and the run context permitted by the administration mode. Communicate applicable point
values and answer requirements without revealing which answer is correct.

## Resources

An optional top-level `resources` object holds reusable material. `standard-1` supports literal
`text` resources and local PNG/JPEG `image` resources:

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
fetching external material. Audio and video are not implemented. Other types require a documented
format contract.

Each resource has exactly `type` and `value`. For `text`, `value` is a literal string (possibly
empty). For `image`, it is a relative local path such as `resources/arka/T-1.jpg`, resolved from the
examination JSON's directory. Image bytes are not embedded in definitions. See
[local image resources](multimodal.md) for validation, limits, portability, modality selection,
fingerprinting, and saved evidence. Images may accompany any supported answer type. A question
resource list contains string IDs and is presented in its listed order, including any repeated
reference. An absent or empty list presents no resources.

## Answers and grading

Each answer has a required `type` and `value`. Grading is deterministic, evaluates the complete
model response, and applies only the allowances documented below. Preserve the raw answer separately
from the string used for matching. Trim leading and trailing whitespace before grading; do not
correct spelling, strip prose, extract a correct substring, or apply discretionary credit. Trimming
means JavaScript `String.prototype.trim()`; do not normalize Unicode or internal whitespace. An
explicit empty or whitespace-only answer is incorrect, even if an authored pattern matches empty
text. Missing answer content is an execution condition, not an empty string.

| `type`    | `value` | Matching rule                                                                                         |
| --------- | ------- | ----------------------------------------------------------------------------------------------------- |
| `pattern` | string  | Full-response JavaScript regular-expression match                                                     |
| `integer` | number  | Complete integer response with exact integer equality                                                 |
| `float`   | number  | Complete finite numeric response within the default rounding allowance or explicit absolute tolerance |
| `choice`  | string  | Case-insensitive match to the display identifier of the correct presented option                      |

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
that cannot be weakened by an author's alternation or partial-match expression. Use Node.js 24
JavaScript RegExp syntax, no externally supplied flags, and a noncapturing wrapper with absolute
start and end checks. An equivalent expression is `^(?:PATTERN)(?![\s\S])`; do not rely on `$`,
which can match before a final line terminator. Validate both the supplied pattern and the wrapped
expression. Scoped modifiers such as `(?i:...)` are permitted; there is no implicit case folding.

Pattern evaluation must be bounded outside the main execution thread. A pattern timeout is an
application failure without a grade, not an incorrect response. Its proposed default and recording
requirements are in [administration contracts](administration.md).

In the example, `Abraham Lincoln`, `Abraham lincoln.`, and the same answers surrounded by whitespace
are accepted. `The president was Abraham Lincoln.` is incorrect.

### Integer and float

```json
"answer": {
    "value": 42,
    "type": "integer"
}
```

Accept `42`, `+42`, and `0042`, but reject `42.0`, `42.`, `4.2e1`, and `The answer is 42` for this
integer answer. After outer trimming, require an optional ASCII `+` or `-` followed by one or more
ASCII digits, with no other characters. Leading zeros are permitted. Both the expected value and the
submitted mathematical integer must lie between -9007199254740991 and 9007199254740991, inclusive.
Validate submitted bounds without first rounding to a JavaScript Number. Negative zero and positive
zero compare equal. No prefix parsing or coercion of answer-key strings is permitted.

```json
"answer": {
    "value": 9.81,
    "type": "float",
    "tolerance": 0.01
}
```

The optional `tolerance` is an absolute, finite, nonnegative number. The inclusive criterion is the
absolute difference between the response's numeric value and the expected value being no greater
than the tolerance. With no tolerance, use the default rounding allowance defined below. Reject
partial numeric responses and nonfinite numbers. If representation, decimal places, or significant
figures are being assessed, use a `pattern` instead.

After trimming, the entire float response must follow this grammar (ASCII characters):

```text
sign       := "+" | "-"
digits     := one or more characters from "0" through "9"
mantissa   := digits ["." [digits]] | "." digits
exponent   := ("e" | "E") [sign] digits
float      := [sign] mantissa [exponent]
```

Thus `+2.5`, `02.50`, `.5`, `5.`, and `25e-1` are valid syntax. Reject hexadecimal, digit
separators, commas, internal whitespace, `NaN`, `Infinity`, and trailing prose. After the processing
limit checks below, require finite Number conversion, but do not use the rounded conversion for
grading. Compare the original submitted decimal quantity. Signed zeros compare equal.

### Float comparison policy

When `tolerance` is omitted, use this default absolute allowance:

```text
allowedDifference = max(1e-12, abs(expectedValue) * 1e-12)
correct = abs(submittedValue - expectedValue) <= allowedDifference
```

This combines an absolute floor with a relative allowance. Define the absolute and relative defaults
once as named constants, rather than scattering numeric literals through the implementation. These
are grading-policy defaults, not measured endpoint properties. Record their values and the effective
per-question allowance in results. Changes require an identifiable grader revision.

An explicit `tolerance` replaces the default completely. It remains an absolute, finite, nonnegative
value. Explicit zero requires exact decimal equality; do not add a rounding allowance to an explicit
tolerance, including at its inclusive boundary. This deliberate authoring distinction is: omitted
means use the standard allowance; zero means require exactness. Only float matching is affected.
Integer, choice, and pattern matching are unchanged.

Use exact decimal arithmetic for the submitted token, allowance calculation, absolute difference,
and inclusive comparison. Interpret authored values using `String(answer.value)` and, when present,
`String(answer.tolerance)`. The JSON parser has already rounded authored numbers to JavaScript
Numbers; their original lexical precision is not recovered. This is not an arbitrary-precision
answer-key format. Do not perform binary floating-point subtraction or add an undocumented epsilon.
Equivalent decimal forms such as `1`, `1.0`, and `1e0` remain equal.

| Expected value | Tolerance setting | Submitted text        | Outcome                                        |
| -------------- | ----------------- | --------------------- | ---------------------------------------------- |
| `0.3`          | Omitted           | `0.30000000000000004` | Correct                                        |
| `0.3`          | Omitted           | `0.3000001`           | Incorrect                                      |
| `1`            | Omitted           | `1.000000000001`      | Correct, inclusive default boundary            |
| `1`            | Omitted           | `1.0000000000011`     | Incorrect                                      |
| `1`            | `0`               | `1.00000000000000001` | Incorrect                                      |
| `0`            | Omitted           | `1e-12`               | Correct                                        |
| `0`            | `0`               | `1e-400`              | Incorrect; do not round submitted text to zero |
| `1000000`      | Omitted           | `1000000.000001`      | Correct, default allowance is `0.000001`       |
| `2.5`          | `0.01`            | `2.49` or `2.51`      | Correct, inclusive explicit boundary           |
| `2.5`          | `0.01`            | `2.5100000000000001`  | Incorrect; no extra default allowance          |

The absolute floor treats quantities within `1e-12` of zero as equal to zero. Examinations assessing
smaller quantities should supply a smaller explicit tolerance or explicit zero. Use `pattern` when
representation, decimal places, or significant figures are the assessment target.

### Numeric processing limits

For integer and float responses, limit the trimmed numeric token to 4096 characters. For float
syntax with an exponent, limit its mathematical absolute magnitude to 10000. A larger token or
exponent is an application-limit failure: retain the response, terminate the affected run, and
assign no grade or points to the question. Do not silently truncate or label it incorrect. Apply the
same limits to a tentative numeric guess; a processing failure leaves the question ungraded.

Check token length before numeric parsing. For otherwise valid float syntax, check exponent bounds
before Number conversion or exact decimal arithmetic, so `1e10001` is a limit failure rather than
merely a nonfinite incorrect answer. Within limits, malformed syntax, out-of-range integers, and
nonfinite float conversion are incorrect answers. These processing limits do not relax matching
rules. Record them as specified in [administration](administration.md).

### Choice

```json
"choices": ["36", "40", "42", "48"],
"answer": {
    "value": "42",
    "type": "choice"
}
```

A choice answer identifies the underlying option by its content, not by a preassigned letter. The
array must contain at least two nonempty strings, and **all options must be distinct** by exact
string equality (case-sensitive, without trimming or Unicode normalization). The answer value must
match exactly one entry. Authors should avoid visually indistinguishable options even when their
strings differ. Generate display identifiers after deciding the option order and retain the
identifier-to-option mapping. For ordinary A–D choices, accept `B` or `b` for the correct identifier
B; reject `B.`, `(B)`, and `The answer is B`. Record the actual presented options and mapping with
the run. Labels are uppercase ASCII `A` through `Z`, then `AA`, `AB`, through `AZ`, then `BA`, and
so on (bijective base 26). There is no separate 26-choice limit. Accept only ASCII letters in an
identifier, case-insensitively, without punctuation. Retain each option's zero-based original array
index as well as its text and presented label.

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
committed-answer accuracy. Apply the following annotated-SKIP grammar before ordinary answer
matching. After outer trimming, a bare case-insensitive `SKIP` is valid. An annotated skip requires
exactly one ASCII space after `SKIP`, an opening `(`, and a final `)`. Everything between those
outer delimiters is the tentative answer; internal parentheses and newlines are literal content, not
balanced syntax. Trim it and require nonempty content. Preserve both the original annotation and
trimmed tentative answer. Grade that tentative answer with the ordinary matcher, not recursively as
another SKIP.

Malformed SKIP syntax is incorrect. For explicit classification, reserve strings beginning with
case-insensitive `SKIP` followed by end of text, whitespace, or `(`. Such strings never fall back to
a pattern match; `SKIP ()`, `SKIP(42)`, and `SKIP  (42)` are incorrect. Other words, such as
`skipper`, are ordinary responses. Valid SKIP forms take precedence even if an answer key would
otherwise accept them. When skipping is disabled, reserved SKIP responses are incorrect and do not
contribute tentative-guess statistics.

A valid `SKIP (B.)` is skipped when allowed; its tentative choice is diagnostically incorrect. A
valid `SKIP (SKIP)` is skipped; its tentative text is matched literally by the ordinary matcher. The
empty-answer rule still applies to ordinary matching.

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

Defaults and endpoint classification are specified in [administration contracts](administration.md).
The [versioned prompt template](prompts.md) defines the actual model-visible material.

Every request begins with the system instructions specified in the prompt contract. Independent mode
includes only those instructions and the current question. Shared mode also retains actual prior
questions and answers, including mistakes. Do not inject scores, answer keys, or reviewer comments.
Do not silently truncate, summarize, or restart history to continue a test. The exam definition
format is unchanged by this administration policy.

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

This example illustrates the core format. It is not a calibrated examination or a measured result.

```json
{
    "formatVersion": "standard-1",
    "id": "example-aptitude",
    "version": "0.1.0",
    "metadata": {
        "title": "Example Aptitude",
        "description": "Original demonstration questions for the general-purpose format.",
        "level": "elementary"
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
            "explanation": "Six groups of seven contain 7 + 7 + 7 + 7 + 7 + 7 = 42 items.",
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

## Related contracts and review boundary

The [administration contract](administration.md) defines defaults, endpoint outcomes, remaining
review decisions, and smoke acceptance checks. The [prompt contract](prompts.md) defines the
approved, implemented model-visible template. The [result contract](result-format.md) specifies the
proposed separate export format. Grading follows the approved rules; outstanding scheduling
decisions remain documented in the administration contract.

The README summarizes the agreed requirements. Changes to grading or administration meaning require
an identifiable contract/grader or prompt revision and disclosure in results; never silently
reinterpret historical exports.
