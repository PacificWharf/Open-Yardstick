import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createRunBatches } from '../src/batches.js'
import { createRunHistory } from '../src/history/runs.js'
import { validateRecord } from '../src/history/record.js'
import { prepareExamination } from '../src/preparation.js'

const source = await readFile(new URL('../tests/smoke.json', import.meta.url), 'utf8')
const application = {
    name: 'open-yardstick',
    version: '1',
    runtime: process.version,
    sourceRevision: null,
    sourceDirty: null
}

for (const conversation of ['independent', 'shared']) {
    test(`batch executes and saves fresh ${conversation} runs through the real adapter and history`, async (t) => {
        const requests = []
        const server = createServer(async (request, response) => {
            let body = ''
            for await (const chunk of request) body += chunk
            requests.push(JSON.parse(body))
            response.setHeader('Content-Type', 'application/json')
            response.end(
                JSON.stringify({
                    choices: [
                        { message: { role: 'assistant', content: 'SKIP' }, finish_reason: 'stop' }
                    ],
                    usage: { prompt_tokens: 4, completion_tokens: 1 }
                })
            )
        })
        server.listen(0, '127.0.0.1')
        await once(server, 'listening')
        t.after(() => {
            server.closeAllConnections()
            server.close()
        })
        let notifySave
        const saving = new Promise((resolve) => {
            notifySave = resolve
        })
        let releaseSave
        const waitForSave = new Promise((resolve) => {
            releaseSave = resolve
        })
        const saved = []
        const store = {
            directory: '/fixture',
            load: async () => ({ records: [], unreadable: [] }),
            preflight: async () => {},
            save: async (record) => {
                validateRecord(record)
                if (saved.length === 0) {
                    notifySave()
                    await waitForSave
                }
                saved.push(structuredClone(record))
            },
            remove: async () => {}
        }
        const history = await createRunHistory(store, application)
        const batches = createRunBatches(history)
        const prepared = prepareExamination(source, {
            conversation,
            questionOrder: 'shuffled',
            choiceOrder: 'shuffled',
            allowSkip: true
        })
        const id = await batches.create(
            { prepared, url: `http://127.0.0.1:${server.address().port}/chat`, model: 'fixture' },
            undefined,
            3
        )
        assert.equal(requests.length, 0)
        const { completion } = batches.start(id)
        await Promise.race([
            saving,
            completion.then(() => {
                throw new Error(
                    `Batch ended before the first save: ${JSON.stringify(batches.get(id))}`
                )
            })
        ])
        assert.equal(requests.length, 10)
        assert.equal(batches.get(id).runIds.length, 1)
        assert.equal(history.get(id).history.saving, true)
        releaseSave()
        await completion
        assert.equal(batches.get(id).status, 'completed')
        assert.equal(saved.length, 3)
        assert.equal(new Set(saved.map((record) => record.runId)).size, 3)
        for (const runId of batches.get(id).runIds) {
            const entry = history.get(runId)
            assert.equal(entry.history.fullySaved, true)
            assert.equal(entry.run.summary.counts.skipped, 10)
            assert.deepEqual(entry.plan, prepared.plan)
        }
        for (let repeat = 0; repeat < 3; repeat += 1) {
            const messages = requests
                .slice(repeat * 10, (repeat + 1) * 10)
                .map((request) => request.messages)
            assert.deepEqual(
                messages.map((items) => items.length),
                conversation === 'shared' ? [2, 4, 6, 8, 10, 12, 14, 16, 18, 20] : Array(10).fill(2)
            )
            assert.deepEqual(
                messages,
                requests.slice(0, 10).map((request) => request.messages)
            )
        }
    })
}

for (const conversation of ['independent', 'shared'])
    test(`batch continues after HTTP errors and saves checkpoints in ${conversation}`, async (t) => {
        const requests = []
        const server = createServer(async (req, res) => {
            let body = ''
            for await (const chunk of req) body += chunk
            requests.push(JSON.parse(body))
            res.setHeader('Content-Type', 'application/json')
            if (requests.length % 3 === 2) {
                res.statusCode = 500
                res.end(JSON.stringify({ error: { message: 'Fixture unsupported input' } }))
            } else
                res.end(
                    JSON.stringify({
                        choices: [
                            {
                                message: { role: 'assistant', content: 'SKIP' },
                                finish_reason: 'stop'
                            }
                        ]
                    })
                )
        })
        server.listen(0, '127.0.0.1')
        await once(server, 'listening')
        t.after(() => {
            server.closeAllConnections()
            server.close()
        })
        const saved = []
        const store = {
            directory: '/fixture',
            load: async () => ({ records: [], unreadable: [] }),
            preflight: async () => {},
            save: async (record) => {
                validateRecord(record)
                saved.push(structuredClone(record))
            }
        }
        const history = await createRunHistory(store, application)
        const batches = createRunBatches(history)
        const prepared = prepareExamination(source, {
            conversation,
            allowSkip: true,
            selection: { mode: 'ids', requestedIds: ['B71E42', 'B832F1', 'C92D14'] }
        })
        const id = await batches.create(
            {
                prepared,
                url: `http://127.0.0.1:${server.address().port}/chat`,
                model: 'fixture'
            },
            { checkpointEveryQuestions: 1 },
            2
        )
        await batches.start(id).completion
        assert.equal(batches.get(id).status, 'completed')
        assert.equal(batches.get(id).completedRuns, 2)
        assert.equal(requests.length, 6)
        assert.equal(saved.length, 6)
        for (const runId of batches.get(id).runIds) {
            const run = history.get(runId)
            assert.equal(run.run.status, 'completed')
            assert.equal(run.history.fullySaved, true)
            assert.equal(run.run.summary.counts.skipped, 2)
            assert.equal(run.run.summary.counts.errored, 1)
            assert.equal(run.run.summary.points.finalScore, null)
            validateRecord(history.download(runId))
        }
        assert.equal(saved[1].summary.counts.errored, 1)
        assert.equal(saved[1].summary.counts.unanswered, 1)
        assert.equal(requests[2].messages.length, conversation === 'shared' ? 4 : 2)
        const reloaded = await createRunHistory(
            { ...store, load: async () => ({ records: [saved[2], saved[5]], unreadable: [] }) },
            application
        )
        for (const runId of batches.get(id).runIds)
            assert.equal(reloaded.get(runId).run.summary.counts.errored, 1)
    })
