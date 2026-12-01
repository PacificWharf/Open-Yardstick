import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { summarizeRun } from '../src/run-summary.js'

const attempt = (inputTokens, outputTokens, durationMs) => ({
    durationMs,
    usage: { inputTokens, outputTokens, cachedInputTokens: null, reasoningOutputTokens: null }
})
const question = (outcome, points, attempts = [], tentative = null) => ({
    outcome,
    points,
    attempts,
    grading: outcome === null ? null : { tentative }
})
const run = (questions, introductions = [], status = 'completed') => ({
    status,
    durationMs: 20,
    questions,
    introductions: introductions.map((item) => ({ attempts: [item] }))
})

describe('Run summaries', () => {
    test('separates weighted points, correctness, participation and tentative accuracy', () => {
        const result = summarizeRun(
            run([
                question('correct', 2),
                question('incorrect', -0.5),
                question('skipped', -0.25, [], { correct: true }),
                question('skipped', 0, [], { correct: false })
            ]),
            5
        ).summary
        assert.deepEqual(result.counts, {
            planned: 4,
            correct: 1,
            incorrect: 1,
            skipped: 2,
            unanswered: 0,
            tentativeGuesses: 2,
            correctTentativeGuesses: 1
        })
        assert.deepEqual(result.points, {
            accumulated: 1.25,
            allCorrect: 5,
            finalScore: 1.25,
            partial: false
        })
        assert.deepEqual(result.rates, {
            overallAccuracy: 0.25,
            committedAccuracy: 0.5,
            participation: 0.5,
            skipRate: 0.5,
            tentativeAccuracy: 0.5
        })
    })
    test('all-skip and failed runs have the appropriate null denominators and final scores', () => {
        const skipped = summarizeRun(run([question('skipped', 0)]), 1).summary
        assert.equal(skipped.rates.committedAccuracy, null)
        assert.equal(skipped.rates.tentativeAccuracy, null)
        assert.equal(skipped.rates.skipRate, 1)
        const failed = summarizeRun(
            run([question('correct', 1), question(null, null)], [], 'failed'),
            2
        ).summary
        assert.equal(failed.counts.unanswered, 1)
        assert.equal(failed.points.accumulated, 1)
        assert.equal(failed.points.finalScore, null)
        assert.equal(failed.points.partial, true)
        assert.equal(failed.rates.overallAccuracy, 0.5)
        assert.equal(failed.rates.committedAccuracy, 1)
    })
    test('includes failed-attempt usage and reports missing coverage rather than zero', () => {
        const state = run(
            [
                question('correct', 1, [attempt(4, 0, 6)]),
                question(null, null, [attempt(null, 3, 10)])
            ],
            [attempt(0, 1, 2)],
            'failed'
        )
        const { summary } = summarizeRun(state, 2)
        assert.deepEqual(summary.usage.inputTokens, {
            knownTotal: 4,
            reportedAttempts: 2,
            attemptedRequests: 3,
            complete: false
        })
        assert.deepEqual(summary.usage.outputTokens, {
            knownTotal: 4,
            reportedAttempts: 3,
            attemptedRequests: 3,
            complete: true
        })
        assert.equal(summary.usage.cachedInputTokens.knownTotal, null)
        assert.equal(summary.timing.requestDurationSumMs, 18)
        assert.equal(summary.timing.medianRequestDurationMs, 6)
        assert.equal(summary.timing.elapsedMs, 20)
        assert.equal(summary.requestPhases.question.timing.medianRequestDurationMs, 8)
        assert.equal(summary.requestPhases.introduction.usage.inputTokens.knownTotal, 0)
        assert.equal(summary.requestPhases.introduction.usage.inputTokens.complete, true)
        assert.ok(!Object.hasOwn(summary.requestPhases.introduction.timing, 'elapsedMs'))
        assert.deepEqual(summary.cost, {
            knownAmount: null,
            currency: null,
            measuredAttempts: 0,
            attemptedRequests: 3,
            complete: false
        })
    })
    test('no attempts means unknown measurements; an active request contributes to the denominator only', () => {
        const state = run([question(null, null)], [], 'running')
        const { summary } = summarizeRun(state, 1, 'question')
        assert.equal(summary.usage.inputTokens.knownTotal, null)
        assert.equal(summary.usage.inputTokens.complete, false)
        assert.equal(summary.usage.inputTokens.attemptedRequests, 1)
        assert.equal(summary.timing.requestDurationSumMs, null)
        assert.equal(summary.timing.medianRequestDurationMs, null)
        assert.equal(summary.timing.measuredAttempts, 0)
        assert.equal(summary.requestPhases.question.timing.attemptedRequests, 1)
        assert.equal(summary.requestPhases.introduction.timing.attemptedRequests, 0)
    })
    test('annotates token precision overflow and duration overflow without invalid JSON', () => {
        const state = run([
            question('correct', 1, [attempt(Number.MAX_SAFE_INTEGER, null, Number.MAX_VALUE)]),
            question('correct', 1, [attempt(1, null, Number.MAX_VALUE)])
        ])
        const result = summarizeRun(state, 2)
        assert.equal(result.summary.usage.inputTokens.knownTotal, null)
        assert.equal(result.summary.usage.inputTokens.reportedAttempts, 2)
        assert.equal(result.summary.usage.inputTokens.complete, false)
        assert.equal(result.summary.timing.requestDurationSumMs, null)
        assert.equal(result.summary.timing.medianRequestDurationMs, Number.MAX_VALUE)
        assert.equal(result.annotations.length, 4)
        assert.ok(result.annotations.every(({ code }) => code === 'measurement-overflow'))
        assert.ok(
            result.annotations.some(
                ({ target }) => target === '/run/summary/usage/inputTokens/knownTotal'
            )
        )
        assert.equal(JSON.stringify(result).includes('Infinity'), false)
        assert.equal(result.summary.points.finalScore, 2)
    })
    test('does not count unavailable durations as zero-duration requests', () => {
        const result = summarizeRun(
            run(
                [question(null, null, [attempt(null, null, null)])],
                [attempt(null, null, 0)],
                'failed'
            ),
            1
        )
        assert.equal(result.summary.timing.measuredAttempts, 1)
        assert.equal(result.summary.timing.requestDurationSumMs, 0)
        assert.equal(result.summary.timing.attemptedRequests, 2)
        assert.equal(result.summary.timing.medianRequestDurationMs, 0)
    })
})
