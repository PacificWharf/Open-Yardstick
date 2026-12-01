import {
    matchNumeric,
    floatAllowance,
    NUMERIC_TOKEN_MAX_LENGTH,
    NUMERIC_EXPONENT_MAX_MAGNITUDE,
    DEFAULT_FLOAT_ABSOLUTE_TOLERANCE,
    DEFAULT_FLOAT_RELATIVE_TOLERANCE
} from './numeric.js'
import { matchPattern, PATTERN_MATCH_TIMEOUT_MS, MAX_TIMER_DELAY_MS } from './pattern.js'

export const GRADER_VERSION = 'standard-1-grader-2'

const choiceLabel = (index) => {
    let number = index + 1
    let label = ''
    while (number > 0) {
        number -= 1
        label = String.fromCharCode(65 + (number % 26)) + label
        number = Math.floor(number / 26)
    }
    return label
}

// The runner supplies a concrete permutation after deciding choice order; no randomness here.
export const presentChoices = (question, order = question.choices.map((_, index) => index)) => {
    if (
        !Array.isArray(order) ||
        order.length !== question.choices.length ||
        new Set(order).size !== order.length ||
        Array.from(order).some(
            (index) => !Number.isInteger(index) || index < 0 || index >= question.choices.length
        )
    ) {
        throw new TypeError('Choice order must be a complete permutation of original indices.')
    }
    return order.map((originalIndex, index) => ({
        label: choiceLabel(index),
        originalIndex,
        text: question.choices[originalIndex]
    }))
}

const matchAnswer = async (question, input, choices, timeoutMs) => {
    if (input === '') return { correct: false, reason: 'empty-answer', rule: 'empty-answer' }
    const { answer } = question
    if (answer.type === 'choice') {
        if (!/^[a-z]+$/i.test(input)) return { correct: false, reason: 'invalid-syntax' }
        const chosen = choices.find((choice) => choice.label === input.toUpperCase())
        const correct = chosen !== undefined && chosen.text === answer.value
        return { correct, reason: correct ? 'match' : 'mismatch' }
    }
    if (answer.type === 'pattern') return matchPattern(answer.value, input, timeoutMs)
    return matchNumeric(answer, input)
}

// Call only for a validated standard-1 question and complete test scoring policy.
export const gradeStandard = async ({
    question,
    scoring,
    rawAnswer,
    allowSkip = false,
    choiceOrder,
    patternTimeoutMs = PATTERN_MATCH_TIMEOUT_MS
}) => {
    if (typeof allowSkip !== 'boolean') throw new TypeError('allowSkip must be a boolean.')
    if (
        !Number.isSafeInteger(patternTimeoutMs) ||
        patternTimeoutMs <= 0 ||
        patternTimeoutMs > MAX_TIMER_DELAY_MS
    )
        throw new TypeError(
            'Pattern timeout must be a positive integer within the native timer range.'
        )
    const choices = question.answer.type === 'choice' ? presentChoices(question, choiceOrder) : []
    const conditions = {
        graderVersion: GRADER_VERSION,
        patternMatchTimeoutMs: patternTimeoutMs,
        numericTokenMaxLength: NUMERIC_TOKEN_MAX_LENGTH,
        numericExponentMaxMagnitude: NUMERIC_EXPONENT_MAX_MAGNITUDE,
        floatDefaults: {
            absoluteTolerance: DEFAULT_FLOAT_ABSOLUTE_TOLERANCE,
            relativeTolerance: DEFAULT_FLOAT_RELATIVE_TOLERANCE
        },
        effectiveFloatTolerance:
            question.answer.type === 'float' ? floatAllowance(question.answer) : null
    }
    const result = {
        rawAnswer: typeof rawAnswer === 'string' ? rawAnswer : null,
        gradingInput: typeof rawAnswer === 'string' ? rawAnswer.trim() : null,
        grading: null,
        outcome: null,
        points: null,
        failure: null,
        conditions,
        choices
    }
    if (typeof rawAnswer !== 'string') {
        result.failure = {
            code: rawAnswer == null ? 'missing-content' : 'invalid-content',
            message: 'Grading requires an extracted string answer.'
        }
        return result
    }
    const input = result.gradingInput
    const reservedSkip = /^skip(?=$|\s|\()/i.test(input)
    let match
    let tentative = null
    let skipped = false
    if (reservedSkip) {
        const annotation = /^skip \(([\s\S]*)\)$/i.exec(input)
        if (!allowSkip) match = { correct: false, rule: 'skip', reason: 'disabled-skip' }
        else if (/^skip$/i.test(input)) {
            skipped = true
            match = { rule: 'skip', reason: 'valid-skip' }
        } else if (annotation && annotation[1].trim() !== '') {
            const raw = annotation[1]
            const tentativeInput = raw.trim()
            match = await matchAnswer(question, tentativeInput, choices, patternTimeoutMs)
            tentative = { raw, input: tentativeInput, correct: match.correct }
            skipped = true
        } else match = { correct: false, rule: 'skip', reason: 'malformed-skip' }
    } else match = await matchAnswer(question, input, choices, patternTimeoutMs)
    if (match.failure) {
        result.failure = {
            code: match.failure,
            message:
                'Answer grading could not complete within the application processing conditions.'
        }
        return result
    }
    let outcome = match.correct ? 'correct' : 'incorrect'
    if (skipped) outcome = 'skipped'
    result.outcome = outcome
    result.points = (question.scoring ?? scoring)[skipped ? 'skip' : outcome]
    result.grading = {
        rule: skipped ? 'skip' : (match.rule ?? question.answer.type),
        reason: skipped ? 'valid-skip' : match.reason,
        tentative
    }
    return result
}
