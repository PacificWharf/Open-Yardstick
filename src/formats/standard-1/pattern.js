import { Worker } from 'node:worker_threads'

export const PATTERN_MATCH_TIMEOUT_MS = 1000
export const MAX_TIMER_DELAY_MS = 2147483647
const startWorker = () => new Worker(new URL('./pattern-worker.js', import.meta.url))

// The worker factory is a narrow test seam for worker startup/error/exit lifecycle verification.
export const matchPattern = (
    pattern,
    input,
    timeoutMs = PATTERN_MATCH_TIMEOUT_MS,
    workerFactory = startWorker
) =>
    new Promise((resolve) => {
        let worker
        try {
            worker = workerFactory()
        } catch {
            resolve({ failure: 'pattern-worker-error' })
            return
        }
        let finished = false
        let timer
        const finish = async (result) => {
            if (finished) return
            finished = true
            clearTimeout(timer)
            await worker.terminate()
            resolve(result)
        }
        worker.on('error', () => finish({ failure: 'pattern-worker-error' }))
        worker.on('exit', () => finish({ failure: 'pattern-worker-exit' }))
        worker.once('message', () => {
            timer = setTimeout(() => finish({ failure: 'pattern-timeout' }), timeoutMs)
            worker.once('message', (correct) =>
                finish({ correct, reason: correct ? 'match' : 'mismatch' })
            )
            worker.postMessage({ pattern, input })
        })
    })
