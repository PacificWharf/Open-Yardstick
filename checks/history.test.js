import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { connect } from 'node:net'
import { once } from 'node:events'
import { gradeStandard } from '../src/formats/standard-1.js'
import { prepareExamination } from '../src/preparation.js'
import { createExaminationRun } from '../src/runner.js'
import { prepareChatRequest } from '../src/endpoints/chat-completions.js'
import { createRunHistory } from '../src/history/runs.js'
import {
    createRecord,
    expandRecord,
    validateRecord,
    validateSavePolicy,
    isRunId
} from '../src/history/record.js'
import { openHistoryStore, historyDirectory } from '../src/history/store.js'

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
                bodyText: JSON.stringify({
                    model: 'fixture-model',
                    choices: [
                        { message: { role: 'assistant', content: text }, finish_reason: 'stop' }
                    ],
                    usage: { prompt_tokens: 2, completion_tokens: 1 }
                }),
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

const application = {
    name: 'open-yardstick',
    version: '0.0.1',
    runtime: process.version,
    sourceRevision: null,
    sourceDirty: null
}
const policy = { checkpointEveryQuestions: null }
const options = () => ({ prepared: selected(), ...connection })
const memoryStore = () => {
    const saved = []
    return {
        directory: '/fixture',
        saved,
        preflight: async () => {},
        load: async () => ({ records: saved, unreadable: [] }),
        save: async (record) => {
            validateRecord(record)
            saved.push(structuredClone(record))
        },
        remove: async () => {}
    }
}
const fixtureRecord = async (settings = {}) => {
    const handle = createExaminationRun(
        { prepared: prepareExamination(source, settings), ...connection },
        { request: async (request) => response(request, 'SKIP') }
    )
    await handle.start()
    return createRecord(handle.getSnapshot(), policy, 0, application)
}

test('end-only saves once, never at creation or dispatch; download does not save; final threshold coalesces', async () => {
    for (const interval of [null, 1, 2, 10]) {
        const store = memoryStore()
        const stub = scripted(['-5', '0'])
        const history = await createRunHistory(store, application, { request: stub.request })
        const id = await history.create(options(), { checkpointEveryQuestions: interval })
        assert.equal(history.get('missing'), null)
        assert.equal(store.saved.length, 0)
        assert.equal(history.get(id).history.savedAt, null)
        validateRecord(history.download(id))
        assert.equal(store.saved.length, 0)
        await assert.rejects(history.remove(id), /Cancel/)
        const first = await history.start(id)
        const second = await history.start(id)
        assert.equal(first.completion, second.completion)
        await first.completion
        assert.equal(stub.calls.length, 2)
        assert.equal(store.saved.length, interval === 1 ? 2 : 1)
        assert.equal(store.saved.at(-1).evidence.run.status, 'completed')
        assert.equal(history.get(id).history.fullySaved, true)
        assert.equal(history.get(id).history.deletable, true)
        assert.equal(history.list().runs.length, 1)
        validateRecord(JSON.parse(JSON.stringify(history.download(id))))
        await history.remove(id)
        assert.equal(history.get(id), null)
    }
})

test('checkpoint waits before next dispatch; cancellation during save prevents another grade', async () => {
    const store = memoryStore()
    const reached = deferred()
    const release = deferred()
    const { save } = store
    store.save = async (record) => {
        await save(record)
        if (record.evidence.run.status === 'running') {
            reached.resolve()
            await release.promise
        }
    }
    const stub = scripted(['-5'])
    const history = await createRunHistory(store, application, { request: stub.request })
    const id = await history.create(options(), { checkpointEveryQuestions: 1 })
    const { completion } = await history.start(id)
    await reached.promise
    assert.equal(stub.calls.length, 1)
    assert.equal(history.get(id).history.saving, true)
    assert.equal(history.cancel(id), true)
    assert.equal(history.cancel(id), false)
    assert.equal(history.get(id).history.deletable, false)
    release.resolve()
    await completion
    assert.equal(store.saved.length, 2)
    assert.equal(store.saved[1].evidence.run.status, 'cancelled')
    assert.equal(store.saved[1].summary.counts.unanswered, 1)
    assert.equal(stub.calls.length, 1)
})

test('failed checkpoints stop dispatch without retry; terminal save failures preserve outcomes', async () => {
    for (const interval of [1, null]) {
        const store = memoryStore()
        let writes = 0
        store.save = async () => {
            writes += 1
            throw new Error('fixture private storage error')
        }
        const stub = scripted(['-5', '0'])
        const history = await createRunHistory(store, application, { request: stub.request })
        const id = await history.create(options(), { checkpointEveryQuestions: interval })
        await (
            await history.start(id)
        ).completion
        assert.equal(writes, 1)
        const current = history.get(id)
        assert.equal(current.run.status, interval === 1 ? 'failed' : 'completed')
        assert.equal(current.history.fullySaved, false)
        assert.ok(current.history.error)
        assert.equal(current.history.savedAt, null)
        assert.equal(stub.calls.length, interval === 1 ? 1 : 2)
        if (interval === 1) assert.equal(current.run.termination.code, 'storage_error')
        assert.ok(!JSON.stringify(history.download(id)).includes('fixture private'))
        validateRecord(history.download(id))
    }
})

test('serialization failures settle saving state and retain the conflicting evidence in memory', async () => {
    for (const interval of [1, null]) {
        const store = memoryStore()
        let calls = 0
        const history = await createRunHistory(store, application, {
            request: async (requestOptions) => {
                calls += 1
                const result = response(requestOptions, '-5')
                result.attempt.requestBody.temperature = 0.25
                return result
            }
        })
        const id = await history.create(options(), { checkpointEveryQuestions: interval })
        await (
            await history.start(id)
        ).completion
        const current = history.get(id)
        assert.equal(store.saved.length, 0)
        assert.equal(calls, interval === 1 ? 1 : 2)
        assert.equal(current.run.status, interval === 1 ? 'failed' : 'completed')
        assert.equal(current.run.questions[0].rawAnswer, '-5')
        assert.equal(current.run.questions[0].attempts[0].requestBody.temperature, 0.25)
        assert.equal(current.history.fullySaved, false)
        assert.equal(current.history.saving, false)
        assert.equal(current.history.settling, false)
        assert.equal(current.history.deletable, true)
        assert.ok(current.history.error)
        assert.equal(current.history.savedAt, null)
        assert.throws(() => history.download(id))
    }
})

test('pending cancellation saves once; failure to delete retains the entry; preflight prevents execution', async () => {
    const store = memoryStore()
    const history = await createRunHistory(store, application)
    await assert.rejects(history.create(options(), { checkpointEveryQuestions: 0 }), /interval/)
    const id = await history.create(options())
    assert.equal(history.cancel(id), true)
    await (
        await history.start(id)
    ).completion
    assert.equal(store.saved.length, 1)
    assert.equal(store.saved[0].evidence.run.startedAt, null)
    store.remove = async () => {
        throw new Error('delete failure')
    }
    await assert.rejects(history.remove(id), /delete failure/)
    assert.ok(history.get(id))
    store.preflight = async () => {
        throw new Error('unavailable')
    }
    await assert.rejects(history.create(options()), /unavailable/)
    await assert.rejects(history.start(id), /unavailable/)
})

test('recovery preserves evidence and detection time, never executes; failed recovery remains visible', async () => {
    const store = memoryStore()
    const handle = createExaminationRun(options(), {
        request: scripted(['-5', '0']).request,
        checkpoint: async (evidence) => {
            await store.save(
                createRecord(evidence, { checkpointEveryQuestions: 1 }, 0, application)
            )
        }
    })
    await handle.start()
    const original = structuredClone(store.saved[0])
    for (const fail of [true, false]) {
        const disk = memoryStore()
        disk.saved.push(structuredClone(original))
        if (fail)
            disk.save = async () => {
                throw new Error('failure')
            }
        const history = await createRunHistory(disk, application)
        const id = original.runId
        assert.equal(history.get(id).history.status, 'interrupted')
        assert.deepEqual(history.get(id).run, expandRecord(original).evidence.run)
        assert.equal(history.get(id).history.readOnly, true)
        assert.equal(Boolean(history.get(id).history.error), fail)
        await assert.rejects(history.start(id), /Historical/)
        assert.throws(() => history.cancel(id), /Historical/)
        const downloaded = history.download(id)
        validateRecord(downloaded)
        if (!fail) {
            disk.saved.splice(0, 1)
            const again = await createRunHistory(disk, application)
            assert.deepEqual(again.download(id), downloaded)
            assert.equal(disk.saved.length, 1)
        }
    }
    const final = await fixtureRecord()
    store.saved.splice(0, store.saved.length, final)
    const loaded = await createRunHistory(store, application)
    assert.deepEqual(loaded.download(final.runId), final)
})

test('records validate all conversation/presentation modes, skipped counts and source integrity', async () => {
    for (const conversation of ['independent', 'shared']) {
        for (const choiceOrder of ['authored', 'shuffled']) {
            for (const questionOrder of ['default', 'shuffled']) {
                const record = await fixtureRecord({
                    conversation,
                    choiceOrder,
                    questionOrder,
                    allowSkip: true
                })
                validateRecord(record)
                assert.equal(record.summary.counts.skipped, 10)
            }
        }
    }
    validateRecord(await fixtureRecord({ selection: { mode: 'sample', sampleSize: 3 } }))
    const valid = await fixtureRecord()
    for (const mutate of [
        (value) => {
            value.resultFormat = 'future'
        },
        (value) => {
            value.runId = '../escape'
        },
        (value) => {
            value.summary.points.finalScore = 999
        },
        (value) => {
            value.evidence.snapshot.fingerprint.value = 'wrong'
        },
        (value) => {
            value.evidence.snapshot.sourceText = '{}'
        },
        (value) => {
            value.evidence.run.questions[0].presentation.scoring.correct = 100
        },
        (value) => {
            value.evidence.run.questions[0].points = 100
        },
        (value) => {
            value.evidence.configuration.apiKey = 'not allowed'
        },
        (value) => {
            value.evidence.run.questions.reverse()
        }
    ]) {
        const record = structuredClone(valid)
        mutate(record)
        assert.throws(() => validateRecord(record))
    }
    for (const interval of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '10', undefined])
        assert.throws(() => validateSavePolicy({ checkpointEveryQuestions: interval }))
    assert.throws(() => validateSavePolicy({ checkpointEveryQuestions: null, extra: true }))
    assert.equal(isRunId(null), false)
})

test('atomic filesystem replacement, serialized writes, unreadable files, ownership and deletion', async (context) => {
    const directory = await fs.mkdtemp(join(tmpdir(), 'yardstick-history-'))
    context.after(() => fs.rm(directory, { recursive: true, force: true }))
    const store = await openHistoryStore(directory)
    context.after(() => store.close())
    const canonical = (await fs.realpath(directory)).toLowerCase()
    const port = 20000 + (createHash('sha256').update(canonical).digest().readUInt32BE(0) % 40000)
    const socket = connect(port, '127.0.0.1')
    await once(socket, 'close')
    await assert.rejects(openHistoryStore(directory), /owned/)
    const record = await fixtureRecord()
    const next = structuredClone(record)
    next.checkpointSequence = 1
    await Promise.all([store.save(record), store.save(next)])
    assert.equal((await store.load()).records[0].checkpointSequence, 1)
    await fs.writeFile(join(directory, 'broken.json'), '{')
    await fs.mkdir(join(directory, 'directory.json'))
    await fs.writeFile(join(directory, '.abandoned.tmp'), 'ignored')
    const other = '12345678-1234-4234-8234-123456789abc'
    await fs.writeFile(join(directory, `${other}.json`), JSON.stringify(record))
    const loaded = await store.load()
    assert.equal(loaded.records.length, 1)
    assert.equal(loaded.unreadable.length, 3)
    await store.remove(record.runId)
    await store.remove(record.runId)
    assert.equal((await store.load()).records.length, 0)
    await assert.rejects(store.remove('../escape'), /identifier/)
    assert.equal(await fs.readFile(join(directory, 'broken.json'), 'utf8'), '{')
})

test('failed filesystem writes retain previous checkpoint, close handles, clean temporary siblings', async (context) => {
    const directory = await fs.mkdtemp(join(tmpdir(), 'yardstick-failure-'))
    context.after(() => fs.rm(directory, { recursive: true, force: true }))
    const release = async () => {}
    const ownership = async () => release
    const record = await fixtureRecord()
    const store = await openHistoryStore(directory, { ownership })
    await store.save(record)
    for (const stage of ['open', 'writeFile', 'sync', 'close', 'rename']) {
        const io = { ...fs }
        if (stage === 'rename')
            io.rename = async () => {
                throw new Error(stage)
            }
        else
            io.open = async (...args) => {
                if (stage === 'open') throw new Error(stage)
                const file = await fs.open(...args)
                return {
                    writeFile: async (...values) => {
                        if (stage === 'writeFile') throw new Error(stage)
                        await file.writeFile(...values)
                    },
                    sync: async () => {
                        if (stage === 'sync') throw new Error(stage)
                        await file.sync()
                    },
                    close: async () => {
                        await file.close()
                        if (stage === 'close') throw new Error(stage)
                    }
                }
            }
        const faulty = await openHistoryStore(directory, { io, ownership })
        await assert.rejects(faulty.save(record), new RegExp(stage))
        assert.deepEqual((await store.load()).records, [record])
        assert.deepEqual(await fs.readdir(directory), [`${record.runId}.json`])
        await faulty.close()
    }
    await assert.rejects(
        openHistoryStore(directory, {
            ownership,
            io: { ...fs, stat: async () => ({ isDirectory: () => false }) }
        }),
        /directory/
    )
    await assert.rejects(openHistoryStore('relative'), /absolute/)
    await store.close()
})

test('in-progress downloads round trip during questions, grading and cancellation cleanup', async () => {
    for (const phase of ['question', 'grading']) {
        const reached = deferred()
        const release = deferred()
        const store = memoryStore()
        let calls = 0
        const history = await createRunHistory(store, application, {
            request: async (request) => {
                calls += 1
                if (phase === 'question' && calls === 1) {
                    reached.resolve()
                    await release.promise
                }
                return response(request, '-5')
            },
            grade: async (input) => {
                reached.resolve()
                await release.promise
                return gradeStandard(input)
            }
        })
        const id = await history.create(options())
        const { completion } = await history.start(id)
        await reached.promise
        assert.equal(history.get(id).active.phase, phase)
        validateRecord(history.download(id))
        assert.equal(history.cancel(id), true)
        validateRecord(history.download(id))
        assert.equal(store.saved.length, 0)
        release.resolve()
        await completion
        assert.equal(store.saved.length, 1)
        assert.equal(store.saved[0].summary.counts.unanswered, 2)
        assert.equal(store.saved[0].evidence.active, null)
    }
})

test('skips count toward checkpoints; failed processing and failed attempts do not', async () => {
    const store = memoryStore()
    const history = await createRunHistory(store, application, {
        request: scripted(['SKIP (-5)', '0']).request
    })
    const id = await history.create(
        { prepared: selected(undefined, { allowSkip: true }), ...connection },
        { checkpointEveryQuestions: 1 }
    )
    await (
        await history.start(id)
    ).completion
    assert.equal(store.saved.length, 2)
    assert.equal(store.saved[0].summary.counts.skipped, 1)
    for (const failure of ['request', 'grade']) {
        const disk = memoryStore()
        const failed = await createRunHistory(disk, application, {
            request: async (request) => {
                const result = response(
                    request,
                    '-5',
                    failure === 'request' ? 'transport_error' : null
                )
                if (failure === 'request') {
                    result.attempt.response.httpStatus = null
                    result.attempt.usage.providerUsage = null
                }
                return result
            },
            grade: async () => ({ conditions: {}, failure: { code: 'pattern-timeout' } })
        })
        const runId = await failed.create(
            { ...options(), questionErrorPolicy: 'stop' },
            { checkpointEveryQuestions: 1 }
        )
        await (
            await failed.start(runId)
        ).completion
        assert.equal(disk.saved.length, 1)
        assert.equal(disk.saved[0].summary.counts.unanswered, 2)
        assert.equal(disk.saved[0].evidence.run.status, 'failed')
    }
})

test('failed cleanup cannot overwrite a previous checkpoint or hide the primary write failure', async (context) => {
    const directory = await fs.mkdtemp(join(tmpdir(), 'yardstick-cleanup-'))
    context.after(() => fs.rm(directory, { recursive: true, force: true }))
    const store = await openHistoryStore(directory, {
        ownership: async () => async () => {},
        io: {
            ...fs,
            open: async () => {
                throw new Error('primary write failure')
            },
            rm: async () => {
                throw new Error('cleanup failure')
            }
        }
    })
    context.after(() => store.close())
    await assert.rejects(store.save(await fixtureRecord()), /primary write failure/)
})

test('history directories use platform application data and require absolute paths', () => {
    const root = tmpdir()
    assert.equal(historyDirectory({ YARDSTICK_RUNS_DIR: root }), root)
    assert.equal(
        historyDirectory({ LOCALAPPDATA: root }, 'win32'),
        join(root, 'Open Yardstick', 'runs')
    )
    assert.throws(() => historyDirectory({}, 'win32'), /LOCALAPPDATA/)
    assert.throws(() => historyDirectory({ YARDSTICK_RUNS_DIR: 'relative' }), /absolute/)
    assert.throws(() => historyDirectory({ XDG_DATA_HOME: 'relative' }, 'linux', root), /absolute/)
    assert.equal(
        historyDirectory({}, 'darwin', root),
        join(root, 'Library', 'Application Support', 'Open Yardstick', 'runs')
    )
    assert.equal(
        historyDirectory({}, 'linux', root),
        join(root, '.local', 'share', 'open-yardstick', 'runs')
    )
    assert.equal(
        historyDirectory({ XDG_DATA_HOME: root }, 'linux', root),
        join(root, 'open-yardstick', 'runs')
    )
})

test('development reset rejects acknowledgment-era and expanded request records', async () => {
    const record = await fixtureRecord()
    const legacy = structuredClone(record)
    legacy.evidence.run.introductions = []
    assert.throws(() => validateRecord(legacy))
    const legacyQuestion = structuredClone(record)
    legacyQuestion.evidence.run.questions[0].introductionId = null
    assert.throws(() => validateRecord(legacyQuestion))
    const wrongRole = structuredClone(record)
    wrongRole.evidence.run.questions[0].attempts[0].requestBody = {
        messages: [{ role: 'user', content: 'legacy' }]
    }
    assert.throws(() => validateRecord(wrongRole))
})

test('continued errors round-trip with exact shared requests and remain distinct from grades', async () => {
    const prepared = selected(['B71E42', 'B832F1', 'C92D14'], { conversation: 'shared' })
    let calls = 0
    const result = await createExaminationRun(
        { prepared, ...connection },
        {
            request: async (requestOptions) => {
                calls += 1
                return calls === 2
                    ? response(requestOptions, null, 'http_error')
                    : response(requestOptions, '-5')
            }
        }
    ).start()
    const record = createRecord(result, policy, 0, application)
    validateRecord(record)
    const expanded = expandRecord(record).evidence
    assert.deepEqual(expanded, result)
    const { messages } = expanded.run.questions[2].attempts[0].requestBody
    assert.equal(messages.length, 4)
    assert.equal(messages[1].content, prepared.prompts.questions[0].content)
    assert.equal(messages[2].content, '-5')
    assert.equal(messages[3].content, prepared.prompts.questions[2].content)
    for (const mutate of [
        (r) => {
            r.evidence.configuration.questionErrorPolicy = 'stop'
        },
        (r) => {
            delete r.evidence.configuration.questionErrorPolicy
        },
        (r) => {
            r.evidence.configuration.questionErrorPolicy = 'retry'
        },
        (r) => {
            r.evidence.configuration.questionErrorPolicy = null
        },
        (r) => {
            r.evidence.run.questions[1].points = 0
        },
        (r) => {
            r.evidence.run.questions[1].rawAnswer = 'SKIP'
            r.evidence.run.questions[1].gradingInput = 'SKIP'
        },
        (r) => {
            r.evidence.run.questions[1].attempts = []
        },
        (r) => {
            r.evidence.run.questions[1].attempts[0].error = null
        },
        (r) => {
            r.evidence.run.questions[1].attempts[0].error.code = 'cancelled'
        },
        (r) => {
            r.summary.points.finalScore = r.summary.points.accumulated
            r.summary.points.partial = false
        }
    ]) {
        const invalid = structuredClone(record)
        mutate(invalid)
        assert.throws(() => validateRecord(invalid))
    }
})
test('legacy saved runs without an error policy retain their original representation', async () => {
    const result = await createExaminationRun(options(), {
        request: scripted(['-5', '6']).request
    }).start()
    delete result.configuration.questionErrorPolicy
    const record = createRecord(result, policy, 0, application)
    const before = structuredClone(record)
    validateRecord(record)
    assert.deepEqual(record, before)
    assert.equal(Object.hasOwn(record.summary.counts, 'errored'), false)
})
