import { element } from './run-ui.js'

export const renderAttribution = (container, metadata) => {
    const references = metadata.references ?? []
    container.replaceChildren()
    container.hidden = !metadata.author && references.length === 0
    if (container.hidden) return
    const credits = element('details', undefined, 'source-credits')
    credits.append(element('summary', 'Sources and licenses'))
    if (metadata.author) credits.append(element('p', metadata.author))
    for (const reference of references) {
        const entry = element('div', undefined, 'source-credit')
        const title = element('p')
        let url
        try {
            const parsed = new URL(reference.url)
            if (
                ['http:', 'https:'].includes(parsed.protocol) &&
                !parsed.username &&
                !parsed.password
            )
                url = parsed.href
        } catch {
            // Historical or imported metadata may not contain a usable link.
        }
        if (url) {
            const link = element('a', reference.title)
            link.href = url
            link.target = '_blank'
            link.rel = 'noopener noreferrer'
            title.append(link)
        } else title.textContent = reference.title
        entry.append(title)
        if (reference.note) entry.append(element('p', reference.note))
        credits.append(entry)
    }
    container.append(credits)
}
