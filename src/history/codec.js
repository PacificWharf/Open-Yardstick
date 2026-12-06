import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { inspectExamination } from '../examinations.js'
import { transportMessages } from '../endpoints/media.js'

const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const providerFields = (bodyText) => {
    let payload = null
    try {
        payload = JSON.parse(bodyText)
    } catch {
        /* Preserve malformed bodies verbatim. */
    }
    return {
        providerMetadata: object(payload)
            ? Object.fromEntries(
                  Object.entries(payload).filter(
                      ([key]) => !['choices', 'usage', 'model'].includes(key)
                  )
              )
            : {},
        providerUsage: object(payload?.usage) ? payload.usage : null
    }
}
const intern = (values, value) => {
    const index = values.findIndex((entry) => isDeepStrictEqual(entry, value))
    if (index !== -1) return index
    values.push(value)
    return values.length - 1
}
const reference = (values, index) => {
    assert.ok(Number.isSafeInteger(index))
    assert.ok(index >= 0 && index < values.length)
    return values[index]
}

// Reconstruct JSON data from recorded text, never from a newer prompt template or model call.
export const reconstructRequest = (evidence, index) => {
    const messages = [{ role: 'system', content: evidence.prompts.system }]
    if (evidence.plan.conversation === 'shared') {
        for (let previous = 0; previous < index; previous += 1) {
            if (evidence.run.questions[previous].outcome !== 'errored') {
                const answer = evidence.run.questions[previous].rawAnswer
                assert.equal(typeof answer, 'string')
                messages.push({
                    role: 'user',
                    content: evidence.prompts.questions[previous].content
                })
                messages.push({ role: 'assistant', content: answer })
            }
        }
    }
    messages.push({ role: 'user', content: evidence.prompts.questions[index].content })
    return {
        ...evidence.configuration.generationParameters,
        model: evidence.configuration.model,
        messages: transportMessages(messages, evidence.snapshot.resources),
        stream: false
    }
}

export const compactEvidence = (original) => {
    const evidence = structuredClone(original)
    const { snapshot, plan, run, prompts } = evidence
    const { requestPhases, ...summary } = run.summary
    const { elapsedMs: _elapsed, ...phaseTiming } = summary.timing
    assert.deepEqual(requestPhases, {
        question: { usage: summary.usage, timing: phaseTiming, cost: summary.cost }
    })
    delete snapshot.definition
    const presentations = plan.questions
    delete plan.questions
    delete plan.questionSequence
    delete run.summary
    delete run.runId
    delete run.configurationId
    delete run.planId
    delete run.unansweredQuestionIds
    const conditions = evidence.gradingConditions.map(
        ({ questionId: _id, ...condition }) => condition
    )
    const defaults =
        conditions.length === 0
            ? {}
            : Object.fromEntries(
                  Object.entries(conditions[0]).filter(([key, value]) =>
                      conditions.every(
                          (condition) =>
                              Object.hasOwn(condition, key) &&
                              isDeepStrictEqual(condition[key], value)
                      )
                  )
              )
    evidence.gradingDefaults = defaults
    evidence.gradingProfiles = []
    evidence.usageMappings = []
    for (const [index, question] of run.questions.entries()) {
        assert.equal(prompts.questions[index].questionId, question.questionId)
        question.prompt = prompts.questions[index].content
        const { questionId: _id, ...presentation } = presentations[index]
        question.presentation = presentation
        const grading = evidence.gradingConditions.find(
            (condition) => condition.questionId === question.questionId
        )
        question.gradingProfile =
            grading === undefined
                ? null
                : intern(
                      evidence.gradingProfiles,
                      Object.fromEntries(
                          Object.entries(grading).filter(
                              ([key]) => key !== 'questionId' && !Object.hasOwn(defaults, key)
                          )
                      )
                  )
        for (const attempt of question.attempts) {
            assert.deepEqual(attempt.requestBody, reconstructRequest(original, index))
            delete attempt.requestBody
            const fields = {
                providerMetadata: attempt.response.providerMetadata,
                providerUsage: attempt.usage.providerUsage
            }
            if (!isDeepStrictEqual(fields, providerFields(attempt.response.bodyText)))
                attempt.providerEvidence = fields
            delete attempt.response.providerMetadata
            delete attempt.usage.providerUsage
            attempt.usage.mapping = intern(evidence.usageMappings, attempt.usage.mapping)
        }
    }
    delete evidence.gradingConditions
    evidence.prompts = { system: prompts.system }
    return { summary, evidence }
}

export const expandEvidence = (stored, storedSummary, runId) => {
    const evidence = structuredClone(stored)
    const { snapshot, plan, run, prompts, gradingDefaults, gradingProfiles, usageMappings } =
        evidence
    const inspected = inspectExamination(snapshot.sourceText, { allowLegacyLevel: true })
    assert.equal(inspected.valid, true)
    snapshot.definition = inspected.examination
    plan.questionSequence = run.questions.map(({ questionId }) => questionId)
    plan.questions = run.questions.map(({ questionId, presentation }) => ({
        questionId,
        ...presentation
    }))
    prompts.questions = run.questions.map(({ questionId, prompt }) => ({
        questionId,
        content: prompt
    }))
    run.runId = runId
    run.configurationId = evidence.configuration.configurationId
    run.planId = plan.planId
    run.unansweredQuestionIds = run.questions
        .filter(({ outcome }) => outcome === null)
        .map(({ questionId }) => questionId)
    run.summary = structuredClone(storedSummary)
    const { usage, timing, cost } = run.summary
    const { elapsedMs: _elapsed, ...phaseTiming } = timing
    run.summary.requestPhases = {
        question: {
            usage: structuredClone(usage),
            timing: phaseTiming,
            cost: structuredClone(cost)
        }
    }
    evidence.gradingConditions = []
    for (const [index, question] of run.questions.entries()) {
        if (question.gradingProfile !== null)
            evidence.gradingConditions.push({
                questionId: question.questionId,
                ...gradingDefaults,
                ...reference(gradingProfiles, question.gradingProfile)
            })
        delete question.prompt
        delete question.presentation
        delete question.gradingProfile
        for (const attempt of question.attempts) {
            attempt.requestBody = reconstructRequest(evidence, index)
            const fields = attempt.providerEvidence ?? providerFields(attempt.response.bodyText)
            attempt.response.providerMetadata = fields.providerMetadata
            attempt.usage.providerUsage = fields.providerUsage
            attempt.usage.mapping = reference(usageMappings, attempt.usage.mapping)
            delete attempt.providerEvidence
        }
    }
    delete evidence.gradingDefaults
    delete evidence.gradingProfiles
    delete evidence.usageMappings
    return evidence
}
