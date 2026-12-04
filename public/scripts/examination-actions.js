import { api, element, select } from './run-ui.js'

export const initializeExamActions = () => {
    const toggle = select('exam-actions-toggle')
    const panel = select('exam-actions-popover')
    panel.addEventListener('beforetoggle', (event) => {
        if (event.newState !== 'open') return
        const bounds = toggle.getBoundingClientRect()
        panel.style.top = `${Math.max(8, Math.min(bounds.bottom + 4, window.innerHeight - 68))}px`
        panel.style.right = `${Math.max(8, window.innerWidth - bounds.right)}px`
    })
    panel.addEventListener('toggle', (event) => {
        toggle.setAttribute('aria-expanded', String(event.newState === 'open'))
        if (event.newState === 'open')
            panel.style.top = `${Math.max(8, Math.min(toggle.getBoundingClientRect().bottom + 4, window.innerHeight - panel.getBoundingClientRect().height - 8))}px`
    })
    select('download-exam').addEventListener('click', () => panel.hidePopover())
}

export const enableExamDeletion = (key, title) => {
    const trigger = select('delete-exam')
    trigger.hidden = false
    trigger.addEventListener('click', () => {
        select('exam-actions-popover').hidePopover()
        const dialog = element('dialog', undefined, 'delete-exam-dialog')
        const heading = element('h2', 'Delete exam?')
        heading.id = 'delete-exam-title'
        dialog.setAttribute('aria-labelledby', heading.id)
        const error = element('p', undefined, 'error-text')
        error.setAttribute('role', 'alert')
        error.hidden = true
        const actions = element('div', undefined, 'actions')
        const cancel = element('button', 'Cancel', 'secondary')
        cancel.type = 'button'
        cancel.autofocus = true
        const remove = element('button', 'Delete exam', 'delete-confirm')
        remove.type = 'button'
        actions.append(cancel, remove)
        dialog.append(
            heading,
            element('p', title, 'delete-run-name'),
            element(
                'p',
                'This removes the exam from Custom Exams. There is no undo. Saved runs and downloaded copies are unaffected.'
            ),
            error,
            actions
        )
        let busy = false
        dialog.addEventListener('cancel', (event) => {
            if (busy) event.preventDefault()
        })
        dialog.addEventListener('close', () => {
            dialog.remove()
            select('exam-actions-toggle').focus()
        })
        cancel.addEventListener('click', () => dialog.close())
        remove.addEventListener('click', async () => {
            if (busy) return
            busy = true
            cancel.disabled = true
            remove.disabled = true
            remove.textContent = 'Deleting…'
            error.hidden = true
            try {
                await api(`/api/examinations/custom/${encodeURIComponent(key)}/delete`, {})
            } catch (failure) {
                error.textContent = `Deletion failed. ${failure.message}`
                error.hidden = false
                busy = false
                cancel.disabled = false
                remove.disabled = false
                remove.textContent = 'Delete exam'
                cancel.focus()
                return
            }
            dialog.close()
            location.assign('/examinations')
        })
        document.body.append(dialog)
        dialog.showModal()
    })
}
