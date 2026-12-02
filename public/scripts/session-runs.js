import { select, element, api, feedback } from './run-ui.js'
const refresh = async () => {
    select('refresh-runs').disabled = true
    try {
        const { runs, directory, unreadable } = await api('/api/runs')
        select('history-location').textContent = `Saved on the server in: ${directory}`
        select('unreadable-runs').replaceChildren(
            ...unreadable.map((entry) => element('p', `${entry.filename}: ${entry.error}`))
        )
        select('session-runs').replaceChildren()
        for (const run of runs) {
            const card = element('article', undefined, 'question')
            const link = element('a', run.title, 'route-link')
            link.href = `/runs/${encodeURIComponent(run.runId)}`
            const heading = element('h3')
            heading.append(link)
            card.append(
                heading,
                element('p', `Requested model: ${run.model} · ${run.status}`),
                element(
                    'p',
                    `${run.counts.correct}/${run.counts.planned} correct · ${run.points.finalScore === null ? `${run.points.accumulated} partial points; no final score` : `${run.points.finalScore} final points`}`
                )
            )
            card.append(
                element(
                    'p',
                    run.history.error ??
                        (run.history.savedAt
                            ? `Saved through ${run.history.savedQuestions} graded questions${run.history.fullySaved ? ' · Final evidence saved' : ' · Partial checkpoint'}`
                            : 'Not saved yet'),
                    run.history.error ? 'error-text' : 'muted'
                )
            )
            select('session-runs').append(card)
        }
        feedback(
            runs.length
                ? `${runs.length} runs in local history and this session.`
                : 'No runs yet. Set up an examination to get started.'
        )
    } catch (error) {
        feedback(error.message, true)
    } finally {
        select('refresh-runs').disabled = false
    }
}
select('refresh-runs').addEventListener('click', refresh)
window.addEventListener('pageshow', refresh)
