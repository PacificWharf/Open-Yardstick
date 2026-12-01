const rate = (numerator, denominator) => (denominator === 0 ? null : numerator / denominator)
const measured = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0

// Summaries are derived from committed grades and available attempts, never from planned answers.
export const summarizeRun = (run, allCorrectPoints, inFlightPhase = null) => {
    const annotations = []
    const total = (values, path, integer) => {
        if (values.length === 0) return null
        const sum = values.reduce((accumulated, value) => accumulated + value, 0)
        if (!Number.isFinite(sum) || (integer && !Number.isSafeInteger(sum))) {
            annotations.push({
                target: path,
                code: 'measurement-overflow',
                message:
                    'Aggregate is outside the exact supported numeric range; individual measurements are retained.'
            })
            return null
        }
        return sum
    }
    const measurements = (attempts, pending, path) => {
        const attemptedRequests = attempts.length + pending
        const usage = Object.fromEntries(
            ['inputTokens', 'outputTokens', 'cachedInputTokens', 'reasoningOutputTokens'].map(
                (key) => {
                    const values = attempts
                        .map((attempt) => attempt.usage[key])
                        .filter((value) => Number.isSafeInteger(value) && value >= 0)
                    const knownTotal = total(values, `${path}/usage/${key}/knownTotal`, true)
                    return [
                        key,
                        {
                            knownTotal,
                            reportedAttempts: values.length,
                            attemptedRequests,
                            complete: knownTotal !== null && values.length === attemptedRequests
                        }
                    ]
                }
            )
        )
        const durations = attempts
            .map((attempt) => attempt.durationMs)
            .filter(measured)
            .sort((left, right) => left - right)
        let median = null
        if (durations.length) {
            const middle = Math.floor(durations.length / 2)
            median = durations[middle]
            if (durations.length % 2 === 0)
                median = durations[middle - 1] + (median - durations[middle - 1]) / 2
        }
        return {
            usage,
            timing: {
                requestDurationSumMs: total(
                    durations,
                    `${path}/timing/requestDurationSumMs`,
                    false
                ),
                medianRequestDurationMs: median,
                measuredAttempts: durations.length,
                attemptedRequests
            },
            // The implemented adapter has no price basis or cost calculator.
            cost: {
                knownAmount: null,
                currency: null,
                measuredAttempts: 0,
                attemptedRequests,
                complete: false
            }
        }
    }
    const counts = {
        planned: run.questions.length,
        correct: 0,
        incorrect: 0,
        skipped: 0,
        unanswered: 0,
        tentativeGuesses: 0,
        correctTentativeGuesses: 0
    }
    let accumulated = 0
    for (const question of run.questions) {
        if (question.outcome === null) counts.unanswered += 1
        else {
            counts[question.outcome] += 1
            accumulated += question.points
            if (question.grading.tentative !== null) {
                counts.tentativeGuesses += 1
                if (question.grading.tentative.correct) counts.correctTentativeGuesses += 1
            }
        }
    }
    const introductions = run.introductions.flatMap(({ attempts }) => attempts)
    const questions = run.questions.flatMap(({ attempts }) => attempts)
    const introMetrics = measurements(
        introductions,
        Number(inFlightPhase === 'introduction'),
        '/run/summary/requestPhases/introduction'
    )
    const questionMetrics = measurements(
        questions,
        Number(inFlightPhase === 'question'),
        '/run/summary/requestPhases/question'
    )
    const overall = measurements(
        [...introductions, ...questions],
        Number(inFlightPhase !== null),
        '/run/summary'
    )
    const completed = run.status === 'completed'
    return {
        summary: {
            counts,
            points: {
                accumulated,
                allCorrect: allCorrectPoints,
                finalScore: completed ? accumulated : null,
                partial: !completed
            },
            rates: {
                overallAccuracy: rate(counts.correct, counts.planned),
                committedAccuracy: rate(counts.correct, counts.correct + counts.incorrect),
                participation: rate(counts.correct + counts.incorrect, counts.planned),
                skipRate: rate(counts.skipped, counts.planned),
                tentativeAccuracy: rate(counts.correctTentativeGuesses, counts.tentativeGuesses)
            },
            ...overall,
            timing: { ...overall.timing, elapsedMs: run.durationMs },
            requestPhases: { introduction: introMetrics, question: questionMetrics }
        },
        annotations
    }
}
