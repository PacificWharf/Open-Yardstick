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
import { loadComparisonSelection } from './comparison-selection.js'
import { renderAttribution } from './attribution.js'
import { appendReferenceLinks } from './question-references.js'

const states = {
    errored: { symbol: '!', label: 'Errored (not graded)' },
    correct: { symbol: '✓', label: 'Correct' },
    incorrect: { symbol: '×', label: 'Incorrect' },
    skipped: { symbol: '○', label: 'Skipped' },
    omitted: { symbol: '', label: 'No result' },
    ungraded: { symbol: '', label: 'No result' }
}
const runLink = (run, text) => {
    const link = element('a', text)
    link.href = `/runs/${encodeURIComponent(run.runId)}`
    return link
}
const tokenText = (metric) => {
    if (metric.knownTotal === null) return 'Unavailable'
    return `${metric.knownTotal.toLocaleString()}${metric.complete ? '' : ' (partial)'}`
}
const overview = (run, index) => {
    const card = element('section', undefined, 'comparison-run')
    const title = element('h2')
    title.append(runLink(run, `Run ${index + 1}`))
    const { points, counts, timing, usage } = run.summary
    card.append(
        title,
        element('p', run.configuration.model, 'comparison-model'),
        element(
            'p',
            run.startedAt === null ? 'Not started' : new Date(run.startedAt).toLocaleString(),
            'muted'
        ),
        element(
            'strong',
            `${points.finalScore ?? points.accumulated}/${points.allCorrect}`,
            'comparison-score'
        ),
        element(
            'p',
            `${scoreLabel(points, counts)} · ${gradedCount(counts)}/${counts.planned} graded · ${counts.errored ?? 0} errors · ${statusLabel(run.status, counts)}`
        ),
        element(
            'p',
            `${run.conditions.conversation === 'shared' ? 'Shared context' : 'Independent'} · SKIP ${run.conditions.allowSkip ? 'enabled' : 'disabled'}`
        ),
        element('p', `Elapsed time: ${elapsedTime(timing.elapsedMs)}`, 'muted'),
        element(
            'p',
            `Input tokens: ${tokenText(usage.inputTokens)} · Output tokens: ${tokenText(usage.outputTokens)}`,
            'muted'
        )
    )
    if (run.history.error) card.append(element('p', run.history.error, 'error-text'))
    if (run.history.recovery)
        card.append(element('p', 'Recovered checkpoint; later activity is unknown.', 'error-text'))
    for (const { message } of run.annotations) card.append(element('p', message, 'error-text'))
    if (!run.publicationSuitable)
        card.append(
            element(
                'p',
                'Response evidence was redacted; this record is incomplete for publication.',
                'error-text'
            )
        )
    return card
}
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
const choiceResponse = (cell, labels) => {
    const raw = cell.rawAnswer ?? ''
    if (!['correct', 'incorrect', 'skipped'].includes(cell.state)) return raw
    const tentative = cell.state === 'skipped'
    if (!tentative && cell.grading?.rule !== 'choice') return raw
    const input = tentative ? cell.grading?.tentative?.input : cell.gradingInput
    const chosen = cell.choices.find(({ label }) => label === input?.toUpperCase())
    if (!chosen) return raw
    const label = labels.get(chosen.text)
    if (!label) return raw
    return tentative ? `SKIP (${label})` : label
}
const questionDetails = (row, comparison) => {
    const original = comparison.examination.definition.questions[row.questionId]
    const content = element('div', undefined, 'comparison-question-details')
    appendReferenceLinks(
        content,
        original,
        comparison.examination.definition,
        comparison.examination.resources
    )
    content.append(element('p', original.question, 'review-question'))
    if (original.instructions)
        content.append(element('p', original.instructions, 'review-instructions'))
    const multipleChoice = original.answer.type === 'choice'
    const labels = new Map()
    if (multipleChoice) {
        const options = element('ol', undefined, 'comparison-options')
        for (const [index, text] of original.choices.entries()) {
            const label = choiceLabel(index)
            labels.set(text, label)
            options.append(element('li', `${label}. ${text}`))
        }
        content.append(options)
    }
    const answer = multipleChoice ? labels.get(original.answer.value) : original.answer.value
    content.append(
        element(
            'p',
            `${original.answer.type === 'pattern' ? 'Accepted pattern' : 'Correct answer'}: ${answer}`,
            'comparison-answer'
        )
    )
    for (const [index, cell] of row.cells.entries()) {
        const response = element('p', `Run ${index + 1}: `, 'comparison-response')
        let text = multipleChoice ? choiceResponse(cell, labels) : (cell.rawAnswer ?? '')
        if (cell.state === 'errored')
            text = 'Request error; not graded. See the run for request evidence.'
        response.append(element('span', text, `comparison-${cell.state}`))
        content.append(response)
    }
    return content
}
const renderCategories = (comparison) => {
    const columns = element('tr')
    const category = element('th', 'Category')
    category.scope = 'col'
    columns.append(category)
    for (const [index, run] of comparison.runs.entries()) {
        const heading = element('th')
        heading.scope = 'col'
        heading.append(runLink(run, `Run ${index + 1}`))
        columns.append(heading)
    }
    select('comparison-category-columns').replaceChildren(columns)
    select('comparison-category-rows').replaceChildren(
        ...comparison.groups.map((group) => {
            const row = element('tr')
            const heading = element('th', group.name)
            heading.scope = 'row'
            row.append(heading)
            for (const [index, { correct, graded }] of group.summaries.entries()) {
                const cell = element('td')
                const ratio = element('span')
                ratio.setAttribute('aria-hidden', 'true')
                if (graded === 0) {
                    ratio.textContent = '—'
                    ratio.className = 'muted'
                } else {
                    ratio.textContent = `${correct}/${graded}`
                    ratio.className =
                        correct === graded ? 'comparison-correct' : 'comparison-incorrect'
                }
                cell.append(
                    ratio,
                    element(
                        'span',
                        graded === 0
                            ? 'No graded results'
                            : `${correct} correct out of ${graded} graded questions`,
                        'sr-only'
                    )
                )
                const errors = group.questions.filter(
                    ({ cells }) => cells[index].state === 'errored'
                ).length
                if (errors)
                    cell.append(element('span', ` (${errors} errors)`, 'comparison-errored'))
                row.append(cell)
            }
            return row
        })
    )
}
const render = (comparison) => {
    renderAttribution(select('comparison-attribution'), comparison.examination.definition.metadata)
    renderCategories(comparison)
    select('comparison-title').textContent = comparison.examination.definition.metadata.title
    select('comparison-overview').replaceChildren(...comparison.runs.map(overview))
    select('comparison-differences').textContent = comparison.differences.length
        ? `Recorded differences: ${comparison.differences.join(', ')}.`
        : 'Recorded model and administration settings match.'
    const columns = element('tr')
    const questionColumn = element('th', 'Question')
    questionColumn.scope = 'col'
    columns.append(questionColumn)
    for (const [index, run] of comparison.runs.entries()) {
        const th = element('th')
        th.scope = 'col'
        th.append(runLink(run, `Run ${index + 1}`))
        columns.append(th)
    }
    select('comparison-columns').replaceChildren(columns)
    const table = select('comparison-columns').parentElement
    const groups = comparison.groups.map((group, groupIndex) => {
        const body = element('tbody')
        const headingRow = element('tr', undefined, 'comparison-group')
        const heading = element('th')
        heading.colSpan = comparison.runs.length + 1
        heading.scope = 'rowgroup'
        heading.append(element('span', group.name))
        headingRow.append(heading)
        body.append(headingRow)
        const rows = group.questions.map((record, index) => {
            const row = element('tr', undefined, 'comparison-question-row')
            const question = element('th')
            question.scope = 'row'
            const toggle = element(
                'button',
                record.questionId || '(empty ID)',
                'comparison-question-toggle'
            )
            toggle.type = 'button'
            toggle.setAttribute('aria-expanded', 'false')
            const expanded = element('tr', undefined, 'comparison-detail-row')
            expanded.id = `comparison-detail-${groupIndex}-${index}`
            expanded.inert = true
            expanded.setAttribute('aria-hidden', 'true')
            const cell = element('td')
            cell.colSpan = comparison.runs.length + 1
            const disclosure = element('div', undefined, 'comparison-disclosure')
            const inner = element('div', undefined, 'comparison-disclosure-inner')
            disclosure.append(inner)
            cell.append(disclosure)
            expanded.append(cell)
            toggle.setAttribute('aria-controls', expanded.id)
            let populated = false
            let open = false
            row.addEventListener('click', () => {
                if (!populated) {
                    inner.append(questionDetails(record, comparison))
                    populated = true
                }
                open = !open
                disclosure.classList.toggle('is-open', open)
                expanded.inert = !open
                expanded.setAttribute('aria-hidden', String(!open))
                toggle.setAttribute('aria-expanded', String(open))
            })
            question.append(toggle)
            row.append(question)
            for (const entry of record.cells) {
                const td = element('td', undefined, `comparison-outcome comparison-${entry.state}`)
                const symbol = element('span', states[entry.state].symbol)
                symbol.setAttribute('aria-hidden', 'true')
                td.append(symbol, element('span', states[entry.state].label, 'sr-only'))
                row.append(td)
            }
            body.append(row, expanded)
            return { record, row, expanded }
        })
        table.append(body)
        return { body, rows }
    })
    const applyFilter = () => {
        const filter = select('comparison-filter').value
        let total = 0
        for (const group of groups) {
            let visible = 0
            for (const item of group.rows) {
                const { record } = item
                const show =
                    filter === 'all' ||
                    (filter === 'errored' &&
                        record.cells.some(({ state }) => state === 'errored')) ||
                    (filter === 'correct' &&
                        record.graded >= 2 &&
                        record.cells.every(({ state }) =>
                            ['correct', 'omitted', 'ungraded'].includes(state)
                        )) ||
                    (filter === 'incorrect' && record.incorrect > 0) ||
                    (filter === 'always' && record.alwaysIncorrect)
                if (
                    !show &&
                    (item.row.contains(document.activeElement) ||
                        item.expanded.contains(document.activeElement))
                )
                    select('comparison-filter').focus()
                item.row.hidden = !show
                item.expanded.hidden = !show
                if (show) visible += 1
            }
            group.body.hidden = visible === 0
            total += visible
        }
        select('comparison-empty').hidden = total > 0
        select('comparison-grid').hidden = total === 0
    }
    select('comparison-filter').value = 'all'
    select('comparison-filter').addEventListener('change', applyFilter)
    applyFilter()
    select('comparison-content').hidden = false
    select('feedback').hidden = true
}
const load = async () => {
    try {
        const ids = new URLSearchParams(location.search).getAll('run')
        if (ids.length === 0) {
            await loadComparisonSelection()
            return
        }
        if (ids.length < 2) throw new Error('Choose at least two runs to compare.')
        const query = new URLSearchParams()
        for (const id of ids) query.append('run', id)
        render(await api(`/api/runs/compare?${query}`))
    } catch (error) {
        select('choose-comparison-runs').hidden = false
        feedback(`${error.message} Use Choose runs to update the selection.`, true)
    }
}
load()
