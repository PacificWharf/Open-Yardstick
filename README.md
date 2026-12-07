# Open Yardstick

**Competence is not proprietary.**

Open Yardstick is an open-source Node.js and Express application for comparing language-model chat
endpoints through clear, repeatable, exam-style tests. It pairs an accessible local testing harness
with openly inspectable test materials, grading rules, and benchmark results.

The project asks a practical question: **Which models meet a defined standard of competence, under
what conditions, and at what cost?**

**Project identifier:** `open-yardstick` — the intended repository and npm package name.

**Status:** Initial development. Examination loading, `standard-1` validation and grading, offline
preparation, prompt construction, and single-examination execution are implemented. The browser
supports model discovery, run setup, progress, cancellation, local history, and single-run JSON
download, repeated-run batches, and comparison of settled local runs. Multi-model scheduling and
result import remain future work. `standard-1` also supports local PNG/JPEG resources, modality
selection, multimodal Chat Completions requests, and self-contained saved image evidence. See
[image resources and portability](docs/multimodal.md). The broader scope below describes the
intended application.

See [local run history and download](docs/local-run-history.md) for end-of-run saving by default,
optional checkpoints every N questions, interrupted-run recovery, retained history, confirmed
deletion, and the single-run JSON format. Run history can be filtered by examination and recorded
model, with a visible matching-run count.

See the [grading implementation](docs/grading.md),
[preparation API](docs/administration.md#offline-preparation-api),
[endpoint adapter](docs/administration.md#adapter-api), and
[browser run API](docs/administration.md#browser-run-api).

See [saved run comparison](docs/run-comparison.md) to compare multiple runs of the same examination,
including different models, administration conditions, and question subsets. Open **Compare runs**
in the header, choose an examination, select and arrange runs, then choose **Compare selected**. Run
history retains its inspection-only cards. Questions are grouped by category and ordered by ID, with
colored outcome symbols and filters for consistent outcomes or any incorrect answer. The comparison
also includes a category table with correct/graded counts for each run, green when all are correct
and yellow otherwise.

The implementation contracts are [test formats](docs/test-formats.md),
[administration and endpoints](docs/administration.md), [prompt construction](docs/prompts.md), and
[result JSON](docs/result-format.md). Definition validation, grading, preparation, and the exact
`standard-1-prompt-3` template are approved for this incremental implementation. Single-run
execution and cancellation are also approved. [Repeated-run batches](docs/repeated-runs.md) support
1–20 sequential runs of one prepared examination and connection. Multi-model/battery scheduling
remains deferred; the complete result export contract remains proposed.

## Benchmark highlights

**No model benchmark results have been published yet.** This section will contain a few measured
highlights, with links to full reports and their underlying run records once they are available.

The front-page summary will identify the test and version, model configuration, score and question
count, abstentions, reported token usage, and timing. Detailed reports will explain the conditions
behind those numbers. Multiple models achieving a perfect score is a meaningful result.

See the [full benchmark results](benchmarks/README.md) and
[benchmark methodology](docs/methodology.md) for the comparison protocol, reporting plan, and
submission approach. This placeholder will be replaced with actual results.

## Why this project exists

A model's ability to solve an exceptional research problem does not tell every user whether that
model offers a useful improvement for their everyday work. Familiar academic subjects and levels
provide another way to examine model capability: can a model consistently answer questions that a
person with a particular level of education or subject knowledge would be expected to handle?

This project supports fixed, understandable tests spanning elementary material through postgraduate
challenges. Tests can remain useful after several models achieve excellent scores. If two models
answer every question correctly, the next useful comparison includes how consistently they do so,
how long they take, and how many resources they consume.

A perfect score using 20,000 tokens and a perfect score using 20 million tokens should both remain
perfect scores. Their resource requirements should be visible alongside those scores.

The project does not assume that a small open-weight model will match a frontier model, or that a
frontier model will justify its additional cost. The tests should produce evidence for either
outcome.

## Project scope

The application is intended to:

- Provide a friendly local browser interface served by Express.
- Connect to configurable local or hosted model chat endpoints.
- Load JSON test definitions with any accompanying local resources and validate them before
  execution.
- Organize tests into batteries covering different subjects and levels.
- Administer questions independently or in a growing conversation.
- Present multiple-choice options in their authored order or a randomized order.
- Grade complete responses using explicit, deterministic answer rules.
- Preserve model responses and automated outcomes for human inspection.
- Report correctness, completion, timing, token usage, and other available resource measurements.
- Export results as JSON and support reviewing saved results without running the test again.

Keep the application straightforward to run and contribute to. It should not require a database,
application user accounts, a hosted results service, or persistent credential storage.

### Outside the initial scope

- Training, fine-tuning, downloading, or serving the models themselves.
- Official exam administration, certification, or credentialing.
- Converting arbitrary question accuracy into official exam scores, human percentiles, or IQ scores.
- Subjective essay grading or another model deciding whether a response deserves credit.
- Human overrides that change an automated score after inspecting the response.
- A universal intelligence ranking that hides differences between subjects and test conditions.

Specialized assessments can be added through their own formats when there is a concrete need.

## Scope of the tests

Test batteries may cover elementary knowledge, secondary-school aptitude, undergraduate subjects,
professional fundamentals, and postgraduate material. The initial general-purpose format focuses on
questions with an objectively checkable answer, including patterns, integers, floating-point
numbers, and multiple-choice selections.

Use original questions or material that is appropriately licensed for its intended use and
distribution. SAT, ACT, MCAT, and FE may inform subject coverage or the idea of a familiar standard,
but this project does not bundle those organizations' proprietary question banks or claim their
endorsement. A score on an original exam-style test is a score on that test, not an official result
from the organization that inspired it.

Each test should explain its subject coverage, intended level, source, and limitations. Question
quality and answer-key accuracy are part of the work: a well-functioning runner cannot make an
ambiguous or incorrectly keyed question into a useful assessment.

Adding a harder battery should add another measurement. It should not erase what an earlier test
established or change previously recorded results.

The [SKA implementation plan](docs/ska/README.md) defines eight high-school-level exams with 200
questions each and 1/0/0 scoring, including subject coverage, category allocations, and image
authoring guidance.

Changes to questions, instructions, answer keys, or grading rules require an identifiable new test
version. Document corrections and retain earlier results with their original versions so readers can
understand what was measured and any known limitations.

## Test definitions

Each test lives in its own self-contained JSON file. The file contains its metadata, instructions
for the model, questions, and answer definitions. Questions may also include an optional
`explanation` containing a worked solution or answer reasoning for reviewers. It is preserved in the
JSON and saved examination snapshots, excluded from model prompts, and never used for grading.

Questions are stored in an object keyed by short lookup codes, such as `A7C2F9`, rather than in an
array. Identifiers are arbitrary valid JSON object keys, unique within the question object and
stable after assignment. Six-character IDs are an authoring convention, not a format restriction.
The test identity, test version, and question key identify an item. Resource IDs follow the same
convention.

Metadata requires a title, description, and intended level: `elementary`, `secondary`,
`undergraduate`, or `postgraduate`. Choose the examination's intended target level; describe
specific grades or ranges in its title or description. Optional language tags, author, structured
references, and limitations describe the examination without entering model prompts. Optional
categories assign question IDs to exclusive reporting groups; unknown or duplicate assignments are
invalid, and unassigned questions are Uncategorized. Category counts are derived rather than
authored. See the [metadata contract](docs/test-formats.md#metadata) for field shapes and
validation. Run results include a collapsed category breakdown with live outcome counts. Questions
can be displayed in ask order or grouped by category, with an outcome filter in either view.

Saved runs retain their original level labels; newly loaded exams must use the standardized values.

The examination library lists Custom Exams first, followed by Bundled Exams, with titles and
descriptions from their JSON metadata, with a divided footer showing level and calculated question
count. Each exam's inspection page has an actions menu beside its title with **Download JSON**,
downloading the original loaded source text, including metadata, references, questions, and answer
keys. This works for both bundled and saved custom exams. A level selector below the page heading
filters both groups, defaulting to All levels. Cards fade and slide when filtered, with immediate
visibility changes for reduced-motion settings or browsers without the required animation support.
Each card opens a dedicated inspection page. Custom Exams remains visible even when empty, with
**Create** and **Upload** links beneath its heading. Create opens a placeholder for a future exam
editor. Upload opens a dedicated page for drag-and-drop or file selection, validation, and an
explicit **Add exam** confirmation before saving locally; invalid files never enter the library. The
examination inspector builds an overview directly from the loaded JSON: title, description, version,
level, language (unspecified when absent), optional author, category counts, scoring, and optional
limitations. Category counts include any Uncategorized remainder. The scoring overview shows default
point values and identifies questions with different scoring; all-correct points include those
overrides. Instructions and question inspection remain available below the overview. There is no
separately maintained examination overview document required by the application.

Question inspection displays the correct choice in green text. Numeric answers and accepted text
patterns are shown directly; decimal answers use `value ± tolerance`, including the effective
default rounding allowance. Points appear on a question only when they differ from the examination
defaults.

When a question includes an `explanation`, its inspection card offers a collapsed **Answer
explanation** section. Expand it to read the author's reasoning or worked solution, with line breaks
preserved. Questions without an explanation omit this section.

The question list can be searched by ID or question text and filtered by category and required
modalities. **Text** and **Image** checkboxes are both enabled initially. Text selects questions
without non-text resources; Image selects image-dependent questions. Filters combine, with a visible
matching-question count, an empty state, and **Reset filters**. Question numbering and order remain
unchanged. These inspection filters do not change the examination or run setup. Run review offers
the same filters within that run's selected questions, combined with its outcome filter and existing
sort order. Outcome-menu counts reflect the search, category, and modalities; the visible count also
includes the outcome filter. Run scores and category totals remain unchanged. Reset filters restores
all planned questions, including unanswered ones. Viewing filters and open question cards survive
live refreshes; filters also carry over between runs in a repeated batch.

Question inspection and comparisons provide a collapsed **Sources and licenses** entry for source
references, including complete license and adaptation notes. Inspection shows the author in its
overview; comparison includes it in the credits when present. Run results keep these credits in
**Run configuration**, without a separate credits section. Saved-run views use their recorded
examination metadata; credits are not added to model requests or pages that only list examinations
or runs.

Run review and comparison question details show reference links above the question when it uses
shared passages. Each link opens the recorded reference in a reusable modal, keeping long passages
out of the question cards. Close the modal with **Close** or Escape to return to the question.

### Format selection

`formatVersion` selects the validation and execution rules for the file. It is an exact format
identifier, not a number that the application compares to infer compatibility.

For example, a general-purpose format and a specialized format may coexist. A specialized format
does not have to replace or extend every earlier format. Each supported identifier maps to a known
format handler that owns its rules. Unsupported identifiers must produce a clear load error.

Keep the format identifier separate from the test's own content version:

- `formatVersion` identifies how to interpret and administer the file.
- `version` identifies a revision of that particular test's questions, instructions, and answer
  keys.

Shared application functions can handle endpoint access, measurements, and result exports without
scattering format-specific compatibility checks throughout the application.

### Illustrative test file

This example shows the intended structure. The complete contract for the first supported format,
including parsing and validation rules, is documented in the
[test-format specification](docs/test-formats.md).

```json
{
    "formatVersion": "standard-1",
    "id": "general-aptitude",
    "version": "0.1.0",
    "metadata": {
        "title": "General Aptitude",
        "description": "Original example questions for demonstrating the format.",
        "level": "elementary"
    },
    "instructions": "Answer each question exactly as instructed.",
    "scoring": {
        "correct": 1,
        "incorrect": -0.25,
        "skip": 0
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
        }
    }
}
```

The answer definition uses `value` and `type`. The initial types are:

| Type      | Intended grading behavior                                                                                                   |
| --------- | --------------------------------------------------------------------------------------------------------------------------- |
| `pattern` | Match the complete response against the supplied regular expression.                                                        |
| `integer` | Require a complete integer response with the expected value.                                                                |
| `float`   | Require a complete finite numeric response; use the documented rounding allowance unless an absolute tolerance is supplied. |
| `choice`  | Resolve the submitted display identifier to the option presented during that run.                                           |

Regex modifiers belong inside the pattern where supported by the documented JavaScript syntax. There
is no separate answer-level flags field. The supported Node.js version must accommodate the pattern
syntax allowed by the format.

The model receives the question, applicable instructions, and permitted context. Answer keys and
private grading information stay outside model requests, even though they share the same source
file.

### Shared resources and validation

An optional top-level `resources` object defines reusable reference material. Questions may
reference resources by ID. The format supports literal text and local PNG/JPEG image resources.
Bundled images belong in `tests/resources/<exam-id>/`, with paths relative to the examination JSON;
copy the JSON and resource directory together. See [local image resources](docs/multimodal.md) for
the format, validation limits, and portability requirements. Separate subject examinations replace
the need for a sections property.

Validation must happen before issuing any model requests. Check the required metadata, question
structure, supported answer types, values, patterns, choices, and any scoring settings defined by
the selected format. Pattern answers must compile. Choice answers must resolve unambiguously.

Report errors with useful paths or question codes so authors can fix the file. Invalid test content
must not be recorded as a model failure.

## Administration modes

The test definition and the run configuration are separate. The same question set can be
administered under different recorded conditions without rewriting its answers. Users may select all
questions, specific IDs, or a random sample. Question order is either default object iteration or
randomized; JSON object keys have no authored ordering guarantee. Prepare the sequence once and use
it consistently across models in the comparison. Do not parse source text to recover key order.
Label subset results explicitly and retain the actual question selection and sequence.

### Conversation context

- **Independent:** Every request contains system instructions and the current question, with no
  previous question or answer.
- **Shared conversation:** Every request contains system instructions, earlier questions and actual
  model answers, then the current question.

Messages use the [plain-text prompt template](docs/prompts.md). No preliminary acknowledgment is
requested. Each question uses one completion request; system instructions contribute to that
request's input tokens. The endpoint's chat template must support system messages.

Shared-conversation runs must not feed grades, corrected answers, or reviewer observations back to
the model. Each model accumulates its own response history.

The harness should not silently discard history, summarize it, or restart a conversation to continue
a run. Record context-limit failures and any explicitly configured history-management behavior. This
mode measures behavior as conversation context grows; it does not, by itself, diagnose the internal
cause of a later error.

### Multiple-choice presentation

Store choices in an array in their authored order. Generate display identifiers such as A, B, C, and
D after selecting the presentation order. The answer key identifies the underlying correct option,
not a hardcoded display letter.

In the example above, `42` might be C in an authored presentation and A in a shuffled presentation.
Both must resolve to the same correct option. The format requires at least two nonempty options, all
distinct by exact string equality. The answer identifies one option by its exact text. Labels
continue after Z as AA, AB, and so on.

Randomized runs must retain their actual presented choices and identifier mappings. Controlled model
comparisons should use the same presentation for corresponding questions and repeats. Record a seed
when one is used, as well as the resulting order. Avoid position-dependent options such as "all of
the above" in questions intended for shuffling.

These two controls allow four basic comparisons (independently of question selection, order, and
SKIP settings):

| Conversation mode   | Choice order |
| ------------------- | ------------ |
| Independent         | Authored     |
| Independent         | Shuffled     |
| Shared conversation | Authored     |
| Shared conversation | Shuffled     |

Retain the question sequence and relevant generation settings with every result. Keep repeated runs
separate rather than reporting only the best attempt.

## Grading and human review

Instruction following is part of the assessment. If a question requires only a person's first and
last name, a sentence containing the correct name does not satisfy that requirement.

Grade the complete response using the declared rules. Trim surrounding whitespace; otherwise apply
only explicitly defined matching rules, including case-insensitive choice identifiers and any
allowances expressed in a pattern. Do not search for a correct fragment inside a noncompliant
response, repair an answer, or use a second model to award discretionary credit.

Committed answers receive a deterministic correct or incorrect outcome. Preserve the raw response,
the rule used, and the automated result. Human reviewers can inspect the evidence and add
observations, but review must not change the original score.

### Scoring and SKIP

Every test requires a `scoring` object containing `correct`, `incorrect`, and `skip` point values.
All three must be finite numbers; fractional and negative points are permitted. A question may
provide its own complete scoring object to override the test-level values. No partial overrides or
implicit point defaults are allowed.

The run-level boolean `allowSkip` determines whether the model may abstain. When enabled, `SKIP` or
`SKIP (<answer>)` is a skipped response; the keyword is case-insensitive. A tentative answer may be
graded diagnostically using the normal matcher but earns only the applicable skip points. A SKIP
when disabled is incorrect. Communicate the applicable rules and scoring consequences to the model.

Keep counts of correct, incorrect, and skipped questions separate from net points, committed-answer
accuracy, and tentative-guess accuracy. See the [test-format specification](docs/test-formats.md)
for matching and scoring details.

### Incomplete runs

Question request errors are recorded separately from incorrect answers and skips. By default,
execution continues with the next question; setup also offers a stop-on-error policy. Record the
chosen policy in each run. No automatic retries, silent recovery, or resume functionality are
provided. Storage and internal grading/application failures still stop execution. A user may cancel
a run or start a new run manually. Terminal run statuses remain `completed`, `failed`, and
`cancelled`; a completed run with errored questions displays **Completed with errors**.

Retain completed question results, partial points, collected measurements, the failure details and
question ID where applicable, and all unanswered question IDs. Failed requests receive neither
grades nor points. Runs with errors have no final examination score: show points earned, the
graded/planned count, and the error count together, retaining the planned denominator. A completed
intentional subset is distinct from incomplete grading and from a fully graded full examination. In
shared mode, omit errored exchanges from subsequent requests while retaining their exact evidence.
Existing saved results retain their original outcomes and stop-on-error policy.

## Results and resource measurements

Correctness is one part of a result. Record the resources required to achieve it.

| Measurement                 | Intended record                                                         |
| --------------------------- | ----------------------------------------------------------------------- |
| Response time               | Elapsed time from sending a request to receiving its complete response. |
| Input tokens                | Provider-reported input usage for each request.                         |
| Output tokens               | Provider-reported generated-token usage for each request.               |
| Reasoning and cached tokens | Separate breakdowns when the endpoint supplies them.                    |
| Request attempts            | One completion per question, including system instructions; no retries. |
| Completion status           | Normal completion, applicable limits, or request errors.                |
| Estimated cost              | An estimate based on available usage and a declared price schedule.     |

Preserve available endpoint response data for inspection, including usage and completion metadata.
Normalize usage without double-counting nested breakdowns. Missing measurements remain unavailable;
they must not become zero-cost or zero-token successes.

Summaries should include per-question outcomes, examination or battery results where defined, total
reported input and output tokens, elapsed run time, and useful response-time summaries. Distinguish
total run duration from summed request duration when requests overlap.

For shared conversations, retain both the input size at each question and cumulative input usage
across the run. These describe different aspects of the experiment.

Save enough context to understand and reproduce a result: test identity and content version,
`formatVersion`, the test content fingerprint, model and endpoint identifiers, actual question and
choice order, conversation mode, generation settings, limits, concurrency, timestamps, raw
responses, and automated grades. Record model revision or quantization information when it is known.

Timing measures the experience of the application, including network and server delays. Cost is an
estimate when its inputs are available. Keep these measurements alongside the score so readers can
judge tradeoffs without an opaque combined ranking.

The proposed [result format](docs/result-format.md) embeds examination source and fingerprints,
prepared presentations, exact nonsecret request bodies, provider evidence, and separate model runs.
A battery retains individual examination scores; it has no combined score. Unknown measurements
remain null, and partial totals include coverage. Imports never silently repair or regrade evidence.

## Benchmark publication

The root README should remain an introduction with a small set of benchmark highlights. Full
comparisons, methodology, and the JSON evidence belong in separate repository files. Publishing
these files alongside the source keeps results available without adding a database or hosted results
service to the application.

### Planned repository layout

The paths below describe the intended layout. The [test-format specification](docs/test-formats.md),
[benchmark index](benchmarks/README.md), and [methodology](docs/methodology.md) are available for
review. Detailed reports and the results directory will be added as benchmark evidence becomes
available.

| Path                   | Purpose                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------- |
| `README.md`            | Project overview, local setup, and a few highlights linking to detailed reports.    |
| `benchmarks/README.md` | Full benchmark comparisons organized by examination and test conditions.            |
| `benchmarks/results/`  | Raw JSON run exports supporting the published comparisons.                          |
| `tests/`               | Self-contained examination JSON files; these are tests for the models.              |
| `docs/methodology.md`  | How runs are administered, scored, compared, and selected for publication.          |
| `docs/test-formats.md` | Supported `formatVersion` identifiers and their validation and execution contracts. |

The highlights section links to the benchmark index and methodology. Each published highlight should
also link to the detailed report and supporting run records.

### Compare examinations and conditions

Organize comparisons around a named test, its content version, and its administration conditions.
Keep independent-question runs distinguishable from shared-conversation runs, and authored choice
orders distinguishable from shuffled ones. Compare models using the same questions, declared grading
rules, and recorded presentation settings.

Reports should expose the information needed to interpret a result:

- The examination, content version, and links to the test definition and methodology.
- The model and endpoint identifiers, model revision and quantization when known, and relevant
  generation settings, reasoning settings, limits, and concurrency.
- Correct, incorrect, skipped, and unanswered counts; the total planned questions; completion
  status; and any explicitly defined points-based scoring policy.
- Response-time summaries, elapsed run time, reported input and output tokens, available usage
  breakdowns, and estimated cost with its pricing basis.
- Run dates, repeated attempts, and relevant hardware and serving-software details for local models
  when available. Clearly identify unavailable or undisclosed information.
- Who conducted the run and links to the exported JSON containing responses, grades, and conditions.

Resource measurements should retain their meaning: report provider token counts, distinguish local
hardware from hosted services, and explain the basis of timing and cost comparisons. Report repeat
counts and variability when multiple runs are available. Every published highlight should be
traceable to its source runs, and the selection approach should be documented in the methodology.

If several models reach the same score, publish that outcome. Accuracy, consistency, speed, token
use, and cost can each answer a different practical question. Additional difficult batteries can
explore further capabilities while earlier standards and their results remain available.

Results establish performance on the named tests under the recorded conditions. Broader claims about
a model's capabilities require evidence beyond a single examination.

### Maintainer and community results

The planned contribution workflow is to accept benchmark reports and their JSON exports through
GitHub pull requests. Submissions should identify the test version, model configuration, run
conditions, and person or group that conducted the run.

Label maintainer-run results and community-submitted results clearly. Record whether a submission
has been reviewed and whether its findings have been independently reproduced. Reviewing a JSON
export does not establish independent reproduction of the run.

Human review can check completeness, flag problems, and add observations while preserving the
recorded automated grades. Keep credentials out of submitted exports, just as for local exports.

As results accumulate, Markdown tables can be generated from the exported JSON to keep the published
summaries consistent with their evidence. This is a future convenience; manually maintained reports
are sufficient to begin publishing results.

## Local execution and persistence

Live runs remain in memory and save to a per-user application-data folder when completed, failed, or
cancelled. Optional **Save every N questions** checkpoints retain partial progress; the default is
end-only saving. A crash loses everything after the last successful save, or the entire run if none
exists. Recovered running checkpoints appear as **Interrupted** and cannot resume. Saved records
remain until explicitly deleted. **Download JSON** also works for unsaved evidence.

Defaults are `%LOCALAPPDATA%/Open Yardstick/runs` on Windows,
`~/Library/Application Support/Open Yardstick/runs` on macOS, and
`$XDG_DATA_HOME/open-yardstick/runs` (or `~/.local/share/open-yardstick/runs`) on Linux. Set
`YARDSTICK_RUNS_DIR` to an absolute path to override this. Run history shows the resolved folder.
Only one app process can own a local history directory at a time. Storage failures are visible; a
failed checkpoint stops further model requests. See the
[storage contract](docs/local-run-history.md).

The browser stores only the last reviewed connection preferences in local storage. Save policy
defaults to end-only on fresh setup pages; **Repeat run** copies the previous run's save policy.
Importing downloaded result files is deferred.

Saved history and downloads use one self-contained JSON file with a summary near the top. The file
stores the original examination source, run configuration, and system instructions once, followed by
ordered question evidence. Exact question prompts and actual answers reconstruct the submitted
conversation without repeating earlier messages inside every request. Original response bodies,
including malformed or partial bodies, remain available alongside extracted answers and normalized
measurements. No answer is regraded when a file is opened. This early-development format change does
not migrate previous result files; incompatible files remain untouched and appear as unreadable
history entries.

API keys, authorization headers, and other credentials must remain transient. Exclude them from
browser persistence, saved configurations, logs, and exported result files.

The application runs locally, but a configured endpoint may be remote. Model requests send the
applicable instructions, questions, and conversation context to that endpoint.

## Running locally

Examination inspection works without a model endpoint. Model discovery contacts the configured
server only when requested; examination requests begin only after **Start run**.

### Prerequisites

- Node.js 24 or later, matching `package.json`; verify minimum-runtime compatibility during
  implementation.
- npm with the existing `package-lock.json`; no additional package-manager version restriction is
  established.
- No model endpoint or API credential is needed for examination inspection.

### Setup

1. Clone this repository and open its directory.
2. Install the locked dependencies with `npm ci` if they are not already installed.
3. Use `npm start` or `npm run dev` (Node watch mode).
4. The listener defaults to `127.0.0.1:3636`, with explicit `HOST` and `PORT` environment overrides.
   See [administration](docs/administration.md). When using a private reverse proxy, set
   `ALLOWED_HOSTS` to its comma-separated hostnames (without schemes or ports) to permit run and
   examination API access through those names. This does not change the listener address;
   run-control requests still require the matching browser origin.
5. Open **Examinations** and choose an exam card to inspect it on its own page, or use **Upload**
   under Custom Exams to validate a JSON file and confirm **Add exam**.
6. Inspect the overview, questions, resources, answer keys, and scoring.

### Set up and run an examination

1. Open **Run setup**. Model connection is first: enter the chat server address and optional API
   key, then click **Load Models**. The default address is `localhost:8080`; an omitted scheme means
   HTTP. Explicit HTTPS is preserved. Localhost refers to the computer running Open Yardstick,
   including when the browser is on a phone.
2. Discovery reveals the remaining controls. One model is selected automatically; multiple models
   require a choice. **Refresh models** replaces the main button after successful discovery. Use it
   after switching the model on the server. Discovery lists models; it does not establish a lasting
   connection or prove that chat completion will succeed.
3. Choose a library examination or upload a JSON file. Select all questions, specific question IDs,
   or a random sample; choose conversation mode, question and choice ordering, and whether to allow
   SKIP. Optional generation settings are a JSON object sent as configured. Leave saving at its
   end-only default, or enable **Save every N questions** and enter a positive integer interval.
4. Click **Review run**. This validates and prepares a pending run without sending examination
   requests. Inspect the endpoint, model, question scope, presentation, and request count, then
   click **Start run**. Ten smoke questions use ten requests in either conversation mode.
5. Inspect progress, scores, raw replies, grading details, request/response evidence, token
   coverage, and timing. **Cancel run** stops a pending or active run while preserving committed
   grades and partial evidence. Failed and cancelled runs have no final score. Closing the page does
   not cancel execution. **Run history** lists live and saved runs. Inspect the save status,
   download JSON, or delete a settled run after confirmation. Unsaved pending runs do not survive
   restart.

The application infers `/v1/chat/completions` and `/v1/models` from the server address. The address
must not contain a path, credentials, query, or fragment. **Use a custom chat endpoint** reveals a
path override, and **Custom model discovery path** provides the discovery override. Both paths use
the entered scheme, hostname, and port; changing the server updates both destinations. Merely
revealing the chat override leaves the model list intact if the effective endpoint is unchanged.

Discovery status and errors appear directly below **Load Models**, with failures in the error color.
Other settings remain hidden until discovery succeeds. After failure, **Connection options** opens
custom paths and manual model entry without claiming a successful connection. Manual entry clears
and disables the model dropdown but keeps it visible; unchecking it re-enables the loaded options.
Editing the server address or API key hides settings and clears the model selection. Editing
endpoint paths also invalidates the selection and restores **Load Models**.

The request timeout defaults to **300 seconds per complete response**, for each question, not for
the whole run. **Use a custom request timeout** reveals a seconds input; unchecking it restores 300
seconds. Discovery has a separate fixed 10-second deadline.

Successfully reviewing a run remembers the server address, resolved chat endpoint, and override
checkbox in browser local storage. Old saved endpoint URLs migrate into these fields. Model names,
API keys, discovery path overrides, timeouts, and examination settings are not saved. New setup
pages require fresh discovery or manual model entry, except **Repeat run**, which prefills the
recorded model without contacting the server. **Forget saved connection** asks for confirmation
before clearing the preference and restoring `localhost:8080`. Storage is specific to the browser
and application address; blocking it does not prevent runs.

**Repeat run** on a run page opens setup with the original examination source and recorded
connection, generation, administration, and saving settings. Review or edit them before preparing
and explicitly starting a new run. API keys are never copied. **Load Models** checks what the server
currently serves. Sampling and shuffling run again during preparation; this reuses settings, not an
exact randomized presentation or previous conversation. The original result remains unchanged.

The progress page distinguishes the requested model from names reported in responses, including
missing reports and mismatches. These are server claims, not independently verified identities; name
differences do not change grades. History model labels identify the requested model. Cost remains
unavailable; missing usage is distinct from zero. The single-run download is not a comparison
export.

### Browser routes

| Route                              | Purpose                        | Current state                                               |
| ---------------------------------- | ------------------------------ | ----------------------------------------------------------- |
| `/`                                | Home and workspace navigation  | Available                                                   |
| `/examinations`                    | Examination library and upload | Custom and bundled exam cards, validation, and local saving |
| `/examinations/upload`             | Upload and validate an exam    | File picker, drop zone, and confirmation before saving      |
| `/examinations/create`             | Create or edit an exam         | Editor placeholder only                                     |
| `/examinations/:filename`          | Bundled examination inspection | Metadata overview, questions, and setup link                |
| `/examinations/custom/:key`        | Custom examination inspection  | Saved upload overview, questions, and setup link            |
| `/runs/new`                        | Run configuration              | Discovery, selection, and review                            |
| `/runs/:runId`                     | Run progress                   | Start, cancel, and inspect evidence                         |
| `/batches/:batchId`                | Repeated-run progress          | Review, start, cancel, and follow sequential repeats        |
| `/results`                         | Run history                    | Live and saved runs, including interrupted checkpoints      |
| `/results/compare`                 | Comparison selection           | Choose settled runs without changing Run history            |
| `/results/compare?run=...&run=...` | Saved run comparison           | Multiple settled runs, category groups, outcome patterns    |
| `/results/:resultId`               | Individual result inspection   | Placeholder                                                 |

These are ordinary browser routes supporting direct navigation and refresh. Placeholder routes do
not execute any examination. Each route serves a named HTML file in `public/`: `home.html`,
`examination-library.html`, `examination-detail.html`, `examination-upload.html`,
`examination-create.html`, `run-setup.html`, `run-progress.html`, `results.html`,
`run-comparison.html`, or `result.html`. All pages load `scripts/navigation.js`, which builds the
shared logo, title, and navigation in one place, and share `styles/app.css`. The examination library
loads `scripts/app.js`; its dedicated inspection page loads `scripts/examination-detail.js`. Upload
uses `scripts/examination-upload.js`; Create has no editor logic yet.

Expandable sections share a rotating right/down arrow and a sliding content tray. Reduced-motion
settings make both changes immediate; browsers without intrinsic-size transition support retain
instant content toggles and native keyboard controls.

The saved-result placeholder route does not resolve its identifier. Examination pages resolve exact
bundled filenames or custom storage keys. Run IDs resolve to live runs or validated local history,
and `/runs/:runId` remains the inspection route after a run finishes or the server restarts.
`/results` includes unreadable-file warnings; saved records never offer Start or Resume.

The library discovers regular `.json` files directly inside `tests/`, sorted by filename. It does
not recurse into subdirectories or list symbolic links. Add a file and reload the page to discover
it without changing code or restarting the server. Filenames identify library entries; authored
examination IDs and versions remain unchanged. Library cards display metadata titles and
descriptions and link to `/examinations/:filename`. Invalid or unreadable files remain listed with a
filename fallback and an explanatory label. Loading always validates the current file again and
displays any errors.

`GET /api/examinations` returns `examinations` containing bundled `filename`, `title`, and
`description`, plus `customExaminations` containing `key`, `title`, `description`, and `addedAt`.
Both lists include `level` and derived `questionCount`, null for invalid or unreadable entries.
Custom entries appear newest first. If the custom directory cannot be read, `customError` explains
the failure while the bundled list remains available. `GET /api/examinations/:filename` loads an
exact listed filename (URL-encoded), returning the inspection result and decoded `sourceText` used
to prepare the original examination snapshot; `POST /api/examinations/validate` validates an upload.
Valid bundled and custom inspection responses include `answerTolerances`, mapping float question IDs
to their effective absolute tolerance as decimal strings from the grader's calculation. Both loading
paths use the same examination validator. Missing library entries return 404; invalid definitions
return 422. Arbitrary paths are not accepted by the library endpoint.

Uploads must be UTF-8 JSON without a byte-order mark and are limited to 5 MiB per request. This is
an application upload limit, not a `standard-1` format restriction. The upload page sends the file
to `/api/examinations/validate` first without saving it. After validation, **Add exam** posts that
same file to `/api/examinations/custom`, revalidates it, and saves its exact source in an
`examinations` directory beside the run-history directory, outside the repository.
`YARDSTICK_EXAMS_DIR` may override this with an absolute local path. Only complete files enter the
library; a save failure reports an error. Identical source bytes reuse the existing entry; changed
uploads get separate entries and never overwrite bundled exams or earlier uploads, even if their
authored IDs and versions match. Custom entries survive server restarts and are shared by browsers
using this application server.

Custom exam inspection pages also offer **Delete exam** in that menu, with a confirmation dialog.
Confirmation posts to `/api/examinations/custom/:key/delete` and removes only that saved custom JSON
file, then returns to the library. Saved runs retain their recorded exam source, and downloaded
copies are unaffected. Bundled exams have no delete action or deletion endpoint. Missing custom keys
return 404; filesystem deletion failures return 503 and the dialog allows retry. Invalid custom
definitions can also be removed from their inspection page.

Custom inspection uses `/examinations/custom/:key` and `GET /api/examinations/custom/:key`. Storage
keys are SHA-256 hashes of source text, separate from authored exam IDs. **Set up run** on either
inspection page prefills that examination; setup also groups custom and bundled entries in its
selector. It does not load models or start a run. Direct uploads in Run setup still validate in
memory without adding library entries. When used in a run, the exact source is included in
saved/downloaded evidence. Examination API access uses the local/allowed hosts; adding or deleting
custom exams also requires the application request header and a matching Origin when present. All
interface assets are local, with system font fallbacks and no external font or analytics requests.
JSON parsing uses the documented last-member-wins behavior.

To verify examination inspection manually, load the smoke examination and confirm **10 questions**,
**11 all-correct points**, and **2 resources**. Expand a resource and answer key. Upload a copy with
a duplicate choice, missing resource reference, or unsupported format identifier: it should show a
specific validation error and no new custom entry. The library should remain usable after failure.
Also try malformed JSON. No model requests are involved in these checks.

The library includes `tests/smoke.json` for harness checks and
[`tests/eka-m.json`](tests/eka-m.json), the Elementary Knowledge Assessment — Mathematics (EKA-M),
an original 100-question examination through US grade 5. The mathematics exam contains 40 direct
problems, 40 word problems, and 20 conceptual questions, with explicit answer formats and 1 point
per correct answer (0 for incorrect answers or permitted skips). Its metadata documents language,
authorship, standards references, limitations, and six question categories. The interface also
accepts local JSON files.

[`tests/eka-r.json`](tests/eka-r.json) contains the Elementary Knowledge Assessment — Reading
(EKA-R), a 100-question examination through US grade 5. It combines literary and informational
reading, vocabulary and reference use, and six grammar questions, using 95 multiple-choice and five
one-word responses. Scoring matches EKA-M: 1 point per correct answer and 0 for incorrect answers or
permitted skips. Its metadata includes standards references, public-domain passage attribution,
limitations, and seven skill categories; shared passages are included with each relevant question.

[`tests/eka-s.json`](tests/eka-s.json) contains the Elementary Knowledge Assessment — Science
(EKA-S), an original 100-question examination through US grade 5. It covers life science, physical
science, Earth and space science, and scientific investigation and engineering across eight
categories, using 90 multiple-choice and 10 whole-number responses. Scoring matches EKA-M and EKA-R:
1 point per correct answer and 0 for incorrect answers or permitted skips. Its metadata includes
NGSS coverage references, factual sources, and limitations of text-only assessment. Classroom data
and investigations are illustrative scenarios rather than reported research.

[`tests/ska-m.json`](tests/ska-m.json) contains SKA-M 1.0.0, a 200-question high-school mathematics
exam covering algebra, geometry, trigonometry, statistics, and probability, with 1/0/0 scoring. It
excludes calculus and dedicated precalculus content. Forty questions require images; copy
`resources/ska-m/` with the JSON when moving the exam.

[`tests/ska-s.json`](tests/ska-s.json) contains SKA-S 1.0.0, a 200-question high-school science exam
with 50 questions each in biology, chemistry, physics, and Earth and space science, using 1/0/0
scoring. All questions include reviewer explanations. Forty questions require original figures; copy
`resources/ska-s/` with the JSON when moving the exam.

[`tests/gata.json`](tests/gata.json) contains the General Academic & Technical Assessment (GATA), a
text-only examination inspired by ASVAB subject coverage. The JSON contains its coverage, scoring,
source attribution, reuse terms, and limitations, which the app presents on its inspection page.

[`tests/arka.json`](tests/arka.json) contains the Amateur Radio Knowledge Assessment (ARKA),
December 2026 edition: one undergraduate-level examination of 1,431 active NCVEC questions across
Technician, General, and Amateur Extra reporting categories. It uses 14 public-domain diagrams for
44 image-dependent questions. See [sources and adaptation notes in its metadata](tests/arka.json).
The full pool assesses demonstrated knowledge, including prior training exposure; it does not
reproduce an FCC licensing examination or passing threshold. Regulations are frozen to December
4, 2026. Copy `arka.json` and `resources/arka/` together when moving it.

The separate [`tests/smoke-multimodal.json`](tests/smoke-multimodal.json) exercises text and image
resources with all existing answer types. Run setup includes independent text-only and
image-dependent question checkboxes, both enabled by default, with selected counts and full/subset
status. Figures are available in examination, execution, comparison, and historical inspection.
Image resources are validated before preparation and are always transmitted with selected questions.
There are no model-capability restrictions or image-less fallback requests. Standalone JSON uploads
cannot supply binary files; use the local examination/resource layout described in
[multimodal support](docs/multimodal.md).

Default administration is all questions, authored choices, default question order, independent
context, SKIP disabled, and one run. **Number of runs** accepts 1–20. Multiple runs use the same
prepared questions and order, with fresh conversation state, sequential execution, and separate
saved results. Review shows total planned requests before **Start batch**. Runs completed with
question errors allow later repeats to proceed. A fatal failure, stop-policy request error, save
error, or **Cancel batch** stops further repeats. Closing the browser does not stop execution;
restarting the server loses batch state and does not resume queued work. See
[repeated runs](docs/repeated-runs.md). Generation settings are omitted unless explicitly selected.
Model discovery and chat runs are explicit actions; loading the setup page does not contact the
model server. See the [manual checks](checks/README.md#manual-browser-and-route-checks) for
discovery, execution, and inspection verification.

## Development and contributions

Keep the initial implementation small: Node.js, Express, a browser interface, JSON test definitions,
format handlers, endpoint adapters, and result handling. Add infrastructure when a concrete feature
requires it.

Run `npm test` for core examination and format checks. See the [code-checks guide](checks/README.md)
for test organization, coverage requirements, and the boundary between automated and manual
verification.

Contributions may add questions, improve documentation, support an endpoint, or introduce a format.
Test contributions should explain their intended coverage, use clear questions with checked answers,
and include source and attribution information when applicable. New formats should document their
validation, execution, and grading rules while retaining the common result information needed for
inspection and comparison.

The [test-format specification](docs/test-formats.md) records scoring, SKIP, matching, selection,
ordering, and failure rules. The supporting [administration](docs/administration.md),
[prompt](docs/prompts.md), and [result](docs/result-format.md) contracts define subsequent execution
work. The browser loads definitions, discovers models, prepares and executes individual runs, and
inspects live and saved evidence through the single-examination runner and local history. Sequential
repeat batches are implemented; multi-model/battery scheduling, comparison exports, and result
import remain deferred.

## License

Software and original contributions are licensed under the [MIT License](LICENSE). ARKA's NCVEC
source questions and diagrams are public domain; see the provenance in
[its metadata](tests/arka.json).
