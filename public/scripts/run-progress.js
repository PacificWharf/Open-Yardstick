import {
    select,
    element,
    detail,
    api,
    feedback,
    seconds,
    elapsedTime,
    gradedCount,
    statusLabel,
    scoreLabel
} from './run-ui.js'
import { runActions } from './run-actions.js'
import { appendReferenceLinks } from './question-references.js'
import { createQuestionFilters } from './question-filters.js'

const batchPage = location.pathname.startsWith('/batches/')
const pageId = location.pathname.split('/').at(-1)
const controlEndpoint = `/api/runs/${batchPage ? 'batches/' : ''}${encodeURIComponent(pageId)}`
let runId = batchPage ? null : pageId
let endpoint = `/api/runs/${encodeURIComponent(runId)}`
const questions = new Map()
let initialized = false
let timer
let fetching = false
let acting = false
let deletionRun
const resultsMenu = runActions(
    () => deletionRun,
    () => location.assign('/results'),
    [select('download-run'), select('repeat-run')]
)
const deleteAction = resultsMenu.querySelector('.delete-action')
select('run-actions').append(resultsMenu)
const updateText = (node, text) => {
    if (node.textContent !== text) node.textContent = text
}
let selectedQuestionFilter = 'all'
let selectedQuestionOrder = 'ask'
let questionViewFilters = null
const categoryGroups = []
const outcomeCounts = (cards) => {
    const counts = { planned: 0, correct: 0, incorrect: 0, skipped: 0, errored: 0, unanswered: 0 }
    for (const card of cards) {
        counts.planned += 1
        counts[card.recordedOutcome ?? 'unanswered'] += 1
    }
    return counts
}
const initializeCategories = (evidence) => {
    const planned = new Set(evidence.run.questions.map(({ questionId }) => questionId))
    const assigned = new Set()
    const authored = evidence.snapshot.definition.metadata.categories ?? []
    const groups = authored.map((category) => {
        const members = new Set(category.questionIds)
        const ids = [...planned].filter((id) => members.has(id))
        for (const id of ids) assigned.add(id)
        return { ...category, ids }
    })
    groups.push({
        name: 'Uncategorized',
        ids: [...planned].filter((id) => !assigned.has(id))
    })
    for (const group of groups.filter(({ ids }) => ids.length > 0)) {
        const row = element('div', undefined, 'category-result')
        row.append(element('h3', group.name))
        if (group.description) row.append(element('p', group.description, 'muted'))
        const counts = element('dl', undefined, 'category-counts')
        const values = new Map()
        for (const [key, label] of [
            ['correct', 'Correct'],
            ['incorrect', 'Incorrect'],
            ['skipped', 'Skipped'],
            ['errored', 'Errored'],
            ['unanswered', 'Remaining']
        ]) {
            const cell = element('div')
            const value = element('dd', '0', `outcome-${key}`)
            cell.append(
                element('dt', label, key === 'errored' ? 'outcome-errored' : undefined),
                value
            )
            counts.append(cell)
            values.set(key, value)
        }
        row.append(counts)
        select('category-summaries').append(row)
        const heading = element('h3', group.name, 'question-category-heading')
        heading.hidden = true
        categoryGroups.push({ ...group, values, heading })
    }
}
const arrangeQuestions = () => {
    const container = select('run-questions')
    if (selectedQuestionOrder === 'category') {
        for (const group of categoryGroups) {
            container.append(group.heading)
            for (const id of group.ids) container.append(questions.get(id).node)
        }
    } else {
        for (const group of categoryGroups) group.heading.hidden = true
        for (const card of questions.values()) container.append(card.node)
    }
}
const questionFilters = [
    { value: 'all', label: 'All', count: 'planned', empty: 'No questions to show.' },
    { value: 'incorrect', label: 'Incorrect', count: 'incorrect', empty: 'No incorrect answers.' },
    { value: 'correct', label: 'Correct', count: 'correct', empty: 'No correct answers yet.' },
    { value: 'skipped', label: 'Skipped', count: 'skipped', empty: 'No skipped questions.' },
    { value: 'errored', label: 'Errored', count: 'errored', empty: 'No errored questions.' },
    {
        value: 'remaining',
        label: 'Remaining',
        count: 'unanswered',
        empty: 'No remaining questions.'
    }
].map((filter) => {
    const option = element('option', `${filter.label} (0)`)
    option.value = filter.value
    select('question-filter').append(option)
    return { ...filter, option }
})
select('question-filter').value = selectedQuestionFilter
select('question-order').value = selectedQuestionOrder
const applyQuestionFilter = () => {
    const active = questionFilters.find(({ value }) => value === selectedQuestionFilter)
    const matching = new Map(
        [...questions].filter(([id]) => questionViewFilters?.matches(id) ?? true)
    )
    const counts = outcomeCounts(matching.values())
    for (const filter of questionFilters)
        updateText(filter.option, `${filter.label} (${counts[filter.count]})`)
    let visible = 0
    for (const [id, card] of questions) {
        const matches =
            matching.has(id) &&
            (selectedQuestionFilter === 'all' ||
                (selectedQuestionFilter === 'remaining'
                    ? card.recordedOutcome === null
                    : card.recordedOutcome === selectedQuestionFilter))
        if (!matches && card.node.contains(document.activeElement))
            select('question-filter').focus()
        card.node.inert = !matches
        card.node.hidden = !matches
        if (matches) visible += 1
    }
    select('question-filter').value = selectedQuestionFilter
    for (const group of categoryGroups)
        group.heading.hidden =
            selectedQuestionOrder !== 'category' ||
            !group.ids.some((id) => !questions.get(id).node.hidden)
    questionViewFilters?.showCount(visible)
    const emptyMessage = questionViewFilters?.isFiltered()
        ? 'No questions match these filters.'
        : active.empty
    updateText(select('question-filter-empty'), visible ? '' : emptyMessage)
    select('question-filter-empty').hidden = visible > 0
}
select('question-filter').addEventListener('change', () => {
    selectedQuestionFilter = select('question-filter').value
    applyQuestionFilter()
})
select('question-order').addEventListener('change', () => {
    selectedQuestionOrder = select('question-order').value
    arrangeQuestions()
    applyQuestionFilter()
})
const summarizeAttempt = (attempt) => {
    const { messages } = attempt.requestBody
    const omitted = messages.slice(0, -1)
    return {
        displaySummary: {
            note: 'This display shows only the latest user message and its response, not the complete request. Original response evidence is unchanged.',
            context:
                'The actual request also included system instructions and previous successful exchanges. Errored exchanges are omitted.',
            omittedMessages: omitted.length,
            omittedSystemMessages: omitted.filter(({ role }) => role === 'system').length,
            omittedPreviousQuestions: omitted.filter(({ role }) => role === 'user').length,
            omittedPreviousResponses: omitted.filter(({ role }) => role === 'assistant').length
        },
        ...attempt,
        requestBody: { ...attempt.requestBody, messages: messages.slice(-1) }
    }
}
const makeQuestion = (record, evidence) => {
    const original = evidence.snapshot.definition.questions[record.questionId]
    const card = element('details', undefined, 'question run-question')
    const heading = element('summary', undefined, 'question-summary')
    const outcome = element('span', 'Unanswered', 'type-badge')
    heading.append(element('strong', record.questionId || '(empty ID)'), outcome)
    const body = element('div', undefined, 'question-body')
    const item = evidence.plan.questions.find(({ questionId }) => questionId === record.questionId)
    const questionData = {
        question: original.question,
        instructions: original.instructions,
        resources: (original.resources ?? []).map(
            (id) => evidence.snapshot.definition.resources[id]
        ),
        choices: item.choices,
        scoring: item.scoring,
        answerKey: original.answer
    }
    appendReferenceLinks(body, original, evidence.snapshot.definition, evidence.snapshot.resources)
    body.append(element('p', original.question, 'review-question'))
    if (original.instructions)
        body.append(element('p', original.instructions, 'review-instructions'))
    const choices = element('ul', undefined, 'review-choices')
    choices.hidden = item.choices.length === 0
    const choiceRows = item.choices.map((choice) => {
        const row = element('li')
        const content = element('div')
        const marker = element('span', undefined, 'review-choice-marker')
        content.append(element('span', choice.text, 'review-choice-text'), marker)
        row.append(element('strong', choice.label), content)
        choices.append(row)
        return { ...choice, marker }
    })
    const answers = element('div', undefined, 'review-answers')
    const responseColumn = element('div')
    const response = element('pre')
    responseColumn.append(element('h4', 'Response'), response)
    const expectedColumn = element('div')
    expectedColumn.hidden = true
    expectedColumn.append(
        element('h4', original.answer.type === 'pattern' ? 'Accepted pattern' : 'Correct answer'),
        element('pre', String(original.answer.value))
    )
    answers.append(responseColumn, expectedColumn)
    const explanation = element('p', undefined, 'review-explanation')
    const points = element('p', undefined, 'review-points')
    const attempts = detail(
        evidence.plan.conversation === 'shared'
            ? 'Request and response evidence'
            : 'Exact request and response evidence'
    )
    const contextSummary = element('aside', undefined, 'evidence-context')
    contextSummary.hidden = true
    const contextText = element('p')
    const contextCounts = element('ul')
    contextSummary.append(element('strong', 'Current exchange only'), contextText, contextCounts)
    attempts.node.insertBefore(contextSummary, attempts.content)
    const renderedMessages = element('details')
    renderedMessages.append(element('summary', 'Rendered request messages (including history)'))
    const messageContent = element('div')
    renderedMessages.append(messageContent)
    let settledAttempts = []
    const renderMessages = () => {
        if (!renderedMessages.open) return
        messageContent.replaceChildren()
        for (const attempt of settledAttempts) {
            for (const [index, message] of attempt.requestBody.messages.entries()) {
                messageContent.append(element('h4', `Message ${index + 1}: ${message.role}`))
                if (typeof message.content === 'string') {
                    messageContent.append(element('pre', message.content))
                } else
                    for (const part of message.content) {
                        if (part.type === 'text') messageContent.append(element('pre', part.text))
                        else {
                            const image = element('img', undefined, 'resource-image')
                            image.alt = `Image in message ${index + 1}`
                            image.src = part.image_url.url
                            messageContent.append(image)
                        }
                    }
            }
        }
        if (!settledAttempts.length)
            messageContent.append(element('p', 'No settled request attempt.'))
    }
    renderedMessages.addEventListener('toggle', renderMessages)
    attempts.node.insertBefore(renderedMessages, attempts.content)
    const grading = element('pre')
    attempts.node.append(element('h4', 'Question and grading details'), grading)
    body.append(choices, answers, explanation, points, attempts.node)
    card.append(heading, body)
    select('run-questions').append(card)
    return {
        node: card,
        recordedOutcome: record.outcome,
        outcome,
        questionData,
        choiceRows,
        answers,
        responseColumn,
        response,
        expectedColumn,
        explanation,
        points,
        grading,
        attempts: attempts.content,
        updateMessages: (nextAttempts) => {
            if (settledAttempts.length === nextAttempts.length) return
            settledAttempts = nextAttempts
            renderMessages()
        },
        contextSummary,
        contextText,
        contextCounts,
        contextRows: []
    }
}
const renderQuestion = (card, record, evidence) => {
    card.updateMessages(record.attempts)
    card.recordedOutcome = record.outcome
    updateText(card.outcome, record.outcome ?? 'Unanswered')
    card.outcome.classList.toggle('outcome-correct', record.outcome === 'correct')
    card.outcome.classList.toggle('outcome-errored', record.outcome === 'errored')
    const choiceAnswer = card.questionData.answerKey.type === 'choice'
    const showExpected = ['incorrect', 'skipped'].includes(record.outcome)
    const selected =
        choiceAnswer && ['correct', 'incorrect'].includes(record.outcome)
            ? card.choiceRows.find(({ label }) => label === record.gradingInput?.toUpperCase())
            : undefined
    for (const choice of card.choiceRows) {
        const isSelected = choice === selected
        const isCorrect = choice.text === card.questionData.answerKey.value
        const showCorrect = isCorrect && showExpected
        let marker = showCorrect ? 'Correct answer' : ''
        if (isSelected)
            marker = record.outcome === 'correct' ? 'Model response (correct)' : 'Model response'
        updateText(choice.marker, marker)
        choice.marker.hidden = !isSelected && !showCorrect
        choice.marker.classList.toggle(
            'outcome-correct',
            showCorrect || (isSelected && record.outcome === 'correct')
        )
    }
    // A noncanonical reply stays visible verbatim, even when its trimmed label maps to a choice.
    card.responseColumn.hidden = selected !== undefined && record.rawAnswer === selected.label
    let response = record.rawAnswer
    if (response === null) response = 'No response received.'
    else if (response === '') response = '(Empty response.)'
    updateText(card.response, response)
    card.expectedColumn.hidden = !showExpected || choiceAnswer
    card.answers.hidden = card.responseColumn.hidden && card.expectedColumn.hidden
    card.answers.classList.toggle('has-expected-answer', !card.expectedColumn.hidden)
    const explanations = {
        'invalid-syntax': 'The response does not follow the required answer format.',
        'empty-answer': 'The response contains no answer.',
        'out-of-range': 'The response is outside the supported integer range.',
        nonfinite: 'The response is not a finite number.',
        'disabled-skip': 'Skipping was not enabled for this run.',
        'malformed-skip': 'The response does not follow the required SKIP format.'
    }
    let explanation = record.outcome === 'incorrect' ? explanations[record.grading?.reason] : null
    if (record.outcome === 'errored') {
        const attempt = record.attempts.at(-1)
        const metadata = attempt.response.providerMetadata
        const message = [metadata.error?.message, metadata.error, metadata.message].find(
            (value) => typeof value === 'string' && value.trim()
        )
        explanation = `Request error: ${attempt.error.code}${attempt.response.httpStatus ? ` (HTTP ${attempt.response.httpStatus})` : ''}. ${message ? message.slice(0, 1000) : 'See request evidence for details.'}`
    }
    if (record.outcome === 'skipped') {
        const tentative = record.grading?.tentative
        explanation = tentative
            ? `Tentative answer was ${tentative.correct ? 'correct' : 'incorrect'}; skip scoring applies.`
            : 'Skipped without a tentative answer.'
    }
    updateText(card.explanation, explanation ?? '')
    card.explanation.hidden = !explanation
    const ungradedLabel =
        record.outcome === 'errored' ? 'Not graded because the request failed.' : 'Not graded yet.'
    updateText(
        card.points,
        record.points === null
            ? ungradedLabel
            : `${record.points} / ${card.questionData.scoring.correct} points`
    )
    updateText(
        card.grading,
        JSON.stringify(
            {
                ...card.questionData,
                rawAnswer: record.rawAnswer,
                gradingInput: record.gradingInput,
                grading: record.grading,
                outcome: record.outcome,
                points: record.points,
                conditions:
                    evidence.gradingConditions?.find(
                        ({ questionId }) => questionId === record.questionId
                    ) ?? null
            },
            null,
            2
        )
    )
    if (evidence.plan.conversation !== 'shared') {
        card.contextSummary.hidden = true
        updateText(
            card.attempts,
            record.attempts.length
                ? JSON.stringify(record.attempts, null, 2)
                : 'No settled request attempt.'
        )
        return
    }
    const summaries = record.attempts.map(summarizeAttempt)
    card.contextSummary.hidden = summaries.length === 0
    if (summaries.length) {
        const { displaySummary } = summaries[0]
        updateText(card.contextText, `${displaySummary.note} ${displaySummary.context}`)
    }
    const countLabel = (count, singular, plural) => `${count} ${count === 1 ? singular : plural}`
    for (const [index, { displaySummary: summary }] of summaries.entries()) {
        if (!card.contextRows[index]) {
            const row = element('li')
            const total = element('strong')
            const breakdown = element('span')
            row.append(total, breakdown)
            card.contextCounts.append(row)
            card.contextRows[index] = { total, breakdown }
        }
        const { total, breakdown } = card.contextRows[index]
        const prefix = summaries.length > 1 ? `Attempt ${record.attempts[index].number}: ` : ''
        updateText(
            total,
            `${prefix}${countLabel(summary.omittedMessages, 'message', 'messages')} omitted from this view`
        )
        updateText(
            breakdown,
            [
                countLabel(summary.omittedSystemMessages, 'system message', 'system messages'),
                countLabel(
                    summary.omittedPreviousQuestions,
                    'previous question',
                    'previous questions'
                ),
                countLabel(
                    summary.omittedPreviousResponses,
                    'previous response',
                    'previous responses'
                )
            ].join(' / ')
        )
    }
    updateText(
        card.attempts,
        summaries.length
            ? JSON.stringify(
                  summaries.map(({ displaySummary: _summary, ...attempt }) => attempt),
                  null,
                  2
              )
            : 'No settled request attempt.'
    )
}
const renderTermination = (run) => {
    const { termination } = run
    const notice = select('termination')
    const serverMessage = select('server-error')
    notice.hidden = termination === null
    notice.textContent = ''
    serverMessage.hidden = true
    serverMessage.textContent = ''
    if (termination === null) return
    const index = run.questions.findIndex(({ questionId }) => questionId === termination.questionId)
    const question =
        termination.questionId === null
            ? ''
            : ` Question${index < 0 ? '' : ` ${index + 1}`} (${termination.questionId}).`
    notice.textContent = `${termination.message}${question}`
    if (termination.code !== 'http_error') return
    const response = run.questions[index]?.attempts.at(-1)?.response
    if (response?.classification !== 'http_error') return
    notice.textContent = `The server returned an error (HTTP ${response.httpStatus}). Examination stopped.${question}`
    // These fields have already passed the adapter's credential sanitization boundary.
    const metadata = response.providerMetadata
    const message = [metadata.error?.message, metadata.error, metadata.message].find(
        (value) => typeof value === 'string' && value.trim()
    )
    const text = message?.trim()
    serverMessage.textContent = text
        ? `Server message: ${text.slice(0, 1000)}${text.length > 1000 ? '… (truncated; see exact response evidence below)' : ''}`
        : 'No readable server error message was available. See the question’s exact request and response evidence below.'
    serverMessage.hidden = false
}
const render = (evidence) => {
    const { run, plan, configuration, active, history } = evidence
    deletionRun = {
        runId: run.runId,
        title: evidence.snapshot.definition.metadata.title,
        model: configuration.model,
        startedAt: run.startedAt
    }
    if (runId !== run.runId) {
        questions.clear()
        categoryGroups.length = 0
        select('run-questions').replaceChildren()
        select('category-summaries').replaceChildren()
        initialized = false
    }
    ;({ runId } = run)
    endpoint = `/api/runs/${encodeURIComponent(runId)}`
    select('repeat-run').href = `/runs/new?repeat=${encodeURIComponent(runId)}`
    const { summary } = run
    const pending = !history.readOnly && run.status === 'pending'
    const running = !history.readOnly && run.status === 'running'
    const settledAttempts = run.questions.flatMap((record) => record.attempts)
    const reported = settledAttempts
        .map((attempt) => attempt.response.returnedModel)
        .filter((model) => typeof model === 'string' && model.trim())
    const models = [...new Set(reported)]
    const mismatch = models.some((model) => model !== configuration.model)
    if (!initialized) {
        initializeCategories(evidence)
        // Repeated batch runs share one prepared question set; keep viewing filters between runs.
        if (!questionViewFilters)
            questionViewFilters = createQuestionFilters(
                select('run-question-filters'),
                evidence.snapshot.definition,
                run.questions.map(({ questionId }) => questionId),
                applyQuestionFilter,
                () => {
                    selectedQuestionFilter = 'all'
                },
                [select('question-outcome')]
            )
        select('page-title').textContent = evidence.snapshot.definition.metadata.title
        select('page-description').textContent = configuration.model
        initialized = true
    }
    updateText(
        select('configuration'),
        JSON.stringify(
            {
                ...configuration,
                examination: {
                    id: evidence.snapshot.id,
                    version: evidence.snapshot.version,
                    author: evidence.snapshot.definition.metadata.author,
                    references: evidence.snapshot.definition.metadata.references,
                    scope: plan.scope,
                    selection: plan.selection,
                    plannedQuestions: plan.questions.length
                },
                administration: {
                    conversation: plan.conversation,
                    questionOrder: plan.questionOrder,
                    choiceOrder: plan.choiceOrder,
                    allowSkip: plan.allowSkip,
                    questionErrorPolicy: configuration.questionErrorPolicy ?? 'stop',
                    plannedRequests: plan.questions.length,
                    retries: 0
                },
                modelReporting: {
                    reportedModels: models,
                    reportedRequests: reported.length,
                    settledRequests: settledAttempts.length,
                    mismatch,
                    independentlyVerified: false
                },
                saving: {
                    ...history.savePolicy,
                    savedAt: history.savedAt,
                    savedQuestions: history.savedQuestions,
                    fullySaved: history.fullySaved
                }
            },
            null,
            2
        )
    )
    select('run-content').hidden = false
    select('run-state').textContent = statusLabel(history.status, summary.counts)
    let saveStatus = 'Not saved yet.'
    if (history.savedAt) saveStatus = 'Checkpoint saved.'
    if (history.fullySaved) saveStatus = 'Results saved.'
    if (history.saving) saveStatus = 'Saving…'
    select('save-state').textContent = history.error ?? saveStatus
    select('save-state').classList.toggle('error-text', history.error !== null)
    select('download-run').href = `${endpoint}/download`
    deleteAction.hidden = !history.deletable || pending || running
    select('recovery-note').hidden = history.recovery === null
    select('recovery-note').textContent = history.recovery
        ? `Interruption detected ${new Date(history.recovery.detectedAt).toLocaleString()}. Showing the last checkpoint; later activity is unknown. This run cannot resume.`
        : ''
    select('start-run').hidden = !pending
    select('start-note').hidden = !pending
    select('cancel-run').hidden = !(pending || running)
    select('run-progress-status').hidden = !(pending || running || history.settling)
    select('active-run-note').hidden = !(pending || running || history.settling)
    const graded = gradedCount(summary.counts)
    const errored = summary.counts.errored ?? 0
    select('progress').max = summary.counts.planned
    select('progress').value = graded + errored
    select('progress-text').textContent =
        `${graded} of ${summary.counts.planned} questions graded · ${errored} errors${active ? ` · ${active.phase}${active.questionId === null ? '' : `: ${active.questionId}`}` : ''}`
    const score = summary.points.finalScore ?? summary.points.accumulated
    const percentage =
        summary.points.allCorrect === 0 ? NaN : (score / summary.points.allCorrect) * 100
    const percentageText = Number.isFinite(percentage)
        ? `${percentage.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`
        : 'percentage unavailable'
    select('points').textContent = `${score}/${summary.points.allCorrect}`
    select('points-label').textContent =
        `${scoreLabel(summary.points, summary.counts)} (${percentageText}) · ${graded}/${summary.counts.planned} graded`
    select('correct').textContent = String(summary.counts.correct)
    select('incorrect').textContent = String(summary.counts.incorrect)
    select('skipped').textContent = String(summary.counts.skipped)
    select('errored').textContent = String(errored)
    select('remaining').textContent = String(summary.counts.unanswered)
    select('elapsed').textContent = elapsedTime(summary.timing.elapsedMs)
    select('elapsed').title = seconds(summary.timing.elapsedMs)
    renderTermination(run)
    const tokenNotes = []
    for (const [id, label, metric] of [
        ['input-tokens', 'Input', summary.usage.inputTokens],
        ['output-tokens', 'Output', summary.usage.outputTokens]
    ]) {
        select(id).textContent =
            metric.knownTotal === null ? 'Unavailable' : metric.knownTotal.toLocaleString()
        if (metric.attemptedRequests > 0 && !metric.complete)
            tokenNotes.push(
                metric.knownTotal === null
                    ? `${label} token total unavailable.`
                    : `Partial ${label.toLowerCase()} token total; some requests have no reported count.`
            )
    }
    select('token-note').textContent = tokenNotes.join(' ')
    select('token-note').hidden = tokenNotes.length === 0
    const notes = [...evidence.annotations.map(({ message }) => message)]
    if (mismatch)
        notes.push(
            'Server-reported model names differ from the requested model. Check Run configuration. Grades are unchanged.'
        )
    if (!evidence.publicationSuitable)
        notes.push(
            'Credential material was removed from response evidence; this record is incomplete for publication.'
        )
    select('evidence-note').hidden = notes.length === 0
    select('evidence-note').textContent = notes.join(' ')
    let questionsAdded = false
    for (const record of run.questions) {
        if (!questions.has(record.questionId)) {
            questions.set(record.questionId, makeQuestion(record, evidence))
            questionsAdded = true
        }
        const card = questions.get(record.questionId)
        renderQuestion(card, record, evidence)
    }
    if (questionsAdded) arrangeQuestions()
    for (const group of categoryGroups) {
        const counts = outcomeCounts(group.ids.map((id) => questions.get(id)))
        for (const [key, node] of group.values) updateText(node, String(counts[key]))
    }
    applyQuestionFilter()
    select('feedback').hidden = true
    select('refresh-controls').hidden = true
    return !history.readOnly && (running || history.settling || history.saving)
}
const reportIssue = (message) => {
    feedback(message, true)
    select('feedback').hidden = false
    select('refresh-controls').hidden = false
}
const renderBatch = (batch, evidence) => {
    select('batch-panel').hidden = !batch
    if (!batch) return false
    const active = ['pending', 'running'].includes(batch.status)
    select('batch-heading').textContent = `Run ${batch.runIds.length} of ${batch.requestedRuns}`
    select('batch-status').textContent =
        `${batch.stopping ? 'Stopping' : batch.status[0].toUpperCase() + batch.status.slice(1)} · ${batch.completedRuns} of ${batch.requestedRuns} runs completed`
    select('batch-plan').textContent =
        `${batch.requestedRuns} runs × ${batch.questionsPerRun} questions = ${batch.totalRequests} planned requests. Each run starts a fresh conversation with the same prepared questions and order.`
    select('batch-error').hidden = !batch.error
    select('batch-error').textContent = batch.error ?? ''
    select('open-batch').hidden = batchPage
    select('open-batch').href = `/batches/${encodeURIComponent(batch.batchId)}`
    select('compare-batch').hidden =
        active ||
        batch.runIds.length < 2 ||
        Boolean(evidence?.history.settling || evidence?.history.saving)
    select('compare-batch').href =
        `/results/compare?${new URLSearchParams(batch.runIds.map((id) => ['run', id]))}`
    select('batch-runs').replaceChildren(
        ...batch.runIds.map((id, index) => {
            const row = element('li')
            const link = element('a', `Run ${index + 1}`)
            link.href = `/runs/${encodeURIComponent(id)}`
            row.append(link)
            return row
        })
    )
    select('start-run').hidden = !batchPage || batch.status !== 'pending'
    select('start-run').textContent = 'Start batch'
    select('start-note').hidden = !batchPage || batch.status !== 'pending'
    select('cancel-run').hidden = !active
    select('cancel-run').textContent = 'Cancel batch'
    select('cancel-run').disabled = acting || batch.stopping
    deleteAction.hidden = batchPage || active || !evidence?.history.deletable
    if (batchPage) select('run-results-heading').textContent = `Run ${batch.runIds.length} results`
    return batch.status === 'running'
}
const refresh = async () => {
    if (fetching) return
    clearTimeout(timer)
    fetching = true
    try {
        const result = await api(controlEndpoint)
        const evidence = batchPage ? result.evidence : result
        const repeat = evidence ? render(evidence) : false
        const batchRepeat = renderBatch(result.batch, evidence)
        if (!evidence) {
            select('run-content').hidden = true
            reportIssue('The latest run was deleted. Other saved results remain in Run history.')
        }
        if (repeat || batchRepeat) timer = setTimeout(refresh, 750)
    } catch (error) {
        reportIssue(
            `${error.message} Use Refresh to check again. A connection problem does not cancel a run.`
        )
    } finally {
        fetching = false
    }
}
const action = async (name) => {
    if (acting) return
    acting = true
    select('start-run').disabled = true
    select('cancel-run').disabled = true
    try {
        await api(`${controlEndpoint}/${name}`, {})
        await refresh()
    } catch (error) {
        reportIssue(`${error.message} Use Refresh to check the current state before trying again.`)
    } finally {
        acting = false
        select('start-run').disabled = false
        select('cancel-run').disabled = false
    }
}
select('start-run').addEventListener('click', () => action('start'))
select('cancel-run').addEventListener('click', () => action('cancel'))
select('refresh-run').addEventListener('click', refresh)
window.addEventListener('pagehide', () => clearTimeout(timer))
window.addEventListener('pageshow', refresh)
