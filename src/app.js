import express from 'express'
import { fileURLToPath } from 'node:url'
import { inspectExamination } from './examinations.js'
import { floatAllowance } from './formats/standard-1/numeric.js'
import { listExaminations, loadExamination } from './library.js'
import { runRoutes } from './run-routes.js'
import {
    listCustomExaminations,
    loadCustomExamination,
    saveCustomExamination,
    deleteCustomExamination
} from './custom-examinations.js'

export const MAX_EXAMINATION_BYTES = 5 * 1024 * 1024
export const app = express()
const inspectionDetails = (result) => {
    if (!result.valid) return result
    return {
        ...result,
        answerTolerances: Object.fromEntries(
            Object.entries(result.examination.questions)
                .filter(([, question]) => question.answer.type === 'float')
                .map(([id, question]) => [id, floatAllowance(question.answer)])
        )
    }
}
app.disable('x-powered-by')
app.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store')
    response.set('X-Content-Type-Options', 'nosniff')
    response.set(
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' data:; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
    )
    next()
})
app.use('/api/examinations', (request, response, next) => {
    const allowed = [
        'localhost',
        '127.0.0.1',
        '[::1]',
        request.socket.localAddress?.replace('::ffff:', ''),
        process.env.HOST,
        ...(process.env.ALLOWED_HOSTS ?? '').split(',').map((host) => host.trim().toLowerCase())
    ]
    if (!allowed.includes(request.hostname.toLowerCase())) {
        response
            .status(403)
            .json({ error: 'Examination access requires the local application address.' })
        return
    }
    next()
})
app.get('/api/examinations', async (_request, response) => {
    const examinations = await listExaminations()
    try {
        response.json({ examinations, customExaminations: await listCustomExaminations() })
    } catch {
        response.json({
            examinations,
            customExaminations: [],
            customError:
                'Custom exams could not be read. Check the custom examination directory and try again.'
        })
    }
})
app.get('/api/examinations/custom/:key', async (request, response) => {
    const result = await loadCustomExamination(request.params.key)
    if (!result) {
        response.status(404).json({
            valid: false,
            errors: [{ path: '/', message: 'Custom examination not found.' }]
        })
        return
    }
    response.status(result.valid ? 200 : 422).json(inspectionDetails(result))
})
const requireCustomExamMutation = (request, response, next) => {
    const origin = request.get('origin')
    if (
        request.get('X-Open-Yardstick') !== '1' ||
        (origin && origin !== `${request.protocol}://${request.get('host')}`)
    ) {
        response.status(403).json({ error: 'Use the local application to change custom exams.' })
        return
    }
    next()
}
app.post(
    '/api/examinations/custom/:key/delete',
    requireCustomExamMutation,
    async (request, response) => {
        try {
            if (!(await deleteCustomExamination(request.params.key))) {
                response.status(404).json({ error: 'Custom examination not found.' })
                return
            }
            response.json({ deleted: true })
        } catch {
            response.status(503).json({
                error: 'The custom exam could not be deleted. Check directory permissions and try again.'
            })
        }
    }
)
app.post(
    '/api/examinations/custom',
    requireCustomExamMutation,
    express.raw({ type: 'application/json', limit: MAX_EXAMINATION_BYTES, inflate: false }),
    async (request, response) => {
        if (!Buffer.isBuffer(request.body)) {
            response.status(415).json({
                valid: false,
                errors: [{ path: '/', message: 'Send an application/json request body.' }]
            })
            return
        }
        let sourceText
        try {
            sourceText = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
                request.body
            )
        } catch {
            response.status(400).json({
                valid: false,
                errors: [{ path: '/', message: 'File must contain valid UTF-8 text.' }]
            })
            return
        }
        try {
            const result = await saveCustomExamination(sourceText)
            const successStatus = result.added ? 201 : 200
            response.status(result.valid ? successStatus : 422).json(result)
        } catch {
            response.status(503).json({
                error: 'The custom exam could not be saved. Check available disk space and directory permissions, then try again.'
            })
        }
    }
)
app.get('/api/examinations/:filename', async (request, response) => {
    const result = await loadExamination(request.params.filename)
    if (!result) {
        response.status(404).json({
            valid: false,
            errors: [
                {
                    path: '/',
                    message: 'Examination file not found. Reload the page and try again.'
                }
            ]
        })
        return
    }
    response.status(result.valid ? 200 : 422).json(inspectionDetails(result))
})
app.post(
    '/api/examinations/validate',
    express.raw({ type: 'application/json', limit: MAX_EXAMINATION_BYTES, inflate: false }),
    (request, response) => {
        if (!Buffer.isBuffer(request.body)) {
            response.status(415).json({
                valid: false,
                errors: [{ path: '/', message: 'Send an application/json request body.' }]
            })
            return
        }
        let source
        try {
            source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(request.body)
        } catch {
            response.status(400).json({
                valid: false,
                errors: [{ path: '/', message: 'File must contain valid UTF-8 text.' }]
            })
            return
        }
        const result = inspectExamination(source)
        response.status(result.valid ? 200 : 422).json(result)
    }
)
app.use('/api/runs', runRoutes)
const pages = [
    ['/', 'home.html'],
    ['/examinations', 'examination-library.html'],
    ['/examinations/upload', 'examination-upload.html'],
    ['/examinations/create', 'examination-create.html'],
    ['/examinations/custom/:key', 'examination-detail.html'],
    ['/examinations/:filename', 'examination-detail.html'],
    ['/runs/new', 'run-setup.html'],
    ['/runs/:runId', 'run-progress.html'],
    ['/batches/:batchId', 'run-progress.html'],
    ['/results', 'results.html'],
    ['/results/compare', 'run-comparison.html'],
    ['/results/:resultId', 'result.html']
]
for (const [route, filename] of pages) {
    app.get(route, (_request, response) => {
        response.sendFile(fileURLToPath(new URL(`../public/${filename}`, import.meta.url)))
    })
}
app.get('/index.html', (_request, response) => response.redirect('/'))
app.use(express.static(fileURLToPath(new URL('../public/', import.meta.url))))
app.use((_request, response) => {
    response.status(404).json({ valid: false, errors: [{ path: '/', message: 'Not found.' }] })
})
app.use((error, _request, response, _next) => {
    const status = error.status === 413 ? 413 : 500
    const message =
        status === 413
            ? 'File exceeds the 5 MiB upload limit.'
            : 'The local server could not process this request.'
    response.status(status).json({ valid: false, errors: [{ path: '/', message }] })
})
