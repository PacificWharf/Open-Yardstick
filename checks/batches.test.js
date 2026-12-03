import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRunBatches, validateRunCount } from '../src/batches.js'

const deferred = () => {
    let resolve
    const promise = new Promise((done) => {
        resolve = done
    })
    return { promise, resolve }
}
const options = () => ({
    prepared: Object.freeze({ plan: { questions: [{ questionId: 'A' }, { questionId: 'B' }] } }),
    generationParameters: { temperature: 0 },
    apiKey: 'fixture-secret'
})
const fixture = () => {
    const entries = new Map()
    const created = []
    const started = []
    const cancelled = []
    const history = {
        create: async (settings, policy) => {
            const id = String(created.length + 1)
            created.push({ settings, policy })
            entries.set(id, {
                run: { status: 'pending' },
                history: { fullySaved: false, error: null }
            })
            return id
        },
        start: async (id) => {
            started.push(id)
            const entry = entries.get(id)
            if (entry.run.status === 'pending') entry.run.status = 'completed'
            entry.history.fullySaved = true
            return { completion: Promise.resolve() }
        },
        cancel: (id) => {
            cancelled.push(id)
            const entry = entries.get(id)
            if (entry.run.status === 'pending') entry.run.status = 'cancelled'
        },
        get: (id) => structuredClone(entries.get(id))
    }
    return { history, entries, created, started, cancelled, batches: createRunBatches(history) }
}

test('validates count defaults and bounds before creating evidence', async () => {
    assert.equal(validateRunCount(), 1)
    for (const count of [1, 20]) assert.equal(validateRunCount(count), count)
    const { batches, created } = fixture()
    for (const count of [0, 21, -1, 1.1, NaN, Infinity, null, '2', {}, true])
        await assert.rejects(batches.create(options(), undefined, count), /integer from 1 to 20/)
    assert.equal(created.length, 0)
    const id = await batches.create(options())
    assert.equal(batches.get(id).requestedRuns, 1)
    await batches.start(id).completion
    assert.equal(batches.get(id).status, 'completed')
})

test('prepares no requests at review; serial repeats share the plan but not runner state', async () => {
    const { batches, created, started, history } = fixture()
    const supplied = options()
    const policy = { checkpointEveryQuestions: 1 }
    const id = await batches.create(supplied, policy, 20)
    supplied.generationParameters.temperature = 2
    policy.checkpointEveryQuestions = 100
    assert.equal(created.length, 1)
    assert.equal(started.length, 0)
    assert.equal(batches.get(id).status, 'pending')
    assert.equal(batches.get(id).totalRequests, 40)
    const gate = deferred()
    const original = history.start
    history.start = async (runId) => {
        const result = await original(runId)
        if (runId === '1') result.completion = gate.promise
        return result
    }
    const first = batches.start(id)
    assert.equal(first.completion, batches.start(id).completion)
    await Promise.resolve()
    assert.equal(created.length, 1)
    assert.equal(batches.get(id).status, 'running')
    gate.resolve()
    await first.completion
    assert.equal(created.length, 20)
    assert.equal(started.length, 20)
    assert.equal(batches.get(id).completedRuns, 20)
    assert.equal(batches.get(id).status, 'completed')
    assert.equal(batches.forRun('20').batchId, id)
    assert.equal(batches.forRun('absent'), null)
    assert.equal(batches.get('absent'), null)
    assert.equal(batches.cancel(id), false)
    assert.equal(batches.start(id).completion, first.completion)
    for (const { settings, policy: savedPolicy } of created) {
        assert.equal(settings.prepared, supplied.prepared)
        assert.equal(settings.generationParameters.temperature, 0)
        assert.equal(savedPolicy.checkpointEveryQuestions, 1)
    }
    const snapshot = batches.get(id)
    snapshot.runIds.length = 0
    assert.equal(batches.get(id).runIds.length, 20)
    assert.ok(!JSON.stringify(batches.get(id)).includes('fixture-secret'))
})

test('stops on model failure, direct cancellation, save failure, or missing final save', async () => {
    for (const [status, saved, error, expected] of [
        ['failed', true, null, 'failed'],
        ['cancelled', true, null, 'cancelled'],
        ['completed', false, 'save error', 'failed'],
        ['completed', false, null, 'failed']
    ]) {
        const { batches, history, entries, created } = fixture()
        history.start = async (id) => {
            entries.set(id, { run: { status }, history: { fullySaved: saved, error } })
            return { completion: Promise.resolve() }
        }
        const id = await batches.create(options(), undefined, 3)
        await batches.start(id).completion
        assert.equal(batches.get(id).status, expected)
        assert.equal(created.length, 1)
        assert.equal(batches.cancel(id), false)
    }
})

test('cancels before start and while waiting for the current run to save', async () => {
    {
        const { batches, created } = fixture()
        const id = await batches.create(options(), undefined, 3)
        assert.equal(batches.cancel(id), true)
        assert.equal(batches.cancel(id), false)
        await batches.start(id).completion
        assert.equal(batches.get(id).status, 'cancelled')
        assert.equal(created.length, 1)
        assert.equal(batches.get(id).completedRuns, 0)
    }
    {
        const { batches, history, created } = fixture()
        const gate = deferred()
        const original = history.start
        history.start = async (id) => {
            await original(id)
            return { completion: gate.promise }
        }
        const id = await batches.create(options(), undefined, 3)
        const { completion } = batches.start(id)
        assert.equal(batches.cancel(id), true)
        assert.equal(batches.get(id).stopping, true)
        gate.resolve()
        await completion
        assert.equal(batches.get(id).status, 'cancelled')
        assert.equal(batches.get(id).completedRuns, 1)
        assert.equal(created.length, 1)
    }
})

test('cancellation during lazy creation prevents that run from sending requests', async () => {
    const { batches, history, created, entries } = fixture()
    const entered = deferred()
    const release = deferred()
    const original = history.create
    history.create = async (...args) => {
        if (created.length === 1) {
            entered.resolve()
            await release.promise
        }
        return original(...args)
    }
    const id = await batches.create(options(), undefined, 3)
    const { completion } = batches.start(id)
    await entered.promise
    batches.cancel(id)
    release.resolve()
    await completion
    assert.equal(created.length, 2)
    assert.equal(entries.get('2').run.status, 'cancelled')
    assert.equal(batches.get(id).status, 'cancelled')
    assert.equal(batches.get(id).completedRuns, 1)
})

test('creation/start/finalization errors stop the batch without exposing exception text', async () => {
    for (const phase of ['create', 'start', 'completion']) {
        const { batches, history, created, cancelled } = fixture()
        const id = await batches.create(options(), undefined, 3)
        if (phase === 'create')
            history.create = async () => {
                throw new Error('fixture-secret')
            }
        if (phase === 'start')
            history.start = async () => {
                throw new Error('fixture-secret')
            }
        if (phase === 'completion')
            history.start = async () => ({
                completion: Promise.reject(new Error('fixture-secret'))
            })
        await batches.start(id).completion
        assert.equal(batches.get(id).status, 'failed')
        assert.equal(created.length, 1)
        assert.ok(cancelled.includes('1'))
        assert.ok(!JSON.stringify(batches.get(id)).includes('fixture-secret'))
    }
    const { batches, history } = fixture()
    history.create = async () => {
        throw new Error('preflight failed')
    }
    await assert.rejects(batches.create(options(), undefined, 2), /preflight failed/)
    assert.equal(batches.get('1'), null)
    assert.throws(() => batches.start('missing'), /Batch not found/)
    assert.throws(() => batches.cancel('missing'), /Batch not found/)
})
