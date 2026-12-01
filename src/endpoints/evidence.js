export const sensitiveKey = (key) =>
    /^(authorization|proxyauthorization|apikey|accesstoken|refreshtoken|token|password|secret|credentials|cookie|setcookie|headers)$/i.test(
        key.replaceAll(/[-_]/g, '')
    )

export const containsCredential = (text, apiKey) => {
    if (!apiKey) return false
    const decoded = text.replaceAll(/\\(?:u([0-9a-f]{4})|(["\\/]))/gi, (_match, hex, escaped) =>
        hex === undefined ? escaped : String.fromCharCode(parseInt(hex, 16))
    )
    return [apiKey, JSON.stringify(apiKey).slice(1, -1), encodeURIComponent(apiKey)].some((form) =>
        decoded.includes(form)
    )
}
const pointer = (path, key) => `${path}/${String(key).replaceAll('~', '~0').replaceAll('/', '~1')}`

// Keep raw text exact when safe. If removal is needed, omit it rather than relabel serialized JSON as raw.
export const sanitizeResponse = (bodyText, apiKey) => {
    const redactions = []
    let essentialRedacted = false
    const redact = (path) => {
        redactions.push({
            target: '/attempt/response/bodyText',
            reason: `Credential material removed at ${path}.`,
            createdAt: new Date().toISOString()
        })
        if (
            path.startsWith('/response/providerBody/choices') ||
            path.startsWith('/response/providerBody/usage')
        )
            essentialRedacted = true
    }
    const sanitize = (value, path) => {
        if (typeof value === 'string' && containsCredential(value, apiKey)) {
            redact(path)
            return null
        }
        if (Array.isArray(value))
            return value.map((entry, index) => sanitize(entry, pointer(path, index)))
        if (value !== null && typeof value === 'object') {
            const entries = []
            for (const [key, entry] of Object.entries(value)) {
                if (containsCredential(key, apiKey)) redact(path)
                else if (sensitiveKey(key)) {
                    redact(pointer(path, key))
                    entries.push([key, null])
                } else entries.push([key, sanitize(entry, pointer(path, key))])
            }
            return Object.fromEntries(entries)
        }
        return value
    }
    let payload = null
    let safeBodyText = bodyText
    if (bodyText !== null) {
        try {
            payload = sanitize(JSON.parse(bodyText), '/response/providerBody')
        } catch {
            /* Invalid/partial JSON is classified by the caller. */
        }
        if (redactions.length || containsCredential(bodyText, apiKey)) {
            redact('/response/bodyText')
            safeBodyText = null
        }
    }
    return { bodyText: safeBodyText, payload, redactions, essentialRedacted }
}
