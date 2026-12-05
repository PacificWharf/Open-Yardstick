import { randomInt, randomUUID } from 'node:crypto'
import {
    loadResources,
    examinationFingerprint,
    validateResourceSnapshot,
    eligibleQuestionIds
} from './resources.js'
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
export const prepareExamination = (sourceText, settings = {}, resourceContext = {}) => {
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
        'allowSkip',
        'modalities'
    ])
    const {
        selection = { mode: 'all' },
        questionOrder = 'default',
        choiceOrder = 'authored',
        conversation = 'independent',
        allowSkip = false,
        modalities = ['text', 'image']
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
        !Array.isArray(modalities) ||
        modalities.length === 0 ||
        new Set(modalities).size !== modalities.length ||
        Array.from(modalities).some((type) => !['text', 'image'].includes(type))
    )
        throw new TypeError('Select at least one supported question modality: text or image.')
    const eligibleIds = eligibleQuestionIds(examination, modalities)
    const resources = resourceContext.resources
        ? validateResourceSnapshot(examination, resourceContext.resources)
        : loadResources(examination, resourceContext.examinationPath)
    if (
        !['all', 'ids', 'sample'].includes(mode) ||
        !Array.isArray(requestedIds) ||
        (mode !== 'ids' && requestedIds.length !== 0) ||
        (mode !== 'sample' && sampleSize !== null)
    )
        throw new TypeError('Invalid selection settings.')
    let selectedIds = eligibleIds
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
        selectedIds = requestedIds.filter((id) => eligibleIds.includes(id))
    }
    if (mode === 'sample') {
        if (!Number.isSafeInteger(sampleSize) || sampleSize < 1 || sampleSize > eligibleIds.length)
            throw new TypeError('Sample size must be an integer within the examination size.')
        selectedIds = shuffle(eligibleIds).slice(0, sampleSize)
    }
    if (selectedIds.length === 0)
        throw new TypeError('The selected question IDs and modalities leave no questions.')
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
        fingerprint: examinationFingerprint(sourceText, resources),
        ...(resources ? { resources } : {}),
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
        ...(resources || Object.hasOwn(settings, 'modalities')
            ? { modalities: [...modalities] }
            : {}),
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
        prompts: buildStandardPrompts(examination, plan, resources),
        allCorrectPoints,
        plannedRequestCount: questions.length
    })
    preparedExaminations.add(prepared)
    return prepared
}
