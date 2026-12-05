import { element } from './run-ui.js'

let referenceDialog

const getDialog = () => {
    if (referenceDialog) return referenceDialog
    const dialog = element('dialog', undefined, 'reference-dialog')
    dialog.id = 'question-reference-dialog'
    const header = element('div', undefined, 'reference-dialog-header')
    const heading = element('h2')
    heading.id = 'question-reference-heading'
    dialog.setAttribute('aria-labelledby', heading.id)
    const close = element('button', 'Close')
    close.type = 'button'
    close.autofocus = true
    let closing = false
    const dismiss = async () => {
        if (closing) return
        closing = true
        dialog.classList.remove('is-visible')
        await Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished))
        dialog.close()
        closing = false
    }
    close.addEventListener('click', dismiss)
    dialog.addEventListener('cancel', (event) => {
        event.preventDefault()
        dismiss()
    })
    const content = element('div', undefined, 'reference-dialog-content review-resource')
    content.tabIndex = 0
    header.append(heading, close)
    dialog.append(header, content)
    dialog.addEventListener('close', () => {
        dialog.classList.remove('is-visible')
        content.textContent = ''
    })
    document.body.append(dialog)
    referenceDialog = { dialog, heading, content }
    return referenceDialog
}

export const appendReferenceLinks = (container, question, definition, resources) => {
    if (!question.resources?.length) return
    const links = element('div', undefined, 'question-reference-links')
    for (const [index, id] of question.resources.entries()) {
        const resource = definition.resources[id]
        const label = resource.type === 'image' ? `Figure ${id}` : `Reference ${index + 1}`
        const link = element('button', label, 'question-reference-link')
        link.type = 'button'
        link.setAttribute('aria-haspopup', 'dialog')
        link.addEventListener('click', () => {
            const { dialog, heading, content } = getDialog()
            heading.textContent = label
            content.replaceChildren()
            if (resource.type === 'image') {
                const entry = resources?.manifest?.[id]
                const blob = resources?.blobs?.[entry?.sha256]
                if (blob) {
                    const image = element('img', undefined, 'resource-image')
                    image.alt = `Figure ${id}`
                    image.src = `data:${blob.mediaType};base64,${blob.base64}`
                    image.title = 'Click to toggle original size'
                    image.tabIndex = 0
                    const toggle = () => image.classList.toggle('original-size')
                    image.addEventListener('click', toggle)
                    image.addEventListener('keydown', (event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            toggle()
                        }
                    })
                    content.append(image)
                } else content.textContent = 'Image resource is unavailable.'
            } else content.textContent = resource.value
            dialog.showModal()
            content.scrollTop = 0
            // Establish the transparent starting state before starting the CSS transition.
            dialog.getBoundingClientRect()
            dialog.classList.add('is-visible')
        })
        links.append(link)
    }
    container.append(links)
}
