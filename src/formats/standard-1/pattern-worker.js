import { isMainThread, parentPort } from 'node:worker_threads'

// Importing the module for coverage discovery must not start a worker protocol on the main thread.
if (!isMainThread) {
    parentPort.once('message', ({ pattern, input }) => {
        const matched = new RegExp(`^(?:${pattern})(?![\\s\\S])`).test(input)
        parentPort.postMessage(matched)
    })
    parentPort.postMessage('ready')
}
