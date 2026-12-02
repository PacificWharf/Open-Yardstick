export const select = (id) => document.getElementById(id)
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
export const tokens = (metric) =>
    `${metric.knownTotal === null ? 'Unavailable' : metric.knownTotal.toLocaleString()} (${metric.reportedAttempts}/${metric.attemptedRequests} requests reported)`
export const feedback = (message, invalid = false) => {
    select('feedback').classList.toggle('invalid', invalid)
    select('status').textContent = message
}
