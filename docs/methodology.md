# Benchmark methodology

**Status:** Reporting and comparison methodology; no benchmark results have been published yet.
Single-examination execution, sequential repeat batches, and browser inspection are implemented.
Multi-model scheduling, saved-result export/import, and publication tooling remain future work. This
document defines the comparison principles without claiming that every reporting capability is
implemented.

The [saved run comparison view](run-comparison.md) supports exploratory inspection of existing local
runs, including different models, settings, and subsets. It displays recorded differences without
claiming those runs constitute a controlled benchmark. The planned-comparison principles below still
apply when designing experiments or publishing conclusions.

See the [project README](../README.md) for the project's purpose and scope, the
[test-format specification](test-formats.md) for the technical administration and grading contract,
the [administration contract](administration.md), [prompt template](prompts.md),
[result contract](result-format.md), and [benchmark index](../benchmarks/README.md).

## What a result means

Open Yardstick measures performance on a defined examination under recorded conditions. It asks
whether a model can satisfy an understandable standard of competence and what resources it consumes
in doing so. The objective is not to force models into a universal ranking or to keep making a test
harder until the strongest model wins.

A perfect score remains a perfect score regardless of how many other models attain it. A difference
in token consumption, latency, cost, or reliability can still be worth investigating. Publish those
measurements separately rather than combining them into an opaque intelligence score.

An original examination may resemble the subject matter or difficulty of a familiar human exam, but
its results are not official exam scores, qualifications, human percentiles, or IQ estimates.
Educational level descriptions are intended coverage, not validated claims of equivalence to a
particular credential. A result supports conclusions about the tested material and conditions; it
does not establish competence across an entire profession or discipline.

The [Smoke Test](../tests/smoke.json) is a functional verification examination. Its deliberately
simple questions help establish that the harness works. A perfect result is not evidence of
professional or academic proficiency.

## Examination integrity

Use original or appropriately licensed questions and retain the applicable source and attribution
information. Test authors should identify intended coverage and level, verify answers independently
of the models being evaluated, and avoid unnecessary ambiguity or dependence on unstated facts.

Identify every examination by its ID, content version, `formatVersion`, and content fingerprint.
Retain access to the exact definition used (for example, through an immutable Git revision). Changes
to questions, instructions, resources, answer keys, or grading rules require a new identifiable
version. Do not overwrite earlier benchmark records or silently regrade them. If a defect is found,
flag the affected results, explain the defect, and publish corrected runs under the new version.

Additional examinations can investigate harder material without replacing the standards that earlier
examinations measured.

### Published question pools and modalities

[ARKA](../tests/arka.json) consolidates the complete active public-domain NCVEC amateur radio pools.
Prior exposure through training or study is not a methodological flaw for this examination: a
correct answer demonstrates the requested knowledge. Do not apply contamination penalties,
memorization detection, or recognition-prevention rewrites. Its December 4, 2026 regulatory context
is frozen; later changes require a new edition. ARKA does not administer an FCC licensing test or
apply FCC passing thresholds.

Record modality selection alongside other conditions. Text-only and image-only administrations are
subsets when they exclude examination questions. All selected questions receive their required
resources, regardless of model capability. An inability claim in answer text is graded normally; an
HTTP/transport failure remains an ungraded request error governed by the recorded question error
policy. Never silently drop images from a question to make an endpoint work. Under the explicit
continue policy, shared history omits entire errored exchanges; their evidence remains intact. See
[image administration](multimodal.md) for complete resource fingerprints and self-contained,
deduplicated result evidence.

## Comparison design

Define the comparison before collecting the results. Record the target examination, selected models
and configurations, question selection, administration settings, resource limits, and intended
repeat count. When the purpose is to compare models under equivalent conditions, prepare the
question sequence and choice mappings once and reuse them across models.

The standard format supports the following experimental variables:

| Variable           | Conditions                                             |
| ------------------ | ------------------------------------------------------ |
| Question selection | All questions, specified IDs, or random sample         |
| Question order     | Default iteration or randomized                        |
| Choice order       | Authored or randomized                                 |
| Conversation       | Independent questions or shared conversation           |
| Abstention         | SKIP allowed or disallowed                             |
| Inference          | Recorded endpoint, model settings, and resource limits |

For experiments on a single variable, hold the other controllable settings constant. For example,
compare independent and shared-conversation runs using the same question sequence, choices, scoring,
SKIP policy, and inference settings. For a choice-position experiment, compare presentations using
the same underlying questions and answer keys. Record the actual mappings even when a seed is used.

A completed subset is a valid result for that subset, but not a completed full examination. Identify
it as such. Do not compare raw point totals from different question sets as if they were identical
examinations.

Give models the same applicable question material and instructions. Disclose any additional tools,
references, system prompts, or provider behavior that could affect comparability. The initial
standard format supplies its declared resources; it does not presume external search or calculator
access. An assisted condition, if supported in the future, must be identified separately.

Record model settings even when providers do not expose equivalent controls. Matching a parameter
name, such as temperature or reasoning effort, does not guarantee equivalent behavior across model
families. Distinguish equal requested budgets from unrestricted or provider-specific configurations.
If settings cannot be controlled or verified, disclose that limitation rather than claiming a fully
controlled experiment.

## Administration and outcomes

Apply the declared format contract and scoring rules without discretionary intervention. Do not send
answer keys, grades, or reviewer feedback to the model. Record actual replies, including incorrect
or noncompliant replies. In a shared conversation, each model accumulates its own actual history;
this is an intended part of the experiment. Do not silently shorten the history or restart the
conversation.

Report committed correct and incorrect answers, valid skips, and unanswered questions separately.
Where skipping is allowed, a tentative answer remains an abstention for scoring purposes. Its
correctness is diagnostic only. An incorrect answer is not eligible for a second attempt.

An endpoint failure terminates the affected run. No automatic retries or resumption are permitted.
Preserve partial responses, measurements, points, and the reason execution stopped. Incomplete runs
do not receive final examination scores and must not be included in completed-run averages. Keep
their existence visible, including cancelled runs, rather than reporting only successful attempts.
Other model runs may continue independently. Grade returned answer text even when its completion
reason reports an output limit; preserve that reason. Explicit empty text is incorrect, while absent
content is a failure. Preserve structured refusal metadata separately. A structured refusal without
answer text terminates the run without a grade or points; preserve it as a distinct failure, not an
incorrect answer or a skip.

Human review may identify a defective question, a failure of instruction following, or other
observations. It cannot change the recorded automated grade.

System-message instructions and conversation mode are experimental conditions. Each question uses
one request, without an acknowledgment exchange. Independent questions carry no previous answers;
shared questions retain actual prior history. Include all request tokens and timing. See the
[plain-text prompt contract](prompts.md).

## Score reporting

Let N be the number of questions selected for a run, C the count of correct committed answers, I the
count of incorrect committed answers, and S the count of valid skips. Unanswered questions are N
minus C, I, and S. For a completed run, report:

| Measure                   | Definition                                                             |
| ------------------------- | ---------------------------------------------------------------------- |
| Overall accuracy          | C / N                                                                  |
| Committed-answer accuracy | C / (C + I)                                                            |
| Answer participation      | (C + I) / N                                                            |
| Skip rate                 | S / N                                                                  |
| Net points                | Sum of the applicable outcome points                                   |
| All-correct points        | Sum of the applicable correct-answer points for all selected questions |
| Tentative-answer accuracy | Correct tentative guesses / recorded tentative guesses                 |

Express rates as percentages where useful. A zero denominator produces an unavailable rate, not zero
or 100%. Always retain the underlying counts. If reporting net points as a percentage of all-correct
points, make the denominator explicit. This ratio is not necessarily bounded from 0 to 100% under
arbitrary scoring policies. Do not describe all-correct points as a mathematical maximum unless the
scoring policy makes that true.

For incomplete runs, retain counts and accumulated points with an explicit partial label; do not
present these as final examination scores. Report completion separately when summarizing repeated
attempts.

## Resource measurements

Capture the resources used as well as the grade. Report the following when available:

- Input and output token totals, with provider-specific reasoning and cached-token breakdowns.
- Per-question response duration, median response duration, and elapsed run duration.
- Effective generation settings, limits, completion information, and request attempts.
- Estimated cost, including the price schedule, currency, and date used for the calculation.
- Local serving software, hardware, quantization, and relevant execution settings.

Use the endpoint's documented usage semantics. Do not add reasoning or cached tokens to totals that
already include them. Provider tokenizers differ, and hidden computation may not be reported; token
counts are useful reported consumption metrics, not a universal measure of computational work. In
shared-conversation mode, distinguish per-request input length from cumulative input usage.

Response duration includes network, queueing, and serving delays, not just inference. Run duration
and the sum of request durations can differ when requests overlap. Disclose concurrency, model
loading or warm-up conditions when known, and other meaningful hardware or hosting differences. Do
not infer pure model speed from a comparison across different serving environments.

An estimate of API charges is not the same as the total cost of running a local model. Do not
represent unknown local power or hardware costs as zero. Do not silently substitute zero for missing
usage, timing, or price information. Clearly label totals based on incomplete measurements and avoid
comparing them as if they were complete.

## Repetition and variability

A single run is a valid observation, not an estimate of a model's long-term reliability. Sampling,
backend changes, and serving conditions can produce variation even with identical requested
settings.

Choose repeat counts and stopping criteria before seeing scores when practical. Report the number of
attempted, completed, failed, and cancelled runs. For repeated runs of the same configuration,
retain the individual observations and summarize score and resource variability (for example, mean
and range). Label the number of runs underlying each summary. Do not select only the best attempt or
silently discard unfavorable observations.

The project does not yet mandate a universal repeat count, seed, temperature, token limit, or
statistical confidence procedure. Record the chosen protocol for each comparison. Strong claims
about small differences need more evidence than a single observation.

## Public questions and contamination

Public question banks are deliberately inspectable and reproducible. Their availability also means
that some questions or answers may have appeared in model training, fine-tuning, retrieval sources,
or prior evaluations. Even original questions can become familiar after publication. Exact
memorization cannot generally be ruled out, and a high score does not establish that a model solved
every question by novel reasoning.

Record test publication dates or immutable source revisions where available, and disclose known
training exposure. Do not infer that a model is uncontaminated solely from its release date. A
model's training-data composition and cutoff may be unknown. Shuffling choices reduces reliance on a
fixed answer position but does not establish that content was unseen.

Keep public tests available even after they become well known. New independent questions and
equivalent forms may provide complementary evidence, but each must have its own identity or version.
Do not change the old examination to preserve a desired ranking.

## Publication and evidence

Every published comparison should identify its test version, execution conditions, methodology
revision, model configuration, date, contributor, and supporting JSON run exports. Retain the exact
application or Git revision when available. If an endpoint does not expose a stable model revision,
record the requested and returned identifiers and disclose the uncertainty.

Organize results by examination and conditions, not by a universal rank. The root README may
highlight a small number of illustrative findings. Select highlights from documented comparisons,
explain why they are informative, link to the complete comparison and its evidence, and avoid
presenting a selected run as representative of all runs. Report ties and relevant counterexamples
alongside any highlighted claim. The benchmark index is the comprehensive record of accepted
published comparisons.

Identify maintainer-run and community-submitted results. Record review status and independent
reproduction separately. Review of a JSON export is not proof that an endpoint actually produced it.
A reproduction requires a separate execution under documented comparable conditions. Preserve the
exact nonsecret outgoing request body, prepared presentation plan, and embedded examination snapshot
specified in the result contract. Shared histories are actual per-run replies, never corrected text.
Fingerprint source text rather than a reconstructed object; formatting changes affect fingerprints.

A battery groups examination runs and retains each examination's score independently; it has no
combined score. Record the concrete schedule and intended repeats before requests begin. The initial
protocol uses one request at a time and a 300-second configurable timeout; record these conditions
and any grading limits. Later changes to prompts, graders, or limits must remain identifiable.

Before publication, inspect exports for secrets, authorization headers, private addresses or other
sensitive material. Any necessary redactions must be identified without altering answers, automated
grades, or measurement evidence. Do not publish an export if its essential evidence cannot be shared
safely. The [comparison-export contract](result-format.md) remains proposed and unimplemented.
Browser inspection and [single-run downloads](local-run-history.md) expose live and saved run
evidence; they do not constitute complete comparison exports.
