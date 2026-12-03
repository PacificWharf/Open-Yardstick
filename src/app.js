import express from 'express'
import { fileURLToPath } from 'node:url'
import { inspectExamination } from './examinations.js'
import { listExaminations, loadExamination } from './library.js'
import { runRoutes } from './run-routes.js'

export const MAX_EXAMINATION_BYTES = 5 * 1024 * 1024
export const app = express()
app.disable('x-powered-by')
app.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store')
    response.set('X-Content-Type-Options', 'nosniff')
    response.set(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
    )
    next()
})
app.get('/api/examinations', async (_request, response) => {
    response.json({ examinations: await listExaminations() })
})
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
    response.status(result.valid ? 200 : 422).json(result)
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
    ['/examinations/:examinationId', 'examination-detail.html'],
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
