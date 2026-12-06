import { select, element, api, gradedCount, statusLabel } from './run-ui.js'
import { enableComparisonDrag } from './comparison-drag.js'

const eligible = (run) =>
    ['completed', 'failed', 'cancelled', 'interrupted'].includes(run.status) &&
    !run.history.saving &&
    !run.history.settling
const examinationKey = ({ examination }) =>
    JSON.stringify([examination.id, examination.version, examination.formatVersion])
const runInfo = (run) => {
    const info = element('span', undefined, 'comparison-pick-info')
    const timestamp =
        run.startedAt === null ? 'Not started' : new Date(run.startedAt).toLocaleString()
    const score = run.points.finalScore ?? run.points.accumulated
    const mode = run.conversation === 'shared' ? 'Shared context' : 'Independent'
    info.append(
        element('strong', run.model),
        element(
            'span',
            `${score}/${run.points.allCorrect} · ${run.counts.planned} questions · ${mode}`,
            'muted'
        ),
        element(
            'span',
            `${timestamp} · ${statusLabel(run.status, run.counts)} · ${gradedCount(run.counts)}/${run.counts.planned} graded · ${run.counts.errored ?? 0} errors`,
            'muted'
        )
    )
    return info
}

export const loadComparisonSelection = async () => {
    select('comparison-heading').textContent = 'Choose runs to compare'
    select('choose-comparison-runs').hidden = true
    const { runs, unreadable } = await api('/api/runs')
    let selected = []
    const checkboxes = new Map()
    const sorted = [...runs].sort(
        (left, right) =>
            (Date.parse(right.startedAt ?? '') || 0) - (Date.parse(left.startedAt ?? '') || 0) ||
            left.runId.localeCompare(right.runId)
    )
    const exams = new Map()
    for (const run of sorted) {
        const key = examinationKey(run)
        if (!exams.has(key)) exams.set(key, { title: run.title, ...run.examination, runs: [] })
        exams.get(key).runs.push(run)
    }
    const titleCounts = new Map()
    for (const { title } of exams.values())
        titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1)
    const selector = select('comparison-examination')
    selector.replaceChildren(
        ...[...exams.entries()]
            .sort(
                ([a, left], [b, right]) =>
                    left.title.localeCompare(right.title) || a.localeCompare(b)
            )
            .map(([key, exam]) => {
                const label =
                    titleCounts.get(exam.title) > 1 ? `${exam.title} · ${exam.version}` : exam.title
                const option = element('option', label)
                option.value = key
                return option
            })
    )
    selector.disabled = exams.size === 0
    if (exams.size === 0) selector.append(element('option', 'No recorded examinations'))

    const update = (focusId) => {
        select('compare-selected').textContent = `Compare selected (${selected.length})`
        select('compare-selected').disabled = selected.length < 2
        select('comparison-order-empty').hidden = selected.length > 0
        for (const [id, checkbox] of checkboxes)
            checkbox.checked = selected.some((run) => run.runId === id)
        let focusTarget
        select('comparison-order').replaceChildren(
            ...selected.map((run, index) => {
                const item = element('li', undefined, 'comparison-order-item')
                const header = element('div', undefined, 'comparison-order-header')
                const handle = element('button', `⠿ Run ${index + 1}`, 'comparison-drag-handle')
                handle.type = 'button'
                handle.setAttribute('aria-label', `Reorder Run ${index + 1}, ${run.model}`)
                handle.setAttribute('aria-describedby', 'comparison-order-help')
                const remove = element('button', '×', 'comparison-order-remove')
                remove.type = 'button'
                remove.setAttribute('aria-label', `Remove Run ${index + 1}, ${run.model}`)
                remove.addEventListener('click', () => {
                    selected.splice(index, 1)
                    update()
                    checkboxes.get(run.runId)?.focus()
                    select('comparison-order-status').textContent = `${run.model} removed.`
                })
                enableComparisonDrag(handle, item, (destination) => {
                    selected.splice(index, 1)
                    selected.splice(destination, 0, run)
                    update(run.runId)
                    select('comparison-order-status').textContent =
                        `${run.model} is now Run ${destination + 1}.`
                })
                if (run.runId === focusId) focusTarget = handle
                header.append(handle, remove)
                item.append(header, runInfo(run))
                return item
            })
        )
        focusTarget?.focus()
    }
    const showExamination = () => {
        selected = []
        checkboxes.clear()
        select('comparison-order-status').textContent = ''
        const available = exams.get(selector.value)?.runs ?? []
        select('comparison-run-list').replaceChildren(
            ...available.map((run) => {
                const row = element('label', undefined, 'comparison-pick')
                const checkbox = element('input')
                checkbox.type = 'checkbox'
                checkbox.disabled = !eligible(run)
                checkbox.setAttribute('aria-label', `Select ${run.model}, run ${run.runId}`)
                checkboxes.set(run.runId, checkbox)
                checkbox.addEventListener('change', () => {
                    if (checkbox.checked) selected.push(run)
                    else selected = selected.filter(({ runId }) => runId !== run.runId)
                    update()
                })
                const info = runInfo(run)
                if (!eligible(run))
                    info.append(element('span', 'Available after this run settles.', 'muted'))
                row.append(checkbox, info)
                return row
            })
        )
        const count = available.filter(eligible).length
        let note = 'Select runs, then arrange their comparison order below.'
        if (count < 2)
            note = `This examination has ${count} settled ${count === 1 ? 'run' : 'runs'}. At least two are needed to compare.`
        if (exams.size === 0) note = 'Run an examination to make it available here.'
        select('comparison-selection-note').textContent = note
        update()
    }
    selector.addEventListener('change', showExamination)
    showExamination()
    select('comparison-unreadable').hidden = unreadable.length === 0
    select('comparison-unreadable').textContent =
        `${unreadable.length} saved files could not be loaded. See Run history for details.`
    select('compare-selected').addEventListener('click', () => {
        if (selected.length < 2) return
        const query = new URLSearchParams()
        for (const { runId } of selected) query.append('run', runId)
        location.assign(`/results/compare?${query}`)
    })
    select('comparison-selection').hidden = false
    select('feedback').hidden = true
}
