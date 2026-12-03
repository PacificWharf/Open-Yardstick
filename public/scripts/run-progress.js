import { select, element, detail, api, feedback, seconds, tokens } from './run-ui.js'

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
    select('model-identity').textContent =
        `Requested model: ${configuration.model}. Server-reported models: ${models.join(', ') || 'Unavailable'}. Reported on ${reported.length}/${settledAttempts.length} settled requests.${mismatch ? ' Model names differ; check server aliases or the loaded model. Grades are unchanged.' : ''} Server-reported names are not independently verified.`
    select('model-identity').classList.toggle('error-text', mismatch)
    if (!initialized) {
        select('page-title').textContent = evidence.snapshot.definition.metadata.title
        select('page-description').textContent =
            `${evidence.snapshot.id} · Version ${evidence.snapshot.version} · ${configuration.model}`
        select('destination').textContent = `Endpoint: ${configuration.url}`
        select('conditions').textContent =
            `${plan.conversation === 'shared' ? 'Shared conversation' : 'Independent questions'} · ${plan.questionOrder} question order · ${plan.choiceOrder} choices · SKIP ${plan.allowSkip ? 'enabled' : 'disabled'}`
        const plannedRequests = plan.questions.length
        select('request-plan').textContent =
            `${plan.questions.length} questions · ${plannedRequests} requests planned · ${configuration.requestTimeoutMs / 1000} s timeout per request · No retries`
        select('scope').textContent = plan.scope === 'full' ? 'Full examination' : 'Selected subset'
        const config = detail('Recorded configuration')
        config.content.textContent = JSON.stringify(configuration, null, 2)
        select('configuration').append(config.node)
        initialized = true
    }
    select('run-content').hidden = false
    select('run-state').textContent = history.status[0].toUpperCase() + history.status.slice(1)
    const interval = history.savePolicy.checkpointEveryQuestions
    select('save-policy').textContent =
        interval === null
            ? 'Save at end. Unsaved progress is lost if the server stops.'
            : `Save every ${interval} graded questions and at the end. Only the last successful checkpoint survives an interruption.`
    let savedMessage = 'No saved record yet.'
    if (history.savedAt)
        savedMessage = `Saved ${history.savedQuestions} graded questions at ${new Date(history.savedAt).toLocaleString()}.${history.fullySaved ? ' Final evidence saved.' : ' Partial checkpoint.'}`
    if (history.saving) savedMessage = 'Saving…'
    select('save-state').textContent = history.error ?? savedMessage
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
    const graded = summary.counts.planned - summary.counts.unanswered
    select('progress').max = summary.counts.planned
    select('progress').value = graded
    select('progress-text').textContent =
        `${graded} of ${summary.counts.planned} questions graded${active ? ` · ${active.phase}${active.questionId === null ? '' : `: ${active.questionId}`}` : ''}`
    select('points').textContent =
        summary.points.finalScore === null
            ? String(summary.points.accumulated)
            : String(summary.points.finalScore)
    select('points-label').textContent = summary.points.partial
        ? 'Partial points · no final score'
        : 'Final points'
    select('all-correct').textContent = `${summary.points.allCorrect} all-correct points`
    select('correct').textContent = `${summary.counts.correct} / ${summary.counts.planned}`
    select('elapsed').textContent = seconds(summary.timing.elapsedMs)
    select('counts').textContent =
        `${summary.counts.correct} correct · ${summary.counts.incorrect} incorrect · ${summary.counts.skipped} skipped · ${summary.counts.unanswered} unanswered`
    renderTermination(run)
    select('measurement-rows').replaceChildren()
    for (const [label, metrics] of [
        ['Total', summary],
        ['Questions', summary.requestPhases.question]
    ]) {
        const row = element('tr')
        row.append(
            element('th', label),
            element('td', tokens(metrics.usage.inputTokens)),
            element('td', tokens(metrics.usage.outputTokens)),
            element('td', seconds(metrics.timing.requestDurationSumMs))
        )
        select('measurement-rows').append(row)
    }
    select('timing-detail').textContent =
        `${summary.timing.measuredAttempts}/${summary.timing.attemptedRequests} requests timed · Median request time: ${seconds(summary.timing.medianRequestDurationMs)}`
    const notes = [...evidence.annotations.map(({ message }) => message)]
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
    let message = `Run ${history.status}.`
    if (pending) message = 'Ready for review. No model requests have been sent.'
    else if (running) message = 'Run in progress. This page updates automatically.'
    else if (history.settling) message = 'Run stopped. Waiting for cleanup and saving.'
    feedback(message, run.status === 'failed')
    return !history.readOnly && (running || history.settling || history.saving)
}
const refresh = async () => {
    if (fetching) return
    clearTimeout(timer)
    fetching = true
    try {
        const repeat = render(await api(endpoint))
        if (repeat) timer = setTimeout(refresh, 750)
    } catch (error) {
        feedback(
            `${error.message} Use Refresh to check again. A connection problem does not cancel a run.`,
            true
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
        feedback(
            `${error.message} Use Refresh to check the current state before trying again.`,
            true
        )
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
        feedback(`Deletion failed. ${error.message}`, true)
    } finally {
        select('delete-run').disabled = false
    }
})
window.addEventListener('pagehide', () => clearTimeout(timer))
window.addEventListener('pageshow', refresh)
