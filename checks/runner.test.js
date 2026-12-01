import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { prepareExamination } from '../src/preparation.js'
import { createExaminationRun } from '../src/runner.js'
import { gradeStandard } from '../src/formats/standard-1.js'
import { prepareChatRequest } from '../src/endpoints/chat-completions.js'

const source = await readFile(new URL('../tests/smoke.json', import.meta.url), 'utf8')
const connection = { url: 'http://localhost/fixture/chat', model: 'fixture-model' }
const selected = (ids = ['B71E42', 'B832F1'], settings = {}) =>
    prepareExamination(source, { selection: { mode: 'ids', requestedIds: ids }, ...settings })
const deferred = () => {
    let resolve
    const promise = new Promise((done) => {
        resolve = done
    })
    return { promise, resolve }
}
const response = (options, text = 'ack', code = null) => {
    const error = code === null ? null : { code, message: 'Fixture failure.' }
    const { requestBody } = prepareChatRequest(options)
    return {
        rawAnswer: error === null ? text : null,
        error,
        redactions: [],
        publicationSuitable: true,
        attempt: {
            number: 1,
            startedAt: '2026-01-01T00:00:00.000Z',
            endedAt: '2026-01-01T00:00:00.002Z',
            durationMs: 2,
            requestBody,
            response: {
                httpStatus: 200,
                bodyText: JSON.stringify({ content: text }),
                bodyComplete: true,
                classification: code ?? 'text',
                finishReason: 'stop',
                returnedModel: 'fixture-model',
                refusal: null,
                providerMetadata: {}
            },
            usage: {
                inputTokens: 2,
                outputTokens: 1,
                cachedInputTokens: null,
                reasoningOutputTokens: null,
                providerUsage: { prompt_tokens: 2, completion_tokens: 1 },
                mapping: 'Fixture counts.'
            },
            cost: {
                amount: null,
                currency: null,
                complete: false,
                reason: 'No price basis.',
                components: []
            },
            error
        }
    }
}
const scripted = (texts) => {
    const calls = []
    const request = async (options) => {
        const index = calls.length
        calls.push(options)
        return response(options, texts[index])
    }
    return { calls, request }
}

describe('Single-examination runner', () => {
    test('starts pending, exposes detached snapshots, and records nonsecret configuration', async () => {
        const prepared = selected(['B71E42'])
        const stub = scripted(['ack', '-5'])
        const generationParameters = { temperature: 0 }
        const handle = createExaminationRun(
            { prepared, ...connection, generationParameters, apiKey: 'fixture-secret-987' },
            { request: stub.request }
        )
        generationParameters.temperature = 1
        const before = handle.getSnapshot()
        assert.equal(before.run.status, 'pending')
        assert.equal(before.run.startedAt, null)
        assert.equal(before.run.durationMs, null)
        assert.equal(before.run.summary.points.finalScore, null)
        assert.deepEqual(before.run.unansweredQuestionIds, ['B71E42'])
        assert.equal(before.run.summary.timing.attemptedRequests, 0)
        before.run.status = 'changed'
        before.plan.questions[0].scoring.correct = 99
        before.configuration.generationParameters.temperature = 9
        assert.equal(handle.getSnapshot().run.status, 'pending')
        const pending = handle.start()
        assert.equal(handle.start(), pending)
        const done = await pending
        assert.equal(handle.start(), pending)
        assert.equal(done.run.status, 'completed')
        assert.equal(done.run.summary.points.finalScore, 1)
        assert.equal(done.configuration.generationParameters.temperature, 0)
        assert.equal(done.configuration.requestTimeoutMs, 300000)
        assert.equal(done.configuration.gradingLimits.patternTimeoutMs, 1000)
        assert.equal(stub.calls.length, 2)
        assert.equal(stub.calls[0].apiKey, 'fixture-secret-987')
        assert.ok(!JSON.stringify(done).includes('fixture-secret-987'))
        assert.equal(done.run.configurationId, done.configuration.configurationId)
        assert.equal(done.run.planId, prepared.plan.planId)
        assert.equal(done.run.repeat, 1)
        assert.equal(done.gradingConditions[0].graderVersion, 'standard-1-grader-2')
        assert.equal(done.active, null)
        assert.equal(handle.cancel(), false)
        done.run.questions[0].points = 500
        assert.equal(handle.getSnapshot().run.questions[0].points, 1)
    })

    test('cancels pending runs with no start time, attempts, or final score', async () => {
        const stub = scripted([])
        const handle = createExaminationRun(
            { prepared: selected(), ...connection },
            { request: stub.request }
        )
        assert.equal(handle.cancel(), true)
        assert.equal(handle.cancel(), false)
        const result = await handle.start()
        assert.equal(result.run.status, 'cancelled')
        assert.equal(result.run.startedAt, null)
        assert.equal(result.run.durationMs, null)
        assert.ok(result.run.endedAt)
        assert.equal(result.run.termination.questionId, null)
        assert.equal(result.run.termination.introductionId, null)
        assert.equal(result.run.summary.points.accumulated, 0)
        assert.equal(result.run.summary.points.finalScore, null)
        assert.equal(result.run.summary.usage.inputTokens.knownTotal, null)
        assert.equal(result.run.summary.cost.knownAmount, null)
        assert.equal(result.run.introductions.length, 0)
        assert.equal(stub.calls.length, 0)
    })

    test('preflights all settings and all questions before dispatch', () => {
        let requests = 0
        const request = () => {
            requests += 1
        }
        for (const options of [
            null,
            [],
            1,
            { ...connection, prepared: {} },
            { ...connection, prepared: structuredClone(selected()) },
            { ...connection, prepared: selected(), repeats: 2 },
            ...[0, -1, 1.5, 2147483648, '1000'].map((patternTimeoutMs) => ({
                ...connection,
                prepared: selected(),
                patternTimeoutMs
            })),
            { ...connection, prepared: selected(), generationParameters: { tools: [] } },
            { ...connection, prepared: selected(), requestTimeoutMs: 0 }
        ]) {
            assert.throws(() => createExaminationRun(options, { request }), TypeError)
        }
        const examination = JSON.parse(source)
        examination.questions.B832F1.question = 'fixture-secret-987'
        assert.throws(
            () =>
                createExaminationRun(
                    {
                        ...connection,
                        prepared: prepareExamination(JSON.stringify(examination)),
                        apiKey: 'fixture-secret-987'
                    },
                    { request }
                ),
            /credential/
        )
        examination.questions.B832F1.question = 'ordinary question'
        examination.metadata.secretNote = 'fixture-secret-987'
        assert.throws(
            () =>
                createExaminationRun(
                    {
                        ...connection,
                        prepared: prepareExamination(JSON.stringify(examination)),
                        apiKey: 'fixture-secret-987'
                    },
                    { request }
                ),
            /credential/
        )
        assert.equal(requests, 0)
    })

    test('shared history retains actual wrong answers and never includes grade feedback', async () => {
        const prepared = selected(undefined, { conversation: 'shared' })
        const stub = scripted([' I refuse to agree\n', 'wrong answer', '6'])
        const handle = createExaminationRun({ prepared, ...connection }, { request: stub.request })
        const result = await handle.start()
        assert.equal(result.run.status, 'completed')
        assert.equal(stub.calls.length, 3)
        assert.deepEqual(
            stub.calls[2].messages.map(({ role }) => role),
            ['user', 'assistant', 'user', 'assistant', 'user']
        )
        assert.equal(stub.calls[2].messages[1].content, ' I refuse to agree\n')
        assert.equal(stub.calls[2].messages[3].content, 'wrong answer')
        assert.equal(result.run.summary.points.finalScore, 1.75)
        assert.equal(result.run.introductions.length, 1)
        assert.equal(result.run.introductions[0].questionId, null)
        assert.ok(!Object.hasOwn(result.run.introductions[0], 'outcome'))
        assert.equal(result.run.questions[0].introductionId, result.run.questions[1].introductionId)
        assert.deepEqual(result.run.summary.requestPhases.introduction.usage.inputTokens, {
            knownTotal: 2,
            reportedAttempts: 1,
            attemptedRequests: 1,
            complete: true
        })
        assert.equal(result.run.summary.requestPhases.question.usage.inputTokens.knownTotal, 4)
        assert.equal(result.run.summary.usage.inputTokens.knownTotal, 6)
        assert.equal(result.run.summary.timing.requestDurationSumMs, 6)
    })

    test('independent histories accept empty acknowledgments and remain isolated across runs', async () => {
        const prepared = selected()
        const stub = scripted(['', '-5', 'fresh intro', '6'])
        const result = await createExaminationRun(
            { prepared, ...connection },
            { request: stub.request }
        ).start()
        assert.equal(stub.calls[1].messages.length, 3)
        assert.equal(stub.calls[1].messages[1].content, '')
        assert.equal(stub.calls[3].messages.length, 3)
        assert.equal(stub.calls[3].messages[1].content, 'fresh intro')
        assert.equal(result.run.introductions[0].rawReply, '')
        assert.notEqual(
            result.run.questions[0].introductionId,
            result.run.questions[1].introductionId
        )
        const otherStub = scripted(['other model', '-5', '', '6'])
        const other = await createExaminationRun(
            { prepared, ...connection, model: 'other-model' },
            { request: otherStub.request }
        ).start()
        assert.equal(otherStub.calls[1].messages[1].content, 'other model')
        assert.notEqual(result.run.runId, other.run.runId)
        assert.equal(result.plan.planId, other.plan.planId)
    })

    for (const conversation of ['independent', 'shared']) {
        test(`intro failure stops ${conversation} runs without a question attempt`, async () => {
            let calls = 0
            const result = await createExaminationRun(
                { prepared: selected(undefined, { conversation }), ...connection },
                {
                    request: async (options) => {
                        calls += 1
                        return response(options, null, 'structured_refusal')
                    }
                }
            ).start()
            assert.equal(calls, 1)
            assert.equal(result.run.status, 'failed')
            assert.equal(result.run.summary.counts.unanswered, 2)
            assert.equal(result.run.questions[0].attempts.length, 0)
            assert.equal(
                result.run.termination.questionId,
                conversation === 'shared' ? null : 'B71E42'
            )
            assert.equal(
                result.run.termination.introductionId,
                result.run.introductions[0].introductionId
            )
            assert.equal(result.run.summary.usage.inputTokens.knownTotal, 2)
            assert.equal(result.run.summary.points.finalScore, null)
        })
    }

    test('question failure preserves earlier grades and usage from the failed attempt', async () => {
        let calls = 0
        const result = await createExaminationRun(
            { prepared: selected(undefined, { conversation: 'shared' }), ...connection },
            {
                request: async (options) => {
                    calls += 1
                    return calls === 3
                        ? response(options, null, 'timeout')
                        : response(options, calls === 1 ? 'ack' : '-5')
                }
            }
        ).start()
        assert.equal(result.run.status, 'failed')
        assert.equal(result.run.summary.points.accumulated, 1)
        assert.equal(result.run.summary.points.finalScore, null)
        assert.equal(result.run.questions[1].grading, null)
        assert.equal(result.run.questions[1].points, null)
        assert.deepEqual(result.run.unansweredQuestionIds, ['B832F1'])
        assert.equal(result.run.termination.questionId, 'B832F1')
        assert.equal(result.run.termination.introductionId, null)
        assert.equal(result.run.summary.usage.inputTokens.knownTotal, 6)
        assert.equal(calls, 3)
    })

    test('grading processing failures preserve raw text without assigning points', async () => {
        const stub = scripted(['ack', '9'.repeat(4097)])
        const result = await createExaminationRun(
            { prepared: selected(['B71E42']), ...connection },
            { request: stub.request }
        ).start()
        assert.equal(result.run.status, 'failed')
        assert.equal(result.run.termination.code, 'numeric-token-limit')
        assert.equal(result.run.questions[0].rawAnswer.length, 4097)
        assert.equal(result.run.questions[0].gradingInput.length, 4097)
        assert.equal(result.run.questions[0].grading, null)
        assert.equal(result.run.questions[0].points, null)
        assert.equal(result.gradingConditions.length, 1)
    })

    test('unexpected request or grading exceptions are application failures without private exception text', async () => {
        for (const phase of ['request', 'grade']) {
            const stub = scripted(['ack', '-5'])
            const throws = async () => {
                throw new Error('secret machine path')
            }
            const dependencies =
                phase === 'request' ? { request: throws } : { request: stub.request, grade: throws }
            const result = await createExaminationRun(
                { prepared: selected(['B71E42']), ...connection },
                dependencies
            ).start()
            assert.equal(result.run.status, 'failed')
            assert.equal(result.run.termination.code, 'application-error')
            assert.equal(result.run.questions[0].outcome, null)
            assert.ok(!JSON.stringify(result).includes('secret machine path'))
            assert.equal(result.active, null)
        }
    })

    test('an unexpected shared introduction exception identifies the introduction, not a question', async () => {
        const result = await createExaminationRun(
            { prepared: selected(undefined, { conversation: 'shared' }), ...connection },
            {
                request: async () => {
                    throw new Error('private transport detail')
                }
            }
        ).start()
        assert.equal(result.run.status, 'failed')
        assert.equal(result.run.termination.questionId, null)
        assert.equal(
            result.run.termination.introductionId,
            result.run.introductions[0].introductionId
        )
        assert.equal(result.run.summary.points.finalScore, null)
        assert.ok(!JSON.stringify(result).includes('private transport detail'))
    })

    test('a real pattern deadline stops the run and retains the ungraded answer', async () => {
        const examination = JSON.parse(source)
        examination.questions = {
            pattern: {
                question: 'Supply the requested text.',
                answer: { type: 'pattern', value: '(a+)+$' }
            }
        }
        const input = `${'a'.repeat(100)}!`
        const stub = scripted(['ack', input])
        const result = await createExaminationRun(
            {
                prepared: prepareExamination(JSON.stringify(examination)),
                ...connection,
                patternTimeoutMs: 1
            },
            { request: stub.request }
        ).start()
        assert.equal(result.run.status, 'failed')
        assert.equal(result.run.termination.code, 'pattern-timeout')
        assert.equal(result.run.questions[0].rawAnswer, input)
        assert.equal(result.run.questions[0].outcome, null)
        assert.equal(result.gradingConditions[0].patternMatchTimeoutMs, 1)
    })

    test('cancels a real in-flight HTTP transfer and retains its failed attempt', async (context) => {
        const arrived = deferred()
        let calls = 0
        const server = createServer(async (request, responseStream) => {
            request.resume()
            await once(request, 'end')
            calls += 1
            if (calls === 1)
                responseStream.end(
                    JSON.stringify({
                        choices: [{ message: { role: 'assistant', content: 'ack' } }]
                    })
                )
            else {
                responseStream.write('{"partial":')
                arrived.resolve()
            }
        })
        server.listen(0, '127.0.0.1')
        await once(server, 'listening')
        context.after(async () => {
            server.closeAllConnections()
            await new Promise((resolve) => server.close(resolve))
        })
        const handle = createExaminationRun({
            prepared: selected(),
            model: 'fixture-model',
            url: `http://127.0.0.1:${server.address().port}/chat`
        })
        const finished = handle.start()
        await arrived.promise
        assert.equal(handle.cancel(), true)
        const result = await finished
        assert.equal(result.run.status, 'cancelled')
        assert.equal(result.run.questions[0].attempts.length, 1)
        assert.equal(result.run.questions[0].attempts[0].response.classification, 'cancelled')
        assert.equal(result.run.questions[0].attempts[0].response.bodyComplete, false)
        assert.equal(result.run.questions[0].grading, null)
        assert.equal(result.run.summary.timing.attemptedRequests, 2)
        assert.equal(result.run.summary.points.finalScore, null)
        assert.equal(calls, 2)
    })

    test('cancelling an introduction wins over late success and later application exceptions', async () => {
        for (const lateThrow of [false, true]) {
            const pending = deferred()
            let requestOptions
            const handle = createExaminationRun(
                { prepared: selected(), ...connection },
                {
                    request: async (options) => {
                        requestOptions = options
                        await pending.promise
                        if (lateThrow) throw new Error('late exception')
                        return response(options, 'late ack')
                    }
                }
            )
            const finished = handle.start()
            const running = handle.getSnapshot()
            assert.equal(running.run.status, 'running')
            assert.equal(running.active.phase, 'introduction')
            assert.equal(running.run.summary.timing.attemptedRequests, 1)
            assert.equal(running.run.summary.timing.measuredAttempts, 0)
            assert.equal(running.run.summary.usage.inputTokens.complete, false)
            assert.equal(handle.cancel(), true)
            assert.equal(requestOptions.signal.aborted, true)
            const cancelled = handle.getSnapshot()
            assert.equal(cancelled.run.status, 'cancelled')
            pending.resolve()
            const done = await finished
            assert.equal(done.run.status, 'cancelled')
            assert.equal(done.run.endedAt, cancelled.run.endedAt)
            assert.equal(done.run.questions[0].attempts.length, 0)
            assert.equal(done.run.summary.points.finalScore, null)
            assert.equal(
                done.run.termination.introductionId,
                done.run.introductions[0].introductionId
            )
        }
    })

    test('cancels during a question, retains evidence, and never grades a late answer', async () => {
        const pending = deferred()
        const started = deferred()
        let calls = 0
        let grades = 0
        const handle = createExaminationRun(
            { prepared: selected(), ...connection },
            {
                request: async (options) => {
                    calls += 1
                    if (calls === 1) return response(options)
                    started.resolve()
                    await pending.promise
                    return response(options, '-5')
                },
                grade: async () => {
                    grades += 1
                }
            }
        )
        const finished = handle.start()
        await started.promise
        assert.equal(
            handle.getSnapshot().run.summary.requestPhases.question.timing.attemptedRequests,
            1
        )
        handle.cancel()
        pending.resolve()
        const done = await finished
        assert.equal(done.run.status, 'cancelled')
        assert.equal(done.run.questions[0].rawAnswer, '-5')
        assert.equal(done.run.questions[0].grading, null)
        assert.equal(done.run.termination.questionId, 'B71E42')
        assert.equal(done.run.termination.introductionId, null)
        assert.equal(grades, 0)
        assert.equal(calls, 2)
    })

    test('cancellation during grading preserves earlier commits and rejects the pending grade', async () => {
        const stub = scripted(['ack', '-5', '6'])
        const started = deferred()
        const pending = deferred()
        let grades = 0
        const handle = createExaminationRun(
            { prepared: selected(undefined, { conversation: 'shared' }), ...connection },
            {
                request: stub.request,
                grade: async (options) => {
                    grades += 1
                    const result = await gradeStandard(options)
                    if (grades === 2) {
                        started.resolve()
                        await pending.promise
                    }
                    return result
                }
            }
        )
        const finished = handle.start()
        await started.promise
        const before = handle.getSnapshot()
        assert.equal(before.active.phase, 'grading')
        assert.equal(before.run.summary.points.accumulated, 1)
        assert.equal(before.run.summary.timing.attemptedRequests, 3)
        handle.cancel()
        pending.resolve()
        const done = await finished
        assert.equal(done.run.status, 'cancelled')
        assert.equal(done.run.summary.points.accumulated, 1)
        assert.equal(done.run.questions[1].rawAnswer, '6')
        assert.equal(done.run.questions[1].outcome, null)
        assert.equal(done.run.questions[1].grading, null)
        assert.equal(done.run.summary.points.finalScore, null)
        assert.equal(done.gradingConditions.length, 1)
    })

    test('propagates adapter cancellation without inventing an attempt', async () => {
        const result = await createExaminationRun(
            { prepared: selected(), ...connection },
            {
                request: async () => ({
                    attempt: null,
                    rawAnswer: null,
                    error: { code: 'cancelled' },
                    redactions: [],
                    publicationSuitable: true
                })
            }
        ).start()
        assert.equal(result.run.status, 'cancelled')
        assert.equal(result.run.introductions[0].attempts.length, 0)
        assert.equal(result.run.summary.timing.attemptedRequests, 0)
    })

    test('rebases redactions to actual attempt locations and preserves publication limitations', async () => {
        let calls = 0
        const result = await createExaminationRun(
            { prepared: selected(['B71E42']), ...connection },
            {
                request: async (options) => {
                    calls += 1
                    const value = response(options, calls === 1 ? 'ack' : '-5')
                    value.redactions = [
                        {
                            target: '/attempt/response/bodyText',
                            reason: 'Fixture redaction.',
                            createdAt: '2026-01-01T00:00:00.000Z'
                        }
                    ]
                    value.publicationSuitable = false
                    return value
                }
            }
        ).start()
        assert.equal(result.publicationSuitable, false)
        assert.deepEqual(
            result.redactions.map(({ target }) => target),
            [
                '/run/introductions/0/attempts/0/response/bodyText',
                '/run/questions/0/attempts/0/response/bodyText'
            ]
        )
        assert.equal(result.run.status, 'completed')
    })

    test('keeps skip diagnostics and empty answers separate from unanswered items', async () => {
        const stub = scripted(['ack', '', 'SKIP (6)'])
        const result = await createExaminationRun(
            {
                prepared: selected(undefined, { conversation: 'shared', allowSkip: true }),
                ...connection
            },
            { request: stub.request }
        ).start()
        assert.deepEqual(result.run.summary.counts, {
            planned: 2,
            correct: 0,
            incorrect: 1,
            skipped: 1,
            unanswered: 0,
            tentativeGuesses: 1,
            correctTentativeGuesses: 1
        })
        assert.equal(result.run.summary.points.finalScore, -0.5)
        assert.equal(result.run.summary.rates.tentativeAccuracy, 1)
        assert.equal(result.run.questions[0].rawAnswer, '')
        assert.deepEqual(result.run.unansweredQuestionIds, [])
    })

    test('uses arbitrary own-property question IDs safely', async () => {
        const examination = JSON.parse(source)
        examination.questions = {
            ['__proto__']: examination.questions.B71E42,
            constructor: examination.questions.B832F1
        }
        const stub = scripted(['ack', '-5', 'ack', '6'])
        const result = await createExaminationRun(
            { prepared: prepareExamination(JSON.stringify(examination)), ...connection },
            { request: stub.request }
        ).start()
        assert.deepEqual(
            result.run.questions.map(({ questionId }) => questionId),
            ['__proto__', 'constructor']
        )
        assert.equal(result.run.summary.points.finalScore, 3)
    })

    for (const conversation of ['independent', 'shared']) {
        for (const choiceOrder of ['authored', 'shuffled']) {
            test(`completes smoke through the actual adapter: ${conversation}, ${choiceOrder}`, async (context) => {
                const prepared = prepareExamination(source, { conversation, choiceOrder })
                const supplied = {
                    A7C2F9: 'Abraham Lincoln',
                    F3D804: 'Na',
                    D19B76: 'grey',
                    B71E42: '-5',
                    B832F1: '6',
                    C92D14: '1.75',
                    E60C83: '2.5'
                }
                const replies = []
                const sent = []
                for (const [index, item] of prepared.plan.questions.entries()) {
                    if (index === 0 || conversation === 'independent')
                        replies.push('Supplied acknowledgment')
                    const question = prepared.snapshot.definition.questions[item.questionId]
                    replies.push(
                        item.choices.length
                            ? item.choices.find(({ text }) => text === question.answer.value).label
                            : supplied[item.questionId]
                    )
                }
                const server = createServer(async (request, responseStream) => {
                    let text = ''
                    for await (const chunk of request) text += chunk
                    sent.push(JSON.parse(text))
                    responseStream.setHeader('Content-Type', 'application/json')
                    responseStream.end(
                        JSON.stringify({
                            choices: [
                                {
                                    message: { role: 'assistant', content: replies.shift() },
                                    finish_reason: 'stop'
                                }
                            ],
                            usage: { prompt_tokens: 2, completion_tokens: 1 }
                        })
                    )
                })
                server.listen(0, '127.0.0.1')
                await once(server, 'listening')
                context.after(async () => {
                    server.closeAllConnections()
                    await new Promise((resolve) => server.close(resolve))
                })
                const handle = createExaminationRun({
                    prepared,
                    url: `http://127.0.0.1:${server.address().port}/chat`,
                    model: 'fixture-model'
                })
                const result = await handle.start()
                assert.equal(result.run.status, 'completed')
                assert.equal(result.run.summary.counts.correct, 10)
                assert.equal(result.run.summary.points.finalScore, 11)
                assert.equal(
                    result.run.summary.timing.attemptedRequests,
                    prepared.plannedRequestCount
                )
                assert.equal(
                    result.run.summary.usage.inputTokens.knownTotal,
                    prepared.plannedRequestCount * 2
                )
                assert.equal(sent.length, prepared.plannedRequestCount)
                assert.equal(result.run.introductions.length, conversation === 'shared' ? 1 : 10)
                assert.equal(sent.at(-1).messages.length, conversation === 'shared' ? 21 : 3)
                assert.ok(result.run.durationMs >= result.run.summary.timing.requestDurationSumMs)
                assert.equal(result.run.termination, null)
                assert.equal(result.gradingConditions.length, 10)
            })
        }
    }
})
