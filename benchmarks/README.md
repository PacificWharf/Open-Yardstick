# Benchmark results

Open Yardstick reports how models perform on fixed examinations and the resources required to
achieve those results. This is an index of comparisons, not a universal intelligence leaderboard.

See the [project README](../README.md), [benchmark methodology](../docs/methodology.md), and
[test-format specification](../docs/test-formats.md).

**No benchmark results have been published yet.** The single-examination runner and browser workflow
are implemented; saved comparison export/import remains unimplemented. Session smoke runs are
functional checks, not published benchmark comparisons.

## Published comparisons

ARKA's [December 2026 examination](../tests/arka.json) includes source provenance and conversion
notes in its metadata, with diagrams in `tests/resources/arka/`. This is one consolidated
1,431-question examination, not three licensing exams or a published model result. Comparisons must
identify full versus subset scope, enabled modalities, and the binary-inclusive content fingerprint.
Its public-domain sources and training-exposure methodology are documented with the examination.

Results will be grouped by examination, content version, and administration conditions. Each entry
will link to a detailed report and its supporting JSON run exports.

| Examination              | Version | Conditions | Report |
| ------------------------ | ------- | ---------- | ------ |
| No published comparisons | —       | —          | —      |

Equal scores are valid findings. Comparisons will retain ties and identify meaningful differences in
accuracy, instruction following, abstention, consistency, latency, token consumption, or cost
without forcing an overall ranking.

## Functional verification

The [Smoke Test v1.0.0](../tests/smoke.json) is the first available examination. It contains ten
straightforward questions for exercising endpoint communication, answer matching, shared resources,
choice presentation, and scoring. Its all-correct total is 11 points. These are properties of the
test definition, not measured model results. Hand-derived matching and scoring examples are in the
[administration contract](../docs/administration.md#smoke-acceptance-examples). Controlled
verification uses supplied answers and local stubs. Real-model verification requires authorization
for the endpoint and request scope; this index publishes no scores from those trials.

Smoke runs may be documented as functional verification. They will not be presented as evidence of
academic or professional proficiency or mixed into substantive benchmark comparisons.

## Report structure

Each detailed report should provide the following information, as applicable:

- Examination ID, content version, `formatVersion`, fingerprint, and link to the exact test
  definition.
- Comparison purpose, application and methodology revision, dates, and the contributor responsible
  for the runs.
- Actual question selection and sequence, choice presentation, conversation mode, SKIP policy, and
  scoring rules; clearly distinguish full examinations from intentional subsets.
- Endpoint and model identifiers, revisions and quantization when known, inference settings, limits,
  concurrency, and relevant hardware or serving details.
- Number of runs attempted and completed, with failure and cancellation information; correct,
  incorrect, skipped and unanswered counts, points, accuracy, and applicable tentative-answer
  statistics.
- Reported input and output tokens, response times, elapsed duration, available usage breakdowns,
  and estimated cost with its basis; label missing or partial measurements.
- Variability across repeated runs, material limitations, and links to the individual JSON exports.

Comparisons should identify where settings or serving environments differ. Keep incomplete runs
separate from completed scores, preserve the evidence of failures, and disclose all repeat attempts.
Do not award a final score to a failed or cancelled examination.

## Evidence and storage

The intended repository layout for results is:

```text
benchmarks/
├── README.md
└── results/
    └── ...
```

The `results/` directory is reserved for JSON exports when comparison exports are available for
publication. Detailed Markdown reports may be added beneath `benchmarks/` as comparisons accumulate.
The proposed [result JSON contract](../docs/result-format.md) defines the evidence format for review
before implementation. Report filenames may be chosen when evidence exists; no additional service,
database, or automated report generator is required.

Preserve original exports and link every published score to its evidence. Do not edit historical
scores to reflect changes to an examination or grader. If a result is found to be defective,
annotate its limitations and publish a separately identified corrected run. Inspect exports for
secrets or sensitive details before submission and document any necessary redactions.

## Community contributions

The intended workflow is for contributors to submit comparison reports and supporting run exports
through GitHub pull requests once the export format is available. Follow the
[methodology](../docs/methodology.md) and disclose conditions that cannot be matched or verified.

Each accepted report should identify the following independently:

| Field        | Meaning                                                            |
| ------------ | ------------------------------------------------------------------ |
| Origin       | Maintainer-run or community-submitted                              |
| Review       | Whether the supplied evidence has been reviewed                    |
| Reproduction | Whether a separate comparable execution has reproduced the finding |

An accepted or reviewed contribution is not necessarily independently reproduced. Submissions with
incomplete evidence should not be presented as verified completed results. Human review may annotate
or flag a record, but may not change its automated grade.

The root README will feature a few traceable highlights and link here for the full comparisons. The
highlights are not intended to replace this index or the underlying run records.
