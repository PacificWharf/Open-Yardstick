import { select, element, api } from './run-ui.js'

export const loadComparisonSelection = async () => {
    select('comparison-heading').textContent = 'Choose runs to compare'
    select('choose-comparison-runs').hidden = true
    const { runs, unreadable } = await api('/api/runs')
    const selected = new Set()
    const eligible = (run) =>
        ['completed', 'failed', 'cancelled', 'interrupted'].includes(run.status) &&
        !run.history.saving &&
        !run.history.settling
    const update = () => {
        select('compare-selected').textContent = `Compare selected (${selected.size})`
        select('compare-selected').disabled = selected.size < 2
    }
    const sorted = [...runs].sort(
        (left, right) =>
            (Date.parse(right.startedAt ?? '') || 0) - (Date.parse(left.startedAt ?? '') || 0) ||
            left.runId.localeCompare(right.runId)
    )
    select('comparison-run-list').replaceChildren(
        ...sorted.map((run) => {
            const row = element('label', undefined, 'comparison-pick')
            const checkbox = element('input')
            checkbox.type = 'checkbox'
            checkbox.disabled = !eligible(run)
            checkbox.setAttribute('aria-label', `Select ${run.model}, run ${run.runId}`)
            checkbox.addEventListener('change', () => {
                if (checkbox.checked) selected.add(run.runId)
                else selected.delete(run.runId)
                update()
            })
            const info = element('span', undefined, 'comparison-pick-info')
            info.append(element('strong', run.model), element('span', run.title))
            const timestamp =
                run.startedAt === null ? 'Not started' : new Date(run.startedAt).toLocaleString()
            const score = run.points.finalScore ?? run.points.accumulated
            const mode = run.conversation === 'shared' ? 'Shared context' : 'Independent'
            info.append(
                element(
                    'span',
                    `${score}/${run.points.allCorrect} · ${run.counts.planned} questions · ${mode}`,
                    'muted'
                ),
                element('span', `${timestamp} · ${run.status}`, 'muted')
            )
            if (!eligible(run))
                info.append(element('span', 'Available after this run settles.', 'muted'))
            row.append(checkbox, info)
            return row
        })
    )
    const count = runs.filter(eligible).length
    select('comparison-selection-note').textContent =
        count < 2
            ? 'At least two settled runs are needed. Finish more runs, then reload this page.'
            : 'Runs appear in the comparison in the order you select them.'
    select('comparison-unreadable').hidden = unreadable.length === 0
    select('comparison-unreadable').textContent =
        `${unreadable.length} saved files could not be loaded. See Run history for details.`
    select('compare-selected').addEventListener('click', () => {
        if (selected.size < 2) return
        const query = new URLSearchParams()
        for (const id of selected) query.append('run', id)
        location.assign(`/results/compare?${query}`)
    })
    update()
    select('comparison-selection').hidden = false
    select('feedback').hidden = true
}
