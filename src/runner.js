import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { isPreparedExamination } from './preparation.js'
import {
    prepareChatRequest,
    requestChatCompletion,
    ADAPTER_ID,
    ADAPTER_VERSION,
    DEFAULT_REQUEST_TIMEOUT_MS
} from './endpoints/chat-completions.js'
import { containsCredential } from './endpoints/evidence.js'
import { buildQuestionMessages, gradeStandard, GRADER_VERSION } from './formats/standard-1.js'
import { PATTERN_MATCH_TIMEOUT_MS, MAX_TIMER_DELAY_MS } from './formats/standard-1/pattern.js'
import {
    NUMERIC_TOKEN_MAX_LENGTH,
    NUMERIC_EXPONENT_MAX_MAGNITUDE,
    DEFAULT_FLOAT_ABSOLUTE_TOLERANCE,
    DEFAULT_FLOAT_RELATIVE_TOLERANCE
} from './formats/standard-1/numeric.js'
import { summarizeRun } from './run-summary.js'

// Dependencies are a trusted test seam, not user configuration or executable imported content.
export const createExaminationRun = (
    options,
    { request = requestChatCompletion, grade = gradeStandard, checkpoint = null } = {}
) => {
    const allowed = [
        'prepared',
        'url',
        'model',
        'generationParameters',
        'requestTimeoutMs',
        'apiKey',
        'patternTimeoutMs',
        'questionErrorPolicy'
    ]
    if (
        options === null ||
        typeof options !== 'object' ||
        Array.isArray(options) ||
        Object.keys(options).some((key) => !allowed.includes(key))
    )
        throw new TypeError('Invalid single-run settings or unknown property.')
    const {
        prepared,
        url,
        model,
        generationParameters = {},
        requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
        apiKey = null,
        patternTimeoutMs = PATTERN_MATCH_TIMEOUT_MS,
        questionErrorPolicy = 'continue'
    } = options
    if (!['continue', 'stop'].includes(questionErrorPolicy))
        throw new TypeError('Question error policy must be continue or stop.')
    if (!isPreparedExamination(prepared))
        throw new TypeError(
            'Use the unchanged result of prepareExamination; imported records cannot execute.'
        )
    if (
        !Number.isSafeInteger(patternTimeoutMs) ||
        patternTimeoutMs <= 0 ||
        patternTimeoutMs > MAX_TIMER_DELAY_MS
    )
        throw new TypeError(
            'Pattern timeout must be a positive integer within the native timer range.'
        )
    const preflight = prepareChatRequest({
        resources: prepared.snapshot.resources,
        url,
        model,
        generationParameters,
        requestTimeoutMs,
        apiKey,
        messages: [
            { role: 'system', content: prepared.prompts.system },
            ...prepared.prompts.questions.map(({ content }) => ({ role: 'user', content }))
        ]
    })
    if (containsCredential(JSON.stringify(prepared), apiKey))
        throw new TypeError('Examination evidence contains credential material.')
    const {
        model: requestedModel,
        messages: _messages,
        stream: _stream,
        ...parameters
    } = preflight.requestBody
    const configuration = {
        configurationId: randomUUID(),
        adapter: { id: ADAPTER_ID, version: ADAPTER_VERSION },
        url: preflight.endpoint,
        model: requestedModel,
        generationParameters: parameters,
        requestTimeoutMs,
        graderVersion: GRADER_VERSION,
        questionErrorPolicy,
        promptVersion: prepared.prompts.promptVersion,
        gradingLimits: {
            patternTimeoutMs,
            numericTokenCharacters: NUMERIC_TOKEN_MAX_LENGTH,
            numericExponentMagnitude: NUMERIC_EXPONENT_MAX_MAGNITUDE
        },
        floatDefaults: {
            absoluteTolerance: DEFAULT_FLOAT_ABSOLUTE_TOLERANCE,
            relativeTolerance: DEFAULT_FLOAT_RELATIVE_TOLERANCE
        }
    }
    const run = {
        runId: randomUUID(),
        configurationId: configuration.configurationId,
        planId: prepared.plan.planId,
        repeat: 1,
        status: 'pending',
        startedAt: null,
        endedAt: null,
        durationMs: null,
        termination: null,
        questions: prepared.plan.questions.map(({ questionId }) => ({
            questionId,
            attempts: [],
            rawAnswer: null,
            gradingInput: null,
            grading: null,
            outcome: null,
            points: null
        }))
    }
    const controller = new AbortController()
    const redactions = []
    const gradingConditions = []
    let publicationSuitable = true
    let active = null
    let inFlightPhase = null
    let startTime = null
    let completion = null
    let credential = apiKey
    const terminal = () => !['pending', 'running'].includes(run.status)
    const terminate = (status, code, questionId) => {
        if (terminal()) return false
        run.status = status
        run.endedAt = new Date().toISOString()
        run.durationMs = startTime === null ? null : performance.now() - startTime
        if (status !== 'completed')
            run.termination = {
                kind: status === 'cancelled' ? 'cancelled' : 'error',
                code,
                message: `Examination stopped: ${code}.`,
                questionId,
                at: run.endedAt
            }
        return true
    }
    const getSnapshot = () => {
        const current = structuredClone(run)
        if (current.status === 'running') current.durationMs = performance.now() - startTime
        current.unansweredQuestionIds = current.questions
            .filter(({ outcome }) => outcome === null)
            .map(({ questionId }) => questionId)
        const { summary, annotations } = summarizeRun(
            current,
            prepared.allCorrectPoints,
            inFlightPhase
        )
        current.summary = summary
        return structuredClone({
            configuration,
            snapshot: prepared.snapshot,
            plan: prepared.plan,
            prompts: {
                system: prepared.prompts.system,
                questions: prepared.prompts.questions
            },
            run: current,
            active,
            redactions,
            annotations,
            gradingConditions,
            publicationSuitable
        })
    }
    const cancel = () => {
        const changed = terminate('cancelled', 'cancelled', active?.questionId ?? null)
        if (changed) {
            controller.abort()
            credential = null
        }
        return changed
    }
    const exchange = async (record, index, messages) => {
        active = { phase: 'question', questionId: record.questionId }
        inFlightPhase = 'question'
        let result
        try {
            result = await request({
                resources: prepared.snapshot.resources,
                url: configuration.url,
                model: configuration.model,
                generationParameters: configuration.generationParameters,
                requestTimeoutMs,
                apiKey: credential,
                signal: controller.signal,
                messages
            })
        } finally {
            inFlightPhase = null
        }
        if (result.attempt !== null) record.attempts.push(result.attempt)
        for (const redaction of result.redactions)
            redactions.push({
                ...redaction,
                target: redaction.target.replace('/attempt', `/run/questions/${index}/attempts/0`)
            })
        publicationSuitable = publicationSuitable && result.publicationSuitable

        record.rawAnswer = result.rawAnswer
        record.gradingInput = result.rawAnswer === null ? null : result.rawAnswer.trim()
        if (
            result.error !== null &&
            (result.error.code === 'cancelled' || questionErrorPolicy === 'stop')
        )
            terminate(
                result.error.code === 'cancelled' ? 'cancelled' : 'failed',
                result.error.code,
                active.questionId
            )
        return result
    }
    const execute = async () => {
        const answers = []
        try {
            for (const [index, question] of run.questions.entries()) {
                const history = prepared.plan.conversation === 'shared' ? answers : []
                const exchangeResult = await exchange(
                    question,
                    index,
                    buildQuestionMessages(prepared.prompts, index, history)
                )
                if (terminal()) break
                if (exchangeResult.error !== null) {
                    question.outcome = 'errored'
                    answers.push(null)
                } else {
                    active = { phase: 'grading', questionId: question.questionId }
                    const planned = prepared.plan.questions[index]
                    const result = await grade({
                        question: prepared.snapshot.definition.questions[question.questionId],
                        scoring: planned.scoring,
                        rawAnswer: question.rawAnswer,
                        allowSkip: prepared.plan.allowSkip,
                        choiceOrder: planned.choices.map(({ originalIndex }) => originalIndex),
                        patternTimeoutMs
                    })
                    if (terminal()) break
                    gradingConditions.push({
                        questionId: question.questionId,
                        ...result.conditions
                    })
                    if (result.failure !== null) {
                        terminate('failed', result.failure.code, question.questionId)
                        break
                    }
                    // No await between cancellation check and commit: whichever runs first wins.
                    Object.assign(question, {
                        grading: result.grading,
                        outcome: result.outcome,
                        points: result.points
                    })
                    answers.push(question.rawAnswer)
                }
                active = null
                if (checkpoint !== null && index < run.questions.length - 1) {
                    try {
                        await checkpoint(getSnapshot())
                    } catch {
                        terminate('failed', 'storage_error', question.questionId)
                    }
                    if (terminal()) break
                }
            }
            if (!terminal()) terminate('completed', null, null)
        } catch {
            // Never copy exceptions, network details, or caller credentials into run evidence.
            terminate('failed', 'application-error', active?.questionId ?? null)
        } finally {
            active = null
            inFlightPhase = null
            credential = null
        }
        return getSnapshot()
    }
    const start = () => {
        if (completion !== null) return completion
        if (terminal()) {
            completion = Promise.resolve(getSnapshot())
            return completion
        }
        run.status = 'running'
        run.startedAt = new Date().toISOString()
        startTime = performance.now()
        completion = execute()
        return completion
    }
    return Object.freeze({ start, cancel, getSnapshot })
}
