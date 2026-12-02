import { select, element, api, feedback } from './run-ui.js'
const refresh = async () => {
    select('refresh-runs').disabled = true
    try {
        const { runs } = await api('/api/runs')
        select('session-runs').replaceChildren()
        for (const run of runs) {
            const card = element('article', undefined, 'question')
            const link = element('a', run.title, 'route-link')
            link.href = `/runs/${encodeURIComponent(run.runId)}`
            const heading = element('h3')
            heading.append(link)
            card.append(
                heading,
                element(
                    'p',
                    `Requested model: ${run.model} · ${run.finalizationFailed ? 'Evidence unavailable' : run.status}`
                ),
                element(
                    'p',
                    `${run.counts.correct}/${run.counts.planned} correct · ${run.points.finalScore === null ? `${run.points.accumulated} partial points; no final score` : `${run.points.finalScore} final points`}`
                )
            )
            select('session-runs').append(card)
        }
        feedback(
            runs.length
                ? `${runs.length} runs in this server session.`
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
