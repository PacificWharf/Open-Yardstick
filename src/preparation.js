import { randomInt, randomUUID, createHash } from 'node:crypto'
import { inspectExamination } from './examinations.js'
import { presentChoices, buildStandardPrompts } from './formats/standard-1.js'

const preparedExaminations = new WeakSet()
// Imported results need their own validator; execution accepts only locally validated preparations.
export const isPreparedExamination = (value) => preparedExaminations.has(value)

const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const requireKeys = (value, keys) => {
    if (!object(value) || Object.keys(value).some((key) => !keys.includes(key)))
        throw new TypeError('Invalid preparation settings or unknown property.')
}
const shuffle = (values) => {
    const result = [...values]
    for (let index = result.length - 1; index > 0; index -= 1) {
        const other = randomInt(index + 1)
        ;[result[index], result[other]] = [result[other], result[index]]
    }
    return result
}
const freeze = (value) => {
    if (value !== null && typeof value === 'object') {
        Object.values(value).forEach(freeze)
        Object.freeze(value)
    }
    return value
}

// Accept decoded source text, as the existing loader does. No endpoint or run state is created.
export const prepareExamination = (sourceText, settings = {}) => {
    if (typeof sourceText !== 'string') throw new TypeError('Examination source must be text.')
    const inspected = inspectExamination(sourceText)
    if (!inspected.valid) {
        const error = new TypeError('Invalid examination definition.')
        error.errors = inspected.errors
        throw error
    }
    requireKeys(settings, [
        'selection',
        'questionOrder',
        'choiceOrder',
        'conversation',
        'allowSkip'
    ])
    const {
        selection = { mode: 'all' },
        questionOrder = 'default',
        choiceOrder = 'authored',
        conversation = 'independent',
        allowSkip = false
    } = settings
    if (
        !['default', 'shuffled'].includes(questionOrder) ||
        !['authored', 'shuffled'].includes(choiceOrder) ||
        !['independent', 'shared'].includes(conversation) ||
        typeof allowSkip !== 'boolean'
    )
        throw new TypeError('Invalid presentation or conversation settings.')
    requireKeys(selection, ['mode', 'requestedIds', 'sampleSize'])
    const { mode, requestedIds = [], sampleSize = null } = selection
    const { examination } = inspected
    const allIds = Object.keys(examination.questions)
    if (
        !['all', 'ids', 'sample'].includes(mode) ||
        !Array.isArray(requestedIds) ||
        (mode !== 'ids' && requestedIds.length !== 0) ||
        (mode !== 'sample' && sampleSize !== null)
    )
        throw new TypeError('Invalid selection settings.')
    let selectedIds = allIds
    if (mode === 'ids') {
        if (
            requestedIds.length === 0 ||
            new Set(requestedIds).size !== requestedIds.length ||
            Array.from(requestedIds).some(
                (id) =>
                    typeof id !== 'string' || id === '' || !Object.hasOwn(examination.questions, id)
            )
        )
            throw new TypeError('Select unique, nonempty, existing question IDs.')
        selectedIds = requestedIds
    }
    if (mode === 'sample') {
        if (!Number.isSafeInteger(sampleSize) || sampleSize < 1 || sampleSize > allIds.length)
            throw new TypeError('Sample size must be an integer within the examination size.')
        selectedIds = shuffle(allIds).slice(0, sampleSize)
    }
    const membership = new Set(selectedIds)
    let questionSequence = allIds.filter((id) => membership.has(id))
    if (questionOrder === 'shuffled') questionSequence = shuffle(questionSequence)
    const questions = questionSequence.map((questionId) => {
        const question = examination.questions[questionId]
        let choices = []
        if (question.answer.type === 'choice') {
            const indices = question.choices.map((_, index) => index)
            choices = presentChoices(
                question,
                choiceOrder === 'shuffled' ? shuffle(indices) : indices
            )
        }
        return { questionId, choices, scoring: { ...(question.scoring ?? examination.scoring) } }
    })
    // Check the actual sequence too: Number addition can round differently after reordering.
    const allCorrectPoints = questions.reduce(
        (total, question) => total + question.scoring.correct,
        0
    )
    const absoluteScoreBound = questions.reduce(
        (total, { scoring }) =>
            total +
            Math.max(
                Math.abs(scoring.correct),
                Math.abs(scoring.incorrect),
                Math.abs(scoring.skip)
            ),
        0
    )
    if (!Number.isFinite(allCorrectPoints) || !Number.isFinite(absoluteScoreBound))
        throw new TypeError('Possible prepared totals exceed finite numeric range.')
    const snapshotId = randomUUID()
    const snapshot = {
        snapshotId,
        id: examination.id,
        version: examination.version,
        formatVersion: examination.formatVersion,
        sourceText,
        definition: examination,
        fingerprint: {
            algorithm: 'sha256',
            encoding: 'utf8',
            value: createHash('sha256').update(sourceText, 'utf8').digest('hex')
        },
        source: { reference: null, revision: null }
    }
    const plan = {
        planId: randomUUID(),
        snapshotId,
        selection: { mode, requestedIds: [...requestedIds], sampleSize },
        scope: questionSequence.length === allIds.length ? 'full' : 'subset',
        questionOrder,
        choiceOrder,
        conversation,
        allowSkip,
        randomization: {
            method:
                mode === 'sample' || questionOrder === 'shuffled' || choiceOrder === 'shuffled'
                    ? 'native-unseeded-fisher-yates-1'
                    : 'none',
            seed: null
        },
        questionSequence,
        questions
    }
    const prepared = freeze({
        snapshot,
        plan,
        prompts: buildStandardPrompts(examination, plan),
        allCorrectPoints,
        plannedRequestCount: conversation === 'shared' ? questions.length + 1 : questions.length * 2
    })
    preparedExaminations.add(prepared)
    return prepared
}
