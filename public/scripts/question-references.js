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

export const appendReferenceLinks = (container, question, definition) => {
    if (!question.resources?.length) return
    const links = element('div', undefined, 'question-reference-links')
    for (const [index, id] of question.resources.entries()) {
        const label = `Reference ${index + 1}`
        const link = element('button', label, 'question-reference-link')
        link.type = 'button'
        link.setAttribute('aria-haspopup', 'dialog')
        link.addEventListener('click', () => {
            const { dialog, heading, content } = getDialog()
            heading.textContent = label
            content.textContent = definition.resources[id].value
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
