export const select = (id) => document.getElementById(id)
export const gradedCount = (counts) => counts.correct + counts.incorrect + counts.skipped
export const scoreLabel = (points, counts) => {
    if (counts.errored) return 'Points earned; incomplete grading'
    return points.finalScore === null ? 'Partial score' : 'Final score'
}
export const statusLabel = (status, counts) =>
    status === 'completed' && counts.errored
        ? 'Completed with errors'
        : status[0].toUpperCase() + status.slice(1)
export const levelLabel = (level) =>
    ({
        elementary: 'Elementary',
        secondary: 'Secondary',
        undergraduate: 'Undergraduate',
        postgraduate: 'Postgraduate'
    })[level] ?? 'Unavailable'
export const element = (tag, text, className) => {
    const node = document.createElement(tag)
    if (text !== undefined) node.textContent = text
    if (className) node.className = className
    return node
}
export const detail = (title) => {
    const node = element('details')
    const content = element('pre')
    node.append(element('summary', title), content)
    return { node, content }
}
export const api = async (path, body) => {
    const options =
        body === undefined
            ? {}
            : {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', 'X-Open-Yardstick': '1' },
                  body: JSON.stringify(body)
              }
    const response = await fetch(path, { ...options, cache: 'no-store' })
    const result = await response.json()
    if (!response.ok)
        throw new Error(
            result.error ?? result.errors?.[0]?.message ?? 'The request could not be completed.'
        )
    return result
}
export const seconds = (ms) => (ms === null ? 'Unavailable' : `${(ms / 1000).toFixed(2)} s`)
export const elapsedTime = (ms) => {
    if (ms === null || ms < 60000) return seconds(ms)
    const totalSeconds = Math.floor(ms / 1000)
    if (totalSeconds < 3600) return `${Math.floor(totalSeconds / 60)}m ${totalSeconds % 60}s`
    return `${Math.floor(totalSeconds / 3600)}h ${Math.floor((totalSeconds % 3600) / 60)}m`
}
export const feedback = (message, invalid = false) => {
    select('feedback').classList.toggle('invalid', invalid)
    select('status').textContent = message
}
