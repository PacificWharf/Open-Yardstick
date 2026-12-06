import {
    select,
    element,
    api,
    feedback,
    elapsedTime,
    gradedCount,
    statusLabel,
    scoreLabel
} from './run-ui.js'
import { runActions } from './run-actions.js'

let cards = []
const examinationKey = ({ examination }) =>
    JSON.stringify([examination.id, examination.version, examination.formatVersion])
const populateFilter = (id, allLabel, options) => {
    const control = select(id)
    const previous = control.value
    const all = element('option', allLabel)
    all.value = ''
    control.replaceChildren(
        all,
        ...options.map(([value, label]) => {
            const option = element('option', label)
            option.value = value
            return option
        })
    )
    control.value = options.some(([value]) => value === previous) ? previous : ''
}
const populateFilters = (runs) => {
    const exams = new Map()
    for (const run of runs) exams.set(examinationKey(run), { title: run.title, ...run.examination })
    const titleCounts = new Map()
    for (const { title } of exams.values())
        titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1)
    populateFilter(
        'history-examination',
        'All examinations',
        [...exams.entries()]
            .sort(
                ([a, left], [b, right]) =>
                    left.title.localeCompare(right.title) || a.localeCompare(b)
            )
            .map(([key, exam]) => [
                key,
                titleCounts.get(exam.title) > 1 ? `${exam.title} · ${exam.version}` : exam.title
            ])
    )
    populateFilter(
        'history-model',
        'All models',
        [...new Set(runs.map(({ model }) => model))]
            .sort((left, right) => left.localeCompare(right))
            .map((model) => [model, model])
    )
}
const applyFilters = () => {
    const exam = select('history-examination').value
    const model = select('history-model').value
    let visible = 0
    for (const { run, node } of cards) {
        const matches = (!exam || examinationKey(run) === exam) && (!model || run.model === model)
        if (!matches && node.contains(document.activeElement)) select('history-examination').focus()
        node.inert = !matches
        node.hidden = !matches
        if (matches) visible += 1
    }
    select('history-count').textContent = `Showing ${visible} of ${cards.length} runs.`
    select('history-count').hidden = false
    select('feedback').hidden = visible > 0
    if (visible === 0)
        feedback(
            cards.length
                ? 'No runs match these filters.'
                : 'No runs yet. Set up an examination to get started.'
        )
}
for (const id of ['history-examination', 'history-model'])
    select(id).addEventListener('change', applyFilters)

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
    const card = element('article', undefined, 'history-run')
    const link = element('a', undefined, 'history-run-link')
    link.href = `/runs/${encodeURIComponent(run.runId)}`
    const heading = element('div', undefined, 'history-run-heading')
    const model = element('h2', run.model, 'history-model')
    const score = element('div', undefined, 'history-score')
    score.append(
        element(
            'strong',
            `${run.points.finalScore ?? run.points.accumulated}/${run.points.allCorrect}`
        ),
        element('span', scoreLabel(run.points, run.counts))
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
    const status = statusLabel(run.status, run.counts)
    const state = [status]
    if (run.status !== 'completed' || run.counts.errored)
        state.push(`${gradedCount(run.counts)}/${run.counts.planned} graded`)
    if (run.counts.errored) state.push(`${run.counts.errored} errors`)
    if (run.history.error) state.push('Save failed')
    else if (run.history.saving) state.push('Saving...')
    else if (run.history.fullySaved) state.push('Saved')
    else if (run.history.savedAt) state.push(`Checkpoint: ${run.history.savedQuestions} processed`)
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
    const menu = runActions(
        () => run,
        () => {
            card.inert = true
            card.hidden = true
            cards = cards.filter(({ run: entry }) => entry.runId !== run.runId)
            populateFilters(cards.map(({ run: entry }) => entry))
            select('history-filters').disabled = cards.length === 0
            applyFilters()
            select('page-title').focus()
        }
    )
    menu.hidden = !run.history.deletable || ['pending', 'running'].includes(run.status)
    card.append(link, menu)
    return card
}
const refresh = async () => {
    select('history-filters').disabled = true
    try {
        const { runs, directory, unreadable } = await api('/api/runs')
        select('history-location').textContent = `Saved on the server in: ${directory}`
        select('unreadable-notice').hidden = unreadable.length === 0
        select('unreadable-summary').textContent =
            `${unreadable.length} ${unreadable.length === 1 ? 'file' : 'files'} couldn't be loaded`
        select('unreadable-runs').replaceChildren(
            ...unreadable.map((entry) => element('p', `${entry.filename}: ${entry.error}`))
        )
        populateFilters(runs)
        cards = [...runs].sort(newestFirst).map((run) => ({ run, node: makeRun(run) }))
        select('session-runs').replaceChildren(...cards.map(({ node }) => node))
        select('history-filters').hidden = false
        select('history-filters').disabled = runs.length === 0
        applyFilters()
    } catch (error) {
        select('feedback').hidden = false
        feedback(`${error.message} Reload the page to try again.`, true)
    }
}
window.addEventListener('pageshow', refresh)
