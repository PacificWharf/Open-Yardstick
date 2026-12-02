import express from 'express'
import { prepareExamination } from './preparation.js'
import { createExaminationRun } from './runner.js'
import { loadExamination } from './library.js'
import { prepareChatRequest } from './endpoints/chat-completions.js'
import { containsCredential } from './endpoints/evidence.js'

const SOURCE_LIMIT = 5 * 1024 * 1024
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

// One process-local collection. No disk persistence, credential configuration store, or scheduler.
export const runRoutes = express.Router()
const runs = new Map()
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
            (key) => !['source', 'settings', 'connection', 'apiKey'].includes(key)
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
        !['filename', 'text'].includes(keys[0]) ||
        typeof body.source[keys[0]] !== 'string'
    ) {
        response
            .status(400)
            .json({ error: 'Choose exactly one library filename or uploaded source text.' })
        return
    }
    if (
        Object.keys(body.connection).some(
            (key) => !['url', 'model', 'generationParameters', 'requestTimeoutMs'].includes(key)
        )
    ) {
        response.status(400).json({ error: 'Unknown connection setting.' })
        return
    }
    let sourceText = body.source.text
    if (Object.hasOwn(body.source, 'filename')) {
        const loaded = await loadExamination(body.source.filename)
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
    }
    if (Buffer.byteLength(sourceText, 'utf8') > SOURCE_LIMIT) {
        response.status(413).json({ error: 'Examination source exceeds the 5 MiB limit.' })
        return
    }
    try {
        const prepared = prepareExamination(sourceText, body.settings)
        const handle = createExaminationRun({
            prepared,
            ...body.connection,
            apiKey: body.apiKey ?? null
        })
        const { runId } = handle.getSnapshot().run
        runs.set(runId, { handle, finalizationFailed: false })
        response.status(201).json({ runId })
    } catch (error) {
        if (!(error instanceof TypeError)) throw error
        response.status(422).json({ error: error.message })
    } finally {
        // The runner holds the transient token only until this run ends or is cancelled.
        body.apiKey = null
    }
})
runRoutes.get('/', (_request, response) => {
    response.json({
        runs: [...runs.values()]
            .map(({ handle, finalizationFailed }) => {
                const { run, snapshot, configuration } = handle.getSnapshot()
                return {
                    runId: run.runId,
                    title: snapshot.definition.metadata.title,
                    model: configuration.model,
                    status: run.status,
                    finalizationFailed,
                    points: run.summary.points,
                    counts: run.summary.counts,
                    startedAt: run.startedAt
                }
            })
            .reverse()
    })
})
runRoutes.use('/:runId', (request, response, next) => {
    const entry = runs.get(request.params.runId)
    if (!entry) {
        response
            .status(404)
            .json({ error: 'Run not found. Runs are kept only until the server restarts.' })
        return
    }
    response.locals.entry = entry
    next()
})
runRoutes.get('/:runId', (_request, response) => {
    const { entry } = response.locals
    if (entry.finalizationFailed) {
        response.status(500).json({ error: 'Run evidence could not be finalized.' })
        return
    }
    response.json(entry.handle.getSnapshot())
})
runRoutes.post('/:runId/start', (_request, response) => {
    const { entry } = response.locals
    // start() is idempotent; repeated clicks or a lost response cannot start another run.
    void entry.handle.start().catch(() => {
        entry.finalizationFailed = true
    })
    response.status(202).json({ accepted: true })
})
runRoutes.post('/:runId/cancel', (_request, response) => {
    response.json({ changed: response.locals.entry.handle.cancel() })
})
runRoutes.use((error, _request, response, _next) => {
    const status = [400, 413, 415].includes(error.status) ? error.status : 500
    const message = {
        400: 'Malformed JSON request.',
        413: 'Request exceeds the upload limit.',
        415: 'Unsupported request encoding.',
        500: 'The local server could not process this run request.'
    }
    response.status(status).json({ error: message[status] })
})
