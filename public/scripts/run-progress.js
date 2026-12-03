import { select, element, detail, api, feedback, seconds, elapsedTime } from './run-ui.js'

const runId = location.pathname.split('/').at(-1)
const endpoint = `/api/runs/${encodeURIComponent(runId)}`
const questions = new Map()
let initialized = false
let timer
let fetching = false
let acting = false
const updateText = (node, text) => {
    if (node.textContent !== text) node.textContent = text
}
const makeQuestion = (record, evidence) => {
    const original = evidence.snapshot.definition.questions[record.questionId]
    const card = element('article', undefined, 'question')
    const heading = element('div', undefined, 'section-heading')
    const outcome = element('span', 'Unanswered', 'type-badge')
    heading.append(element('h3', record.questionId || '(empty ID)'), outcome)
    const answer = element('pre')
    const grading = detail('Grading details')
    const attempts = detail('Exact request and response evidence')
    const prepared = detail('Prepared question and scoring')
    const item = evidence.plan.questions.find(({ questionId }) => questionId === record.questionId)
    prepared.content.textContent = JSON.stringify(
        {
            question: original.question,
            instructions: original.instructions,
            resources: (original.resources ?? []).map(
                (id) => evidence.snapshot.definition.resources[id]
            ),
            choices: item.choices,
            scoring: item.scoring,
            answerKey: original.answer
        },
        null,
        2
    )
    card.append(
        heading,
        element('p', original.question),
        element('h4', 'Raw answer'),
        answer,
        grading.node,
        attempts.node,
        prepared.node
    )
    select('run-questions').append(card)
    return { outcome, answer, grading: grading.content, attempts: attempts.content }
}
const replyText = (value, missing, empty) => {
    if (value === null) return missing
    return value === '' ? empty : value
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
                    scope: plan.scope,
                    selection: plan.selection,
                    plannedQuestions: plan.questions.length
                },
                administration: {
                    conversation: plan.conversation,
                    questionOrder: plan.questionOrder,
                    choiceOrder: plan.choiceOrder,
                    allowSkip: plan.allowSkip,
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
    select('run-state').textContent = history.status[0].toUpperCase() + history.status.slice(1)
    let saveStatus = 'Not saved yet.'
    if (history.savedAt) saveStatus = 'Checkpoint saved.'
    if (history.fullySaved) saveStatus = 'Results saved.'
    if (history.saving) saveStatus = 'Saving…'
    select('save-state').textContent = history.error ?? saveStatus
    select('save-state').classList.toggle('error-text', history.error !== null)
    select('download-run').href = `${endpoint}/download`
    select('delete-run').hidden = !history.deletable
    select('recovery-note').hidden = history.recovery === null
    select('recovery-note').textContent = history.recovery
        ? `Interruption detected ${new Date(history.recovery.detectedAt).toLocaleString()}. Showing the last checkpoint; later activity is unknown. This run cannot resume.`
        : ''
    select('start-run').hidden = !pending
    select('start-note').hidden = !pending
    select('cancel-run').hidden = !(pending || running)
    select('run-progress-status').hidden = !(pending || running || history.settling)
    select('active-run-note').hidden = !(pending || running || history.settling)
    const graded = summary.counts.planned - summary.counts.unanswered
    select('progress').max = summary.counts.planned
    select('progress').value = graded
    select('progress-text').textContent =
        `${graded} of ${summary.counts.planned} questions graded${active ? ` · ${active.phase}${active.questionId === null ? '' : `: ${active.questionId}`}` : ''}`
    const score = summary.points.finalScore ?? summary.points.accumulated
    const percentage =
        summary.points.allCorrect === 0 ? NaN : (score / summary.points.allCorrect) * 100
    const percentageText = Number.isFinite(percentage)
        ? `${percentage.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`
        : 'percentage unavailable'
    select('points').textContent = `${score}/${summary.points.allCorrect}`
    select('points-label').textContent =
        `${summary.points.partial ? 'Partial score' : 'Final score'} (${percentageText})`
    select('correct').textContent = String(summary.counts.correct)
    select('incorrect').textContent = String(summary.counts.incorrect)
    select('skipped').textContent = String(summary.counts.skipped)
    select('remaining').textContent = String(summary.counts.unanswered)
    select('elapsed').textContent = elapsedTime(summary.timing.elapsedMs)
    select('elapsed').title = seconds(summary.timing.elapsedMs)
    renderTermination(run)
    const tokenNotes = []
    const tokenCoverage = []
    for (const [id, label, metric] of [
        ['input-tokens', 'Input', summary.usage.inputTokens],
        ['output-tokens', 'Output', summary.usage.outputTokens]
    ]) {
        select(id).textContent =
            metric.knownTotal === null ? 'Unavailable' : metric.knownTotal.toLocaleString()
        tokenCoverage.push(
            `${label}: ${metric.reportedAttempts}/${metric.attemptedRequests} requests reported.`
        )
        if (metric.attemptedRequests > 0 && !metric.complete)
            tokenNotes.push(
                metric.knownTotal === null
                    ? `${label} token total unavailable.`
                    : `Partial ${label.toLowerCase()} token total; some requests have no reported count.`
            )
    }
    select('token-note').textContent = tokenNotes.join(' ')
    select('token-note').hidden = tokenNotes.length === 0
    select('token-coverage').textContent = tokenCoverage.join(' ')
    select('timing-detail').textContent =
        `Elapsed time: ${seconds(summary.timing.elapsedMs)} | ${summary.timing.measuredAttempts}/${summary.timing.attemptedRequests} requests timed · Median request time: ${seconds(summary.timing.medianRequestDurationMs)}`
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
    for (const record of run.questions) {
        if (!questions.has(record.questionId))
            questions.set(record.questionId, makeQuestion(record, evidence))
        const card = questions.get(record.questionId)
        updateText(
            card.outcome,
            record.outcome === null ? 'Unanswered' : `${record.outcome} · ${record.points} points`
        )
        updateText(
            card.answer,
            replyText(record.rawAnswer, 'No answer received.', '(Empty response.)')
        )
        updateText(
            card.grading,
            record.grading === null ? 'No grade recorded.' : JSON.stringify(record.grading, null, 2)
        )
        updateText(
            card.attempts,
            record.attempts.length
                ? JSON.stringify(record.attempts, null, 2)
                : 'No settled request attempt.'
        )
    }
    select('feedback').hidden = true
    select('refresh-controls').hidden = true
    return !history.readOnly && (running || history.settling || history.saving)
}
const reportIssue = (message) => {
    feedback(message, true)
    select('feedback').hidden = false
    select('refresh-controls').hidden = false
}
const refresh = async () => {
    if (fetching) return
    clearTimeout(timer)
    fetching = true
    try {
        const repeat = render(await api(endpoint))
        if (repeat) timer = setTimeout(refresh, 750)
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
        await api(`${endpoint}/${name}`, {})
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
select('delete-run').addEventListener('click', async () => {
    if (
        !window.confirm(
            `Delete “${select('page-title').textContent}” (${runId}) from local history? There is no undo. Downloaded copies are unaffected.`
        )
    )
        return
    select('delete-run').disabled = true
    try {
        await api(`${endpoint}/delete`, {})
        location.assign('/results')
    } catch (error) {
        reportIssue(`Deletion failed. ${error.message}`)
    } finally {
        select('delete-run').disabled = false
    }
})
window.addEventListener('pagehide', () => clearTimeout(timer))
window.addEventListener('pageshow', refresh)
