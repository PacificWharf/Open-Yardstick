import test, { describe } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { matchPattern } from '../../src/formats/standard-1/pattern.js'

describe('standard-1 pattern worker lifecycle', () => {
    test('uses the default timeout when no override is supplied', async () => {
        assert.deepEqual(await matchPattern('word', 'word'), { correct: true, reason: 'match' })
    })
    test('reports failure to construct a worker', async () => {
        const result = await matchPattern('word', 'word', 1000, () => {
            throw new Error('Simulated worker construction failure')
        })
        assert.deepEqual(result, { failure: 'pattern-worker-error' })
    })
    test('reports worker exit before readiness and terminates it', async () => {
        const worker = new EventEmitter()
        let terminated = false
        worker.terminate = async () => {
            terminated = true
        }
        const pending = matchPattern('word', 'word', 1000, () => worker)
        worker.emit('exit', 1)
        assert.deepEqual(await pending, { failure: 'pattern-worker-exit' })
        assert.equal(terminated, true)
    })
    test('does not count worker startup time against the matching deadline', async () => {
        const worker = new EventEmitter()
        worker.terminate = async () => {
            worker.emit('exit', 0)
        }
        worker.postMessage = (message) => {
            assert.deepEqual(message, { pattern: 'word', input: 'word' })
            worker.emit('message', true)
        }
        const pending = matchPattern('word', 'word', 10, () => worker)
        await new Promise((resolve) => setTimeout(resolve, 30))
        worker.emit('message', 'ready')
        assert.deepEqual(await pending, { correct: true, reason: 'match' })
    })
})
