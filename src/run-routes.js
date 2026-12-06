import express from 'express'
import { prepareExamination } from './preparation.js'
import { readFile } from 'node:fs/promises'
import { historyDirectory, openHistoryStore } from './history/store.js'
import { createRunHistory } from './history/runs.js'
import { loadExamination } from './library.js'
import { loadCustomExamination } from './custom-examinations.js'
import { prepareChatRequest } from './endpoints/chat-completions.js'
import { containsCredential } from './endpoints/evidence.js'
import { buildRunComparison } from './comparison.js'
import { createRunBatches, validateRunCount } from './batches.js'

const SOURCE_LIMIT = 5 * 1024 * 1024
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

export const runRoutes = express.Router()
let history
let batches
export const initializeRunHistory = async () => {
    const store = await openHistoryStore(historyDirectory())
    try {
        const { name, version } = JSON.parse(
            await readFile(new URL('../package.json', import.meta.url), 'utf8')
        )
        history = await createRunHistory(store, {
            name,
            version,
            runtime: process.version,
            sourceRevision: null,
            sourceDirty: null
        })
        batches = createRunBatches(history)
    } catch (error) {
        await store.close()
        throw error
    }
    return store
}
runRoutes.use((request, response, next) => {
    const hostname = request.hostname.toLowerCase()
    const localAddress = request.socket.localAddress?.replace('::ffff:', '')
    const allowedHosts = [
        'localhost',
        '127.0.0.1',
        '[::1]',
        localAddress,
        process.env.HOST,
        ...(process.env.ALLOWED_HOSTS ?? '').split(',').map((host) => host.trim().toLowerCase())
    ]
    if (!allowedHosts.includes(hostname)) {
        response.status(403).json({ error: 'Run access requires the local application address.' })
        return
    }
    if (request.method === 'POST') {
        const origin = request.get('origin')
        if (
            request.get('X-Open-Yardstick') !== '1' ||
            (origin && origin !== `${request.protocol}://${request.get('host')}`)
        ) {
            response.status(403).json({ error: 'Use the application to control runs.' })
            return
        }
        if (!request.is('application/json')) {
            response.status(415).json({ error: 'Send an application/json request.' })
            return
        }
    }
    next()
})
// JSON escaping can expand uploaded source text by up to six times its byte length.
runRoutes.use(express.json({ limit: SOURCE_LIMIT * 6 + 65536, inflate: false }))
runRoutes.post('/models', async (request, response) => {
    const { body } = request
    if (!object(body) || Object.keys(body).some((key) => !['url', 'apiKey'].includes(key))) {
        response.status(400).json({ error: 'Supply a model discovery URL and optional API key.' })
        return
    }
    const apiKey = body.apiKey ?? null
    try {
        prepareChatRequest({
            url: body.url,
            apiKey,
            model: 'model-discovery',
            messages: [{ role: 'user', content: '' }]
        })
    } catch {
        body.apiKey = null
        response.status(422).json({
            error: 'Use a complete HTTP(S) discovery URL without credentials, and a valid optional API key.'
        })
        return
    }
    try {
        const result = await fetch(body.url, {
            headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
            redirect: 'error',
            signal: AbortSignal.timeout(10000)
        })
        if (!result.ok) {
            await result.body?.cancel()
            response.status(502).json({
                error: `Model discovery returned HTTP ${result.status}. Check the URL and API key, or enter a model manually.`
            })
            return
        }
        const chunks = []
        let size = 0
        for await (const chunk of result.body) {
            size += chunk.length
            if (size > 1024 * 1024) throw new Error('Discovery response limit')
            chunks.push(chunk)
        }
        const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (
            !Array.isArray(payload?.data) ||
            payload.data.some(
                (item) =>
                    !object(item) ||
                    typeof item.id !== 'string' ||
                    !item.id.trim() ||
                    containsCredential(item.id, apiKey)
            )
        )
            throw new Error('Invalid model list')
        response.json({ models: [...new Set(payload.data.map(({ id }) => id))] })
    } catch {
        response.status(502).json({
            error: 'Unable to read a model list within 10 seconds. Check the discovery URL, or enter a model manually.'
        })
    } finally {
        body.apiKey = null
    }
})
runRoutes.post('/', async (request, response) => {
    const { body } = request
    if (
        !object(body) ||
        Object.keys(body).some(
            (key) =>
                !['source', 'settings', 'connection', 'apiKey', 'savePolicy', 'runCount'].includes(
                    key
                )
        ) ||
        !object(body.source) ||
        !object(body.connection)
    ) {
        response
            .status(400)
            .json({ error: 'Supply an examination source, settings, and connection.' })
        return
    }
    const keys = Object.keys(body.source)
    if (
        keys.length !== 1 ||
        !['filename', 'text', 'customKey', 'repeatRunId'].includes(keys[0]) ||
        typeof body.source[keys[0]] !== 'string'
    ) {
        response
            .status(400)
            .json({ error: 'Choose exactly one library filename or uploaded source text.' })
        return
    }
    if (
        Object.keys(body.connection).some(
            (key) =>
                ![
                    'url',
                    'model',
                    'generationParameters',
                    'requestTimeoutMs',
                    'questionErrorPolicy'
                ].includes(key)
        )
    ) {
        response.status(400).json({ error: 'Unknown connection setting.' })
        return
    }
    let sourceText = body.source.text
    let resources
    if (Object.hasOwn(body.source, 'repeatRunId')) {
        const previous = history.get(body.source.repeatRunId)
        if (!previous) {
            response.status(404).json({ error: 'Original run not found.' })
            return
        }
        ;({ sourceText, resources } = previous.snapshot)
    }
    if (Object.hasOwn(body.source, 'filename') || Object.hasOwn(body.source, 'customKey')) {
        const loaded = Object.hasOwn(body.source, 'customKey')
            ? await loadCustomExamination(body.source.customKey)
            : await loadExamination(body.source.filename)
        if (!loaded) {
            response.status(404).json({ error: 'Examination file not found. Reload the library.' })
            return
        }
        if (!loaded.valid) {
            response
                .status(422)
                .json({ error: 'The examination is invalid.', errors: loaded.errors })
            return
        }
        ;({ sourceText } = loaded)
        resources = loaded.resourceSnapshot
    }
    if (Buffer.byteLength(sourceText, 'utf8') > SOURCE_LIMIT) {
        response.status(413).json({ error: 'Examination source exceeds the 5 MiB limit.' })
        return
    }
    try {
        const count = validateRunCount(body.runCount)
        const prepared = prepareExamination(sourceText, body.settings, { resources })
        const options = { prepared, ...body.connection, apiKey: body.apiKey ?? null }
        if (count === 1) {
            const runId = await history.create(options, body.savePolicy)
            response.status(201).json({ runId })
        } else {
            const batchId = await batches.create(options, body.savePolicy, count)
            response.status(201).json({ batchId })
        }
    } catch (error) {
        if (!(error instanceof TypeError)) throw error
        response.status(422).json({ error: error.message })
    } finally {
        // The runner/batch holds the transient token until execution ends or is cancelled.
        body.apiKey = null
    }
})
runRoutes.get('/', (_request, response) => {
    const { runs, directory, unreadable } = history.list()
    response.json({
        directory,
        unreadable,
        runs: runs.map(({ run, snapshot, plan, configuration, history: saved }) => {
            return {
                runId: run.runId,
                title: snapshot.definition.metadata.title,
                examination: {
                    id: snapshot.id,
                    version: snapshot.version,
                    formatVersion: snapshot.formatVersion
                },
                model: configuration.model,
                status: saved.status,
                history: saved,
                points: run.summary.points,
                counts: run.summary.counts,
                startedAt: run.startedAt,
                conversation: plan.conversation,
                elapsedMs: run.summary.timing.elapsedMs
            }
        })
    })
})
runRoutes.get('/compare', (request, response) => {
    const ids = request.query.run
    if (!Array.isArray(ids) || ids.length < 2 || ids.some((id) => typeof id !== 'string' || !id)) {
        response.status(400).json({ error: 'Select at least two runs to compare.' })
        return
    }
    const entries = ids.map((id) => history.get(id))
    if (entries.some((entry) => !entry)) {
        response.status(404).json({
            error: 'A selected run is unavailable. It may have been deleted or could not be loaded. Use Choose runs to update the selection.'
        })
        return
    }
    response.json(buildRunComparison(entries))
})
runRoutes.use('/batches/:batchId', (request, response, next) => {
    const batch = batches.get(request.params.batchId)
    if (!batch) {
        response.status(404).json({
            error: 'Batch not found. Batches do not survive server restarts; saved runs remain in Run history.'
        })
        return
    }
    response.locals.batch = batch
    next()
})
runRoutes.get('/batches/:batchId', (_request, response) => {
    const { batch } = response.locals
    response.json({ batch, evidence: history.get(batch.currentRunId) })
})
runRoutes.post('/batches/:batchId/start', (_request, response) => {
    batches.start(response.locals.batch.batchId)
    response.status(202).json({ accepted: true })
})
runRoutes.post('/batches/:batchId/cancel', (_request, response) => {
    response.json({ changed: batches.cancel(response.locals.batch.batchId) })
})
runRoutes.use('/:runId', (request, response, next) => {
    const entry = history.get(request.params.runId)
    if (!entry) {
        response
            .status(404)
            .json({ error: 'Run not found. It may have been deleted or never saved.' })
        return
    }
    response.locals.runId = request.params.runId
    next()
})
runRoutes.get('/:runId', (_request, response) => {
    response.json({
        ...history.get(response.locals.runId),
        batch: batches.forRun(response.locals.runId)
    })
})
runRoutes.post('/:runId/start', async (_request, response) => {
    if (batches.forRun(response.locals.runId))
        throw new TypeError('Use the batch page to start these runs.')
    // start() is idempotent; repeated clicks or a lost response cannot start another run.
    await history.start(response.locals.runId)
    response.status(202).json({ accepted: true })
})
runRoutes.post('/:runId/cancel', (_request, response) => {
    const batch = batches.forRun(response.locals.runId)
    if (batch) {
        response.json({ changed: batches.cancel(batch.batchId) })
        return
    }
    response.json({ changed: history.cancel(response.locals.runId) })
})
runRoutes.get('/:runId/download', (_request, response) => {
    const record = history.download(response.locals.runId)
    response.set('Content-Disposition', `attachment; filename="${record.runId}.json"`)
    response.json(record)
})
runRoutes.post('/:runId/delete', async (_request, response) => {
    const batch = batches.forRun(response.locals.runId)
    if (batch && ['pending', 'running'].includes(batch.status))
        throw new TypeError('Wait for the batch to settle before deleting its runs.')
    await history.remove(response.locals.runId)
    response.json({ deleted: true })
})
runRoutes.use((error, _request, response, _next) => {
    if (error instanceof TypeError) {
        response.status(409).json({ error: error.message })
        return
    }
    const status = [400, 413, 415].includes(error.status) ? error.status : 500
    const message = {
        400: 'Malformed JSON request.',
        413: 'Request exceeds the upload limit.',
        415: 'Unsupported request encoding.',
        500: 'The local server could not process this run request.'
    }
    response.status(status).json({ error: message[status] })
})
