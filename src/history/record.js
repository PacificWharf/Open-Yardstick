import assert from 'node:assert/strict'
import {
    examinationFingerprint,
    validateResourceSnapshot,
    eligibleQuestionIds
} from '../resources.js'
import { inspectExamination } from '../examinations.js'
import { presentChoices } from '../formats/standard-1.js'
import { summarizeRun } from '../run-summary.js'
import { prepareChatRequest } from '../endpoints/chat-completions.js'
import { transportMessages } from '../endpoints/media.js'
import { compactEvidence, expandEvidence, reconstructRequest } from './codec.js'

export const RESULT_FORMAT = 'open-yardstick-run-1'
export const isRunId = (value) =>
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
const object = (value) => assert.equal(Object.prototype.toString.call(value), '[object Object]')
const keys = (value, names) => {
    object(value)
    assert.deepEqual(Object.keys(value).sort(), names.split(' ').sort())
}
const text = (value) => assert.equal(typeof value, 'string')
const nullableText = (value) => {
    if (value !== null) text(value)
}
const timestamp = (value) => {
    text(value)
    assert.equal(new Date(value).toISOString(), value)
}
const nonnegative = (value) => {
    assert.equal(typeof value, 'number')
    assert.ok(Number.isFinite(value))
    assert.ok(value >= 0)
}
export const validateSavePolicy = (policy) => {
    keys(policy, 'checkpointEveryQuestions')
    const interval = policy.checkpointEveryQuestions
    if (interval !== null) {
        assert.ok(Number.isSafeInteger(interval))
        assert.ok(interval > 0)
    }
    return structuredClone(policy)
}

// Structural and accounting validation only. Historical answers are never regraded.
const validateExpandedRecord = (record) => {
    keys(
        record,
        'resultFormat runId recordedAt checkpointSequence savePolicy application evidence recovery'
    )
    assert.equal(record.resultFormat, RESULT_FORMAT)
    assert.ok(isRunId(record.runId))
    timestamp(record.recordedAt)
    assert.ok(Number.isSafeInteger(record.checkpointSequence))
    nonnegative(record.checkpointSequence)
    validateSavePolicy(record.savePolicy)
    keys(record.application, 'name version runtime sourceRevision sourceDirty')
    assert.equal(record.application.name, 'open-yardstick')
    text(record.application.version)
    text(record.application.runtime)
    nullableText(record.application.sourceRevision)
    assert.ok([null, true, false].includes(record.application.sourceDirty))
    const { evidence } = record
    keys(
        evidence,
        'configuration snapshot plan prompts run active redactions annotations gradingConditions publicationSuitable'
    )
    const { configuration, snapshot, plan, run, active } = evidence
    keys(evidence.prompts, 'system questions')
    text(evidence.prompts.system)
    assert.deepEqual(
        evidence.prompts.questions.map(({ questionId }) => questionId),
        plan.questionSequence
    )
    for (const prompt of evidence.prompts.questions) {
        keys(prompt, 'questionId content')
        if (!Array.isArray(prompt.content)) text(prompt.content)
    }
    keys(
        snapshot,
        `snapshotId id version formatVersion sourceText definition fingerprint source${Object.hasOwn(snapshot, 'resources') ? ' resources' : ''}`
    )
    assert.ok(isRunId(snapshot.snapshotId))
    text(snapshot.sourceText)
    const inspected = inspectExamination(snapshot.sourceText, { allowLegacyLevel: true })
    assert.equal(inspected.valid, true)
    assert.deepEqual(snapshot.definition, inspected.examination)
    for (const name of ['id', 'version', 'formatVersion'])
        assert.equal(snapshot[name], snapshot.definition[name])
    const hasBinary = Object.values(snapshot.definition.resources ?? {}).some(
        (resource) => resource.type !== 'text'
    )
    assert.equal(Object.hasOwn(snapshot, 'resources'), hasBinary)
    if (hasBinary) validateResourceSnapshot(snapshot.definition, snapshot.resources)
    for (const prompt of evidence.prompts.questions) {
        const question = snapshot.definition.questions[prompt.questionId]
        const expectedImages = (question.resources ?? [])
            .filter((id) => snapshot.definition.resources[id].type !== 'text')
            .map((resourceId) => ({
                type: 'image',
                resourceId,
                sha256: snapshot.resources.manifest[resourceId].sha256
            }))
        if (expectedImages.length) {
            assert.ok(Array.isArray(prompt.content))
            assert.ok(prompt.content.every((part) => ['text', 'image'].includes(part.type)))
            assert.deepEqual(
                prompt.content.filter((part) => part.type === 'image'),
                expectedImages
            )
            transportMessages([{ role: 'user', content: prompt.content }], snapshot.resources)
        } else text(prompt.content)
    }
    assert.deepEqual(
        snapshot.fingerprint,
        examinationFingerprint(snapshot.sourceText, snapshot.resources)
    )
    keys(snapshot.source, 'reference revision')
    nullableText(snapshot.source.reference)
    nullableText(snapshot.source.revision)
    keys(
        configuration,
        `configurationId adapter url model generationParameters requestTimeoutMs graderVersion promptVersion gradingLimits floatDefaults${Object.hasOwn(configuration, 'questionErrorPolicy') ? ' questionErrorPolicy' : ''}`
    )
    if (Object.hasOwn(configuration, 'questionErrorPolicy'))
        assert.ok(['continue', 'stop'].includes(configuration.questionErrorPolicy))
    assert.ok(isRunId(configuration.configurationId))
    assert.deepEqual(configuration.adapter, { id: 'chat-completions-1', version: '1' })
    for (const name of ['url', 'model', 'graderVersion', 'promptVersion']) text(configuration[name])
    const url = new URL(configuration.url)
    assert.ok(['http:', 'https:'].includes(url.protocol))
    assert.equal(url.username + url.password + url.hash, '')
    object(configuration.generationParameters)
    nonnegative(configuration.requestTimeoutMs)
    prepareChatRequest({ ...configuration, messages: [{ role: 'user', content: '' }] })
    keys(
        configuration.gradingLimits,
        'patternTimeoutMs numericTokenCharacters numericExponentMagnitude'
    )
    Object.values(configuration.gradingLimits).forEach(nonnegative)
    keys(configuration.floatDefaults, 'absoluteTolerance relativeTolerance')
    Object.values(configuration.floatDefaults).forEach(text)
    keys(
        plan,
        `planId snapshotId selection scope questionOrder choiceOrder conversation allowSkip randomization questionSequence questions${Object.hasOwn(plan, 'modalities') ? ' modalities' : ''}`
    )
    assert.ok(isRunId(plan.planId))
    assert.equal(plan.snapshotId, snapshot.snapshotId)
    assert.ok(['default', 'shuffled'].includes(plan.questionOrder))
    assert.ok(['authored', 'shuffled'].includes(plan.choiceOrder))
    assert.ok(['independent', 'shared'].includes(plan.conversation))
    assert.equal(typeof plan.allowSkip, 'boolean')
    keys(plan.selection, 'mode requestedIds sampleSize')
    assert.ok(['all', 'ids', 'sample'].includes(plan.selection.mode))
    const allIds = Object.keys(snapshot.definition.questions)
    const modalities = Object.hasOwn(plan, 'modalities') ? plan.modalities : ['text', 'image']
    assert.ok(
        Array.isArray(modalities) &&
            modalities.length > 0 &&
            new Set(modalities).size === modalities.length &&
            Array.from(modalities).every((type) => ['text', 'image'].includes(type))
    )
    const eligibleIds = eligibleQuestionIds(snapshot.definition, modalities)
    if (plan.selection.mode === 'ids') {
        const ids = plan.selection.requestedIds
        assert.ok(Array.isArray(ids) && ids.length > 0)
        assert.equal(new Set(ids).size, ids.length)
        assert.ok(ids.every((id) => typeof id === 'string' && id !== '' && allIds.includes(id)))
    }
    assert.ok(Array.isArray(plan.questionSequence))
    assert.ok(plan.questionSequence.length > 0)
    assert.equal(new Set(plan.questionSequence).size, plan.questionSequence.length)
    for (const id of plan.questionSequence)
        assert.ok(Object.hasOwn(snapshot.definition.questions, id))
    const membership = new Set(plan.questionSequence)
    assert.ok(plan.questionSequence.every((id) => eligibleIds.includes(id)))
    if (plan.questionOrder === 'default')
        assert.deepEqual(
            plan.questionSequence,
            allIds.filter((id) => membership.has(id))
        )
    if (plan.selection.mode === 'sample') {
        assert.equal(plan.selection.sampleSize, plan.questionSequence.length)
        assert.deepEqual(plan.selection.requestedIds, [])
    } else {
        assert.equal(plan.selection.sampleSize, null)
        const selectedIds =
            plan.selection.mode === 'all'
                ? eligibleIds
                : plan.selection.requestedIds.filter((id) => eligibleIds.includes(id))
        assert.deepEqual([...selectedIds].sort(), [...plan.questionSequence].sort())
        if (plan.selection.mode === 'all') assert.deepEqual(plan.selection.requestedIds, [])
    }
    assert.equal(plan.scope, plan.questionSequence.length === allIds.length ? 'full' : 'subset')
    assert.deepEqual(plan.randomization, {
        method: [plan.selection.mode, plan.questionOrder, plan.choiceOrder].some((value) =>
            ['sample', 'shuffled'].includes(value)
        )
            ? 'native-unseeded-fisher-yates-1'
            : 'none',
        seed: null
    })
    assert.deepEqual(
        plan.questions.map(({ questionId }) => questionId),
        plan.questionSequence
    )
    for (const planned of plan.questions) {
        keys(planned, 'questionId choices scoring')
        const definition = snapshot.definition.questions[planned.questionId]
        assert.deepEqual(planned.scoring, definition.scoring ?? snapshot.definition.scoring)
        if (definition.answer.type === 'choice') {
            const indices = planned.choices.map(({ originalIndex }) => originalIndex)
            assert.deepEqual(planned.choices, presentChoices(definition, indices))
            if (plan.choiceOrder === 'authored')
                assert.deepEqual(
                    indices,
                    definition.choices.map((_, index) => index)
                )
        } else assert.deepEqual(planned.choices, [])
    }
    keys(
        run,
        'runId configurationId planId repeat status startedAt endedAt durationMs termination questions unansweredQuestionIds summary'
    )
    assert.equal(run.runId, record.runId)
    assert.equal(run.configurationId, configuration.configurationId)
    assert.equal(run.planId, plan.planId)
    assert.equal(run.repeat, 1)
    assert.ok(['pending', 'running', 'completed', 'failed', 'cancelled'].includes(run.status))
    for (const value of [run.startedAt, run.endedAt]) {
        if (value !== null) timestamp(value)
    }
    if (run.durationMs !== null) nonnegative(run.durationMs)
    if (['pending', 'running'].includes(run.status)) {
        assert.equal(run.endedAt, null)
        assert.equal(run.termination, null)
    } else {
        timestamp(run.endedAt)
        if (run.status === 'completed') assert.equal(run.termination, null)
        else {
            keys(run.termination, 'kind code message questionId at')
            assert.equal(run.termination.kind, run.status === 'cancelled' ? 'cancelled' : 'error')
            text(run.termination.code)
            text(run.termination.message)
            assert.equal(run.termination.at, run.endedAt)
        }
    }
    if (run.status === 'pending') {
        assert.equal(run.startedAt, null)
        assert.equal(run.durationMs, null)
    } else if (run.status !== 'cancelled') timestamp(run.startedAt)
    if (run.startedAt === null) {
        assert.ok(['pending', 'cancelled'].includes(run.status))
        assert.equal(run.durationMs, null)
        assert.equal(active, null)
        for (const question of run.questions) {
            assert.equal(question.outcome, null)
            assert.deepEqual(question.attempts, [])
        }
    } else nonnegative(run.durationMs)
    assert.deepEqual(
        run.questions.map(({ questionId }) => questionId),
        plan.questionSequence
    )
    if (run.termination !== null && run.termination.questionId !== null)
        assert.ok(membership.has(run.termination.questionId))
    let unanswered = false
    for (const [index, question] of run.questions.entries()) {
        keys(question, 'questionId attempts rawAnswer gradingInput grading outcome points')
        nullableText(question.rawAnswer)
        assert.equal(
            question.gradingInput,
            question.rawAnswer === null ? null : question.rawAnswer.trim()
        )
        if (question.outcome === null) {
            unanswered = true
            assert.equal(question.points, null)
            assert.equal(question.grading, null)
        } else if (question.outcome === 'errored') {
            assert.equal(unanswered, false)
            assert.equal(configuration.questionErrorPolicy, 'continue')
            assert.equal(question.rawAnswer, null)
            assert.equal(question.grading, null)
            assert.equal(question.points, null)
            assert.equal(question.attempts.length, 1)
            assert.ok(question.attempts[0].error)
            assert.notEqual(question.attempts[0].error.code, 'cancelled')
        } else {
            assert.equal(unanswered, false)
            assert.ok(['correct', 'incorrect', 'skipped'].includes(question.outcome))
            text(question.rawAnswer)
            keys(question.grading, 'rule reason tentative')
            text(question.grading.rule)
            text(question.grading.reason)
            if (question.grading.tentative !== null) {
                keys(question.grading.tentative, 'raw input correct')
                text(question.grading.tentative.raw)
                assert.equal(
                    question.grading.tentative.input,
                    question.grading.tentative.raw.trim()
                )
                assert.equal(typeof question.grading.tentative.correct, 'boolean')
            }
            const scoreKey = question.outcome === 'skipped' ? 'skip' : question.outcome
            assert.equal(question.points, plan.questions[index].scoring[scoreKey])
        }
    }
    assert.deepEqual(
        run.unansweredQuestionIds,
        run.questions.filter(({ outcome }) => outcome === null).map(({ questionId }) => questionId)
    )
    if (run.status === 'completed') assert.equal(unanswered, false)
    if (active !== null) {
        keys(active, 'phase questionId')
        assert.ok(['question', 'grading'].includes(active.phase))
        if (active.questionId !== null) assert.ok(membership.has(active.questionId))
    }
    for (const [index, item] of run.questions.entries()) {
        assert.ok(Array.isArray(item.attempts))
        assert.ok(item.attempts.length <= 1)
        for (const attempt of item.attempts) {
            keys(
                attempt,
                'number startedAt endedAt durationMs requestBody response usage cost error'
            )
            assert.equal(attempt.number, 1)
            timestamp(attempt.startedAt)
            timestamp(attempt.endedAt)
            nonnegative(attempt.durationMs)
            object(attempt.requestBody)
            assert.equal(attempt.requestBody.model, configuration.model)
            assert.equal(attempt.requestBody.stream, false)
            assert.equal(attempt.requestBody.messages[0].role, 'system')
            assert.equal(attempt.requestBody.messages.at(-1).role, 'user')
            assert.deepEqual(attempt.requestBody, reconstructRequest(evidence, index))
            assert.deepEqual(
                attempt.requestBody,
                prepareChatRequest({
                    ...configuration,
                    messages: attempt.requestBody.messages
                }).requestBody
            )
            for (const message of attempt.requestBody.messages) {
                keys(message, 'role content')
                assert.ok(['system', 'user', 'assistant'].includes(message.role))
                if (!Array.isArray(message.content)) text(message.content)
            }
            keys(
                attempt.response,
                'httpStatus bodyText bodyComplete classification finishReason returnedModel refusal providerMetadata'
            )
            if (attempt.response.httpStatus !== null) {
                assert.ok(Number.isInteger(attempt.response.httpStatus))
                assert.ok(attempt.response.httpStatus >= 100 && attempt.response.httpStatus <= 599)
            }
            for (const name of ['bodyText', 'finishReason', 'returnedModel', 'refusal'])
                nullableText(attempt.response[name])
            text(attempt.response.classification)
            assert.equal(typeof attempt.response.bodyComplete, 'boolean')
            object(attempt.response.providerMetadata)
            keys(
                attempt.usage,
                'inputTokens outputTokens cachedInputTokens reasoningOutputTokens providerUsage mapping'
            )
            for (const name of [
                'inputTokens',
                'outputTokens',
                'cachedInputTokens',
                'reasoningOutputTokens'
            ]) {
                if (attempt.usage[name] !== null) {
                    assert.ok(Number.isSafeInteger(attempt.usage[name]))
                    nonnegative(attempt.usage[name])
                }
            }
            if (attempt.usage.providerUsage !== null) object(attempt.usage.providerUsage)
            text(attempt.usage.mapping)
            keys(attempt.cost, 'amount currency complete reason components')
            assert.equal(attempt.cost.amount, null)
            assert.equal(attempt.cost.currency, null)
            assert.equal(attempt.cost.complete, false)
            text(attempt.cost.reason)
            assert.deepEqual(attempt.cost.components, [])
            if (attempt.error !== null) {
                keys(attempt.error, 'code message')
                text(attempt.error.code)
                text(attempt.error.message)
            }
        }
    }
    assert.equal(typeof evidence.publicationSuitable, 'boolean')
    for (const name of ['redactions', 'annotations', 'gradingConditions'])
        assert.ok(Array.isArray(evidence[name]))
    const allCorrect = plan.questions.reduce((sum, item) => sum + item.scoring.correct, 0)
    const phase = active?.phase ?? null
    const recomputed = summarizeRun(run, allCorrect, phase === 'grading' ? null : phase)
    assert.deepEqual(run.summary, recomputed.summary)
    assert.deepEqual(evidence.annotations, recomputed.annotations)
    if (record.recovery !== null) {
        keys(record.recovery, 'kind detectedAt checkpointSequence')
        assert.equal(record.recovery.kind, 'interrupted')
        assert.equal(run.status, 'running')
        timestamp(record.recovery.detectedAt)
        assert.ok(Number.isSafeInteger(record.recovery.checkpointSequence))
        nonnegative(record.recovery.checkpointSequence)
        assert.ok(record.recovery.checkpointSequence < record.checkpointSequence)
    }
    return record
}

export const createRecord = (evidence, savePolicy, checkpointSequence, application) => {
    const compact = compactEvidence(evidence)
    return {
        resultFormat: RESULT_FORMAT,
        runId: evidence.run.runId,
        summary: compact.summary,
        recordedAt: new Date().toISOString(),
        checkpointSequence,
        savePolicy: structuredClone(savePolicy),
        application: structuredClone(application),
        recovery: null,
        evidence: compact.evidence
    }
}

export const expandRecord = (record) => {
    const { summary, evidence, ...metadata } = record
    return { ...metadata, evidence: expandEvidence(evidence, summary, record.runId) }
}

export const validateRecord = (record) => {
    keys(
        record,
        'resultFormat runId summary evidence recordedAt checkpointSequence savePolicy application recovery'
    )
    const expanded = expandRecord(record)
    validateExpandedRecord(expanded)
    // Canonical round-trip rejects unknown fields, stale copies, invalid references and unused profiles.
    assert.deepEqual(compactEvidence(expanded.evidence), {
        summary: record.summary,
        evidence: record.evidence
    })
    return record
}
