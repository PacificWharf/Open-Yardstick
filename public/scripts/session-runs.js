import { select, element, api, feedback, elapsedTime } from './run-ui.js'

const startedTime = (run) => {
    const timestamp = Date.parse(run.startedAt ?? '')
    return Number.isFinite(timestamp) ? timestamp : null
}
const newestFirst = (left, right) => {
    // Pending runs have no start time yet; keep them available at the top.
    const pendingDifference = Number(right.status === 'pending') - Number(left.status === 'pending')
    if (pendingDifference) return pendingDifference
    return (
        (startedTime(right) ?? -Infinity) - (startedTime(left) ?? -Infinity) ||
        left.runId.localeCompare(right.runId)
    )
}
const makeRun = (run) => {
    const link = element('a', undefined, 'history-run')
    link.href = `/runs/${encodeURIComponent(run.runId)}`
    const heading = element('div', undefined, 'history-run-heading')
    const model = element('h2', run.model, 'history-model')
    const score = element('div', undefined, 'history-score')
    const partial = run.points.finalScore === null
    score.append(
        element(
            'strong',
            `${run.points.finalScore ?? run.points.accumulated}/${run.points.allCorrect}`
        ),
        element('span', partial ? 'Partial score' : 'Final score')
    )
    heading.append(model, score)
    const metadata = []
    if (run.conversation === 'shared') metadata.push('Shared context')
    else if (run.conversation === 'independent') metadata.push('Independent')
    else metadata.push('Mode unavailable')
    metadata.push(run.elapsedMs == null ? 'Time unavailable' : elapsedTime(run.elapsedMs))
    const timestamp = startedTime(run)
    metadata.push(
        timestamp === null
            ? 'Not started'
            : new Date(timestamp).toLocaleString(undefined, {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit'
              })
    )
    const status = run.status[0].toUpperCase() + run.status.slice(1)
    const state = [status]
    if (run.status !== 'completed')
        state.push(`${run.counts.planned - run.counts.unanswered}/${run.counts.planned} graded`)
    if (run.history.error) state.push('Save failed')
    else if (run.history.saving) state.push('Saving...')
    else if (run.history.fullySaved) state.push('Saved')
    else if (run.history.savedAt) state.push(`Checkpoint: ${run.history.savedQuestions} graded`)
    else state.push('Not saved yet')
    const stateClass =
        run.history.error || ['failed', 'interrupted', 'cancelled'].includes(run.status)
            ? 'history-state error-text'
            : 'history-state'
    link.append(
        heading,
        element('p', run.title, 'history-exam'),
        element('p', metadata.join(' \u00b7 '), 'history-meta'),
        element('p', state.join(' \u00b7 '), stateClass)
    )
    if (run.history.error) link.append(element('p', run.history.error, 'error-text'))
    return link
}
const refresh = async () => {
    try {
        const { runs, directory, unreadable } = await api('/api/runs')
        select('history-location').textContent = `Saved on the server in: ${directory}`
        select('unreadable-notice').hidden = unreadable.length === 0
        select('unreadable-summary').textContent =
            `${unreadable.length} ${unreadable.length === 1 ? 'file' : 'files'} couldn't be loaded`
        select('unreadable-runs').replaceChildren(
            ...unreadable.map((entry) => element('p', `${entry.filename}: ${entry.error}`))
        )
        select('session-runs').replaceChildren(...[...runs].sort(newestFirst).map(makeRun))
        select('feedback').hidden = runs.length > 0
        if (!runs.length) feedback('No runs yet. Set up an examination to get started.')
    } catch (error) {
        select('feedback').hidden = false
        feedback(`${error.message} Reload the page to try again.`, true)
    }
}
window.addEventListener('pageshow', refresh)
