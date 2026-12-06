// Inputs are validated history entries, not imported or arbitrary result JSON.
const canonical = (value) => {
    if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
    if (value !== null && typeof value === 'object')
        return `{${Object.keys(value)
            .sort()
            .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
            .join(',')}}`
    return JSON.stringify(value)
}
const examinationIdentity = ({ snapshot }) => ({
    id: snapshot.id,
    version: snapshot.version,
    formatVersion: snapshot.formatVersion,
    definition: snapshot.definition,
    ...(snapshot.resources ? { resourceManifest: snapshot.resources.manifest } : {})
})
const gradingIdentity = ({ configuration }) => ({
    graderVersion: configuration.graderVersion,
    gradingLimits: configuration.gradingLimits,
    floatDefaults: configuration.floatDefaults
})
const conditions = ({ configuration, plan }) => ({
    Model: configuration.model,
    Endpoint: configuration.url,
    'Generation parameters': configuration.generationParameters,
    'Request timeout': configuration.requestTimeoutMs,
    'Question error policy': configuration.questionErrorPolicy ?? 'stop',
    'Prompt version': configuration.promptVersion,
    'Conversation mode': plan.conversation,
    'SKIP policy': plan.allowSkip,
    'Question selection': plan.questionSequence.toSorted(),
    'Question sequence': plan.questionSequence,
    'Question modalities': plan.modalities ?? ['text', 'image']
})

export const buildRunComparison = (entries) => {
    if (entries.length < 2) throw new TypeError('Select at least two runs to compare.')
    if (new Set(entries.map(({ run }) => run.runId)).size !== entries.length)
        throw new TypeError('Select each run only once.')
    const first = entries[0]
    for (const [index, entry] of entries.entries()) {
        if (
            !['completed', 'failed', 'cancelled', 'interrupted'].includes(entry.history.status) ||
            entry.history.saving ||
            entry.history.settling
        )
            throw new TypeError(
                `Run ${index + 1} has not settled. Wait for it to finish before comparing.`
            )
        if (canonical(examinationIdentity(entry)) !== canonical(examinationIdentity(first)))
            throw new TypeError(
                `Run ${index + 1} uses a different examination definition or version. Select runs of the same examination content.`
            )
        if (canonical(gradingIdentity(entry)) !== canonical(gradingIdentity(first)))
            throw new TypeError(`Run ${index + 1} uses different grading rules or limits.`)
    }
    const recordedConditions = entries.map(conditions)
    const differences = Object.keys(recordedConditions[0]).filter(
        (key) => new Set(recordedConditions.map((item) => canonical(item[key]))).size > 1
    )
    const records = entries.map(
        ({ run }) => new Map(run.questions.map((record) => [record.questionId, record]))
    )
    const prepared = entries.map(
        ({ plan }) =>
            new Map(
                plan.questions.map((question, index) => [
                    question.questionId,
                    { ...question, position: index + 1 }
                ])
            )
    )
    const ids = [
        ...new Set(entries.flatMap(({ run }) => run.questions.map(({ questionId }) => questionId)))
    ].sort()
    const rows = new Map(
        ids.map((questionId) => {
            const cells = records.map((map, index) => {
                const record = map.get(questionId)
                if (!record) return { state: 'omitted' }
                const question = prepared[index].get(questionId)
                return {
                    state: record.outcome ?? 'ungraded',
                    position: question.position,
                    choices: question.choices,
                    rawAnswer: record.rawAnswer,
                    gradingInput: record.gradingInput,
                    grading: record.grading,
                    points: record.points
                }
            })
            const graded = cells.filter(({ state }) =>
                ['correct', 'incorrect', 'skipped'].includes(state)
            )
            const incorrect = graded.filter(({ state }) => state === 'incorrect').length
            return [
                questionId,
                {
                    questionId,
                    cells,
                    incorrect,
                    graded: graded.length,
                    mixed: new Set(graded.map(({ state }) => state)).size > 1,
                    alwaysIncorrect: graded.length >= 2 && incorrect === graded.length
                }
            ]
        })
    )
    const assigned = new Set()
    if (
        [...rows.values()].some(
            ({ cells }) =>
                new Set(
                    cells
                        .filter(({ state }) => state !== 'omitted')
                        .map(({ choices }) => canonical(choices))
                ).size > 1
        )
    )
        differences.push('Presented choices')
    const groups = (first.snapshot.definition.metadata.categories ?? []).map(
        ({ name, questionIds }) => {
            const members = new Set(questionIds)
            const questions = ids.filter((id) => members.has(id)).map((id) => rows.get(id))
            for (const { questionId } of questions) assigned.add(questionId)
            return { name, questions }
        }
    )
    groups.push({
        name: 'Uncategorized',
        questions: ids.filter((id) => !assigned.has(id)).map((id) => rows.get(id))
    })
    return {
        examination: {
            ...examinationIdentity(first),
            ...(first.snapshot.resources ? { resources: first.snapshot.resources } : {})
        },
        differences,
        runs: entries.map(
            ({ run, history, configuration, plan, annotations, publicationSuitable }) => ({
                runId: run.runId,
                startedAt: run.startedAt,
                summary: run.summary,
                status: history.status,
                history,
                configuration,
                annotations,
                publicationSuitable,
                conditions: {
                    conversation: plan.conversation,
                    allowSkip: plan.allowSkip,
                    selection: plan.selection,
                    questionOrder: plan.questionOrder,
                    choiceOrder: plan.choiceOrder,
                    questionSequence: plan.questionSequence
                }
            })
        ),
        groups: groups
            .filter(({ questions }) => questions.length > 0)
            .map((group) => ({
                ...group,
                summaries: entries.map((_entry, index) => {
                    const outcomes = group.questions.map(({ cells }) => cells[index].state)
                    return {
                        correct: outcomes.filter((state) => state === 'correct').length,
                        graded: outcomes.filter((state) =>
                            ['correct', 'incorrect', 'skipped'].includes(state)
                        ).length
                    }
                })
            }))
    }
}
