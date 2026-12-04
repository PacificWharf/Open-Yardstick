import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createExaminationRun } from '../src/runner.js'
import { prepareExamination } from '../src/preparation.js'
import { prepareChatRequest } from '../src/endpoints/chat-completions.js'
import { classifyCompletion, normalizeUsage } from '../src/endpoints/completion.js'
import { createRecord, expandRecord, validateRecord } from '../src/history/record.js'

const source = await readFile(new URL('../tests/smoke.json', import.meta.url), 'utf8')
const application = {
    name: 'open-yardstick',
    version: '0.0.1',
    runtime: process.version,
    sourceRevision: null,
    sourceDirty: null
}
const connection = { url: 'http://localhost/fixture/chat', model: 'fixture-model' }
const policy = { checkpointEveryQuestions: null }
const fixtureResponse = (options, answer = 'SKIP') => {
    const payload = {
        id: 'fixture-response',
        model: 'fixture-model',
        choices: [{ message: { role: 'assistant', content: answer }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 100, completion_tokens: 2, total_tokens: 102 },
        unknown_provider_field: { retained: 'verbatim evidence' }
    }
    const classified = classifyCompletion(payload, 200)
    return {
        rawAnswer: answer,
        error: null,
        redactions: [],
        publicationSuitable: true,
        attempt: {
            number: 1,
            startedAt: '2026-01-01T00:00:00.000Z',
            endedAt: '2026-01-01T00:00:00.002Z',
            durationMs: 2,
            requestBody: prepareChatRequest(options).requestBody,
            response: {
                httpStatus: 200,
                bodyText: `${JSON.stringify(payload, null, 2)}\n`,
                bodyComplete: true,
                ...classified.response
            },
            usage: normalizeUsage(payload),
            cost: {
                amount: null,
                currency: null,
                complete: false,
                reason: 'No price basis configured.',
                components: []
            },
            error: null
        }
    }
}
const encode = (snapshot) => createRecord(snapshot, policy, 0, application)

test('saved runs retain legacy level labels without relaxing new-run validation', async () => {
    const prepared = prepareExamination(source)
    const handle = createExaminationRun(
        { prepared, ...connection },
        { request: async (options) => fixtureResponse(options, '1') }
    )
    const record = encode(await handle.start())
    const withLevel = (level) => {
        const changed = structuredClone(record)
        const definition = JSON.parse(source)
        definition.metadata.level = level
        const { snapshot } = changed.evidence
        snapshot.sourceText = JSON.stringify(definition)
        snapshot.fingerprint.value = createHash('sha256').update(snapshot.sourceText).digest('hex')
        return changed
    }
    for (const level of ['basic', 'US end of grade 5', 'mixed', '  Original authored level  ']) {
        const saved = withLevel(level)
        const before = structuredClone(saved)
        assert.deepEqual(validateRecord(saved), before)
        const expanded = expandRecord(saved)
        assert.equal(expanded.evidence.snapshot.definition.metadata.level, level)
        assert.equal(expanded.evidence.snapshot.sourceText, before.evidence.snapshot.sourceText)
        assert.deepEqual(expanded.evidence.run, expandRecord(record).evidence.run)
        assert.deepEqual(saved, before)
        assert.throws(() => prepareExamination(saved.evidence.snapshot.sourceText))
    }
    for (const level of [undefined, null, '', ' \t ', 1, [], {}])
        assert.throws(() => validateRecord(withLevel(level)))
    const invalidQuestion = withLevel('basic')
    const definition = JSON.parse(invalidQuestion.evidence.snapshot.sourceText)
    delete definition.questions.A7C2F9.answer
    invalidQuestion.evidence.snapshot.sourceText = JSON.stringify(definition)
    invalidQuestion.evidence.snapshot.fingerprint.value = createHash('sha256')
        .update(invalidQuestion.evidence.snapshot.sourceText)
        .digest('hex')
    assert.throws(() => validateRecord(invalidQuestion))
})

test('compact files reconstruct exact requests and all evidence in both conversation modes', async () => {
    for (const conversation of ['independent', 'shared']) {
        const prepared = prepareExamination(source, {
            conversation,
            allowSkip: true,
            choiceOrder: 'shuffled'
        })
        const sent = []
        const handle = createExaminationRun(
            { prepared, ...connection, generationParameters: { temperature: 0.25, seed: 41 } },
            {
                request: async (options) => {
                    const result = fixtureResponse(options)
                    sent.push(structuredClone(result.attempt.requestBody))
                    return result
                }
            }
        )
        const pending = handle.getSnapshot()
        const pendingRecord = encode(pending)
        validateRecord(pendingRecord)
        assert.deepEqual(expandRecord(pendingRecord).evidence, pending)
        assert.deepEqual(
            pendingRecord.evidence.run.questions.map(({ prompt }) => prompt),
            prepared.prompts.questions.map(({ content }) => content)
        )
        const evidence = await handle.start()
        const record = encode(evidence)
        validateRecord(record)
        const expanded = expandRecord(JSON.parse(JSON.stringify(record))).evidence
        assert.deepEqual(expanded, evidence)
        assert.deepEqual(
            expanded.run.questions.map(({ attempts }) => attempts[0].requestBody),
            sent
        )
        assert.equal(record.summary.counts.skipped, 10)
        assert.equal(record.summary.points.finalScore, evidence.run.summary.points.finalScore)
        assert.equal(Object.hasOwn(record.summary, 'requestPhases'), false)
        assert.equal(Object.hasOwn(record.evidence.snapshot, 'definition'), false)
        assert.equal(Object.hasOwn(record.evidence.plan, 'questions'), false)
        assert.equal(Object.hasOwn(record.evidence.plan, 'questionSequence'), false)
        assert.equal(Object.hasOwn(record.evidence.run, 'summary'), false)
        assert.deepEqual(Object.keys(record.evidence.prompts), ['system'])
        for (const [index, question] of record.evidence.run.questions.entries()) {
            const attempt = question.attempts[0]
            assert.equal(Object.hasOwn(attempt, 'requestBody'), false)
            assert.equal(Object.hasOwn(attempt.response, 'providerMetadata'), false)
            assert.equal(Object.hasOwn(attempt.usage, 'providerUsage'), false)
            assert.equal(
                attempt.response.bodyText,
                evidence.run.questions[index].attempts[0].response.bodyText
            )
        }
        assert.ok(
            Buffer.byteLength(JSON.stringify(record)) < Buffer.byteLength(JSON.stringify(evidence))
        )
    }
})

test('malformed, partial and absent response bodies survive failed-run serialization unchanged', async () => {
    for (const bodyText of ['{ definitely not JSON', '{"choices":[', null]) {
        const handle = createExaminationRun(
            { prepared: prepareExamination(source), ...connection },
            {
                request: async (options) => {
                    const result = fixtureResponse(options)
                    result.error = { code: 'transport_error', message: 'Fixture transport error.' }
                    result.rawAnswer = null
                    result.attempt.error = result.error
                    result.attempt.response = {
                        httpStatus: null,
                        bodyText,
                        bodyComplete: false,
                        classification: 'transport_error',
                        finishReason: null,
                        returnedModel: null,
                        refusal: null,
                        providerMetadata: {}
                    }
                    result.attempt.usage = normalizeUsage(null)
                    return result
                }
            }
        )
        const evidence = await handle.start()
        const record = encode(evidence)
        validateRecord(record)
        assert.equal(record.evidence.run.questions[0].attempts[0].response.bodyText, bodyText)
        assert.equal(record.summary.points.finalScore, null)
        assert.deepEqual(expandRecord(record).evidence, evidence)
    }
})

test('provider evidence survives omitted bodies and partial responses without reinterpretation', async () => {
    for (const kind of ['omitted', 'partial']) {
        const handle = createExaminationRun(
            { prepared: prepareExamination(source), ...connection },
            {
                request: async (options) => {
                    const result = fixtureResponse(options)
                    result.rawAnswer = null
                    result.error = { code: 'transport_error', message: 'Fixture transport error.' }
                    result.attempt.error = result.error
                    result.attempt.response.bodyComplete = false
                    result.attempt.response.classification = 'transport_error'
                    result.attempt.response.finishReason = null
                    result.attempt.response.returnedModel = null
                    if (kind === 'omitted') {
                        result.attempt.response.bodyText = null
                        result.publicationSuitable = false
                        result.redactions.push({
                            target: '/attempt/response/bodyText',
                            reason: 'Fixture raw body omitted after credential removal.',
                            createdAt: '2026-01-01T00:00:00.002Z'
                        })
                    } else {
                        // A transfer can fail after receiving valid JSON. Metadata still follows
                        // the adapter's recorded classification rather than being inferred anew.
                        result.attempt.response.providerMetadata = {}
                    }
                    return result
                }
            }
        )
        const evidence = await handle.start()
        const record = encode(evidence)
        validateRecord(record)
        const originalAttempt = evidence.run.questions[0].attempts[0]
        const storedAttempt = record.evidence.run.questions[0].attempts[0]
        assert.deepEqual(storedAttempt.providerEvidence, {
            providerMetadata: originalAttempt.response.providerMetadata,
            providerUsage: originalAttempt.usage.providerUsage
        })
        assert.equal(storedAttempt.response.bodyText, originalAttempt.response.bodyText)
        assert.deepEqual(expandRecord(record).evidence, evidence)
    }
})

test('compaction refuses to discard requests that conflict with recorded prompts or settings', async () => {
    const handle = createExaminationRun(
        { prepared: prepareExamination(source, { conversation: 'shared' }), ...connection },
        { request: async (options) => fixtureResponse(options, '-5') }
    )
    const evidence = await handle.start()
    for (const mutate of [
        (snapshot) => {
            snapshot.run.questions[0].attempts[0].requestBody.temperature = 0.1
        },
        (snapshot) => {
            snapshot.run.questions[0].attempts[0].requestBody.messages[0].content =
                'Unrecorded instructions.'
        },
        (snapshot) => {
            snapshot.run.questions[1].attempts[0].requestBody.messages[2].content =
                'A different previous answer.'
        },
        (snapshot) => {
            snapshot.prompts.questions[0].content = 'A changed question prompt.'
        }
    ]) {
        const conflicting = structuredClone(evidence)
        mutate(conflicting)
        assert.throws(() => encode(conflicting))
    }
})

test('compact validation rejects copied fields and inconsistent presentation, profile and summary data', async () => {
    const handle = createExaminationRun(
        { prepared: prepareExamination(source, { allowSkip: true }), ...connection },
        { request: async (options) => fixtureResponse(options) }
    )
    const evidence = await handle.start()
    const valid = encode(evidence)
    for (const mutate of [
        (record) => {
            record.evidence.snapshot.definition = evidence.snapshot.definition
        },
        (record) => {
            record.evidence.run.questions[0].attempts[0].requestBody =
                evidence.run.questions[0].attempts[0].requestBody
        },
        (record) => {
            record.evidence.run.questions[0].gradingProfile = 999
        },
        (record) => {
            record.evidence.run.questions[0].presentation.scoring.correct += 1
        },
        (record) => {
            record.summary.counts.correct = 10
        },
        (record) => {
            record.evidence.run.questions[0].prompt = null
        },
        (record) => {
            record.evidence.run.questions[0].attempts[0].usage.mapping = 999
        },
        (record) => {
            record.evidence.usageMappings.push('An unused mapping.')
        },
        (record) => {
            record.evidence.gradingProfiles.push({ unused: true })
        },
        (record) => {
            const attempt = record.evidence.run.questions[0].attempts[0]
            attempt.providerEvidence = {
                providerMetadata: evidence.run.questions[0].attempts[0].response.providerMetadata,
                providerUsage: evidence.run.questions[0].attempts[0].usage.providerUsage
            }
        }
    ]) {
        const invalid = structuredClone(valid)
        mutate(invalid)
        assert.throws(() => validateRecord(invalid))
    }
})

test('shared-history storage grows with question count instead of copying every earlier request', async () => {
    const sizes = []
    for (const count of [10, 20]) {
        const definition = JSON.parse(source)
        const repeated = definition.questions.B71E42
        definition.questions = Object.fromEntries(
            Array.from({ length: count }, (_, index) => [
                `fixture-${index}`,
                structuredClone(repeated)
            ])
        )
        const prepared = prepareExamination(JSON.stringify(definition), { conversation: 'shared' })
        const handle = createExaminationRun(
            { prepared, ...connection },
            { request: async (options) => fixtureResponse(options, '-5') }
        )
        const evidence = await handle.start()
        const record = encode(evidence)
        validateRecord(record)
        const compact = Buffer.byteLength(JSON.stringify(record))
        const expanded = Buffer.byteLength(JSON.stringify(evidence))
        sizes.push(compact)
        assert.ok(
            compact < expanded / 2,
            `Expected substantial evidence reduction: ${compact} vs ${expanded}`
        )
        assert.deepEqual(
            expandRecord(record).evidence.run.questions.map(({ rawAnswer }) => rawAnswer),
            Array(count).fill('-5')
        )
    }
    assert.ok(
        sizes[1] < sizes[0] * 2,
        `Doubling questions should not multiply stored histories: ${sizes}`
    )
})
