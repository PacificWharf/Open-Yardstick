import { api, element } from './run-ui.js'

const confirmDeletion = (run, onDeleted, trigger) => {
    const dialog = element('dialog', undefined, 'delete-run-dialog')
    const heading = element('h2', 'Delete run?')
    heading.id = 'delete-run-title'
    dialog.setAttribute('aria-labelledby', heading.id)
    const date = Date.parse(run.startedAt ?? '')
    const error = element('p', undefined, 'error-text')
    error.setAttribute('role', 'alert')
    error.hidden = true
    const actions = element('div', undefined, 'actions')
    const cancel = element('button', 'Cancel', 'secondary')
    cancel.type = 'button'
    cancel.autofocus = true
    const remove = element('button', 'Delete run', 'delete-confirm')
    remove.type = 'button'
    actions.append(cancel, remove)
    dialog.append(
        heading,
        element('p', run.title, 'delete-run-name'),
        element('p', run.model),
        element('p', Number.isFinite(date) ? new Date(date).toLocaleString() : 'Not started'),
        element('p', `Run ${run.runId}`, 'muted'),
        element(
            'p',
            'This removes the run from local history. There is no undo. Downloaded copies are unaffected.'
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
        if (trigger.isConnected && !trigger.closest('[inert], [hidden]')) trigger.focus()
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
            await api(`/api/runs/${encodeURIComponent(run.runId)}/delete`, {})
        } catch (failure) {
            error.textContent = `Deletion failed. ${failure.message}`
            error.hidden = false
            busy = false
            cancel.disabled = false
            remove.disabled = false
            remove.textContent = 'Delete run'
            cancel.focus()
            return
        }
        dialog.close()
        onDeleted()
    })
    document.body.append(dialog)
    dialog.showModal()
}

export const runActions = (getRun, onDeleted, links = []) => {
    const node = element('div', undefined, 'run-actions-menu')
    const trigger = element('button', '⋮', 'secondary run-actions-toggle')
    trigger.type = 'button'
    trigger.setAttribute('aria-label', 'Run actions')
    trigger.setAttribute('aria-expanded', 'false')
    const panel = element('div', undefined, 'run-actions-popover')
    panel.popover = 'auto'
    trigger.popoverTargetElement = panel
    const remove = element('button', 'Delete run', 'secondary delete-action')
    remove.type = 'button'
    for (const link of links) link.addEventListener('click', () => panel.hidePopover())
    panel.append(...links, remove)
    panel.addEventListener('beforetoggle', (event) => {
        if (event.newState !== 'open') return
        const bounds = trigger.getBoundingClientRect()
        panel.style.top = `${Math.max(8, Math.min(bounds.bottom + 4, window.innerHeight - 68))}px`
        panel.style.right = `${Math.max(8, window.innerWidth - bounds.right)}px`
    })
    panel.addEventListener('toggle', (event) => {
        trigger.setAttribute('aria-expanded', String(event.newState === 'open'))
        if (event.newState === 'open')
            panel.style.top = `${Math.max(8, Math.min(trigger.getBoundingClientRect().bottom + 4, window.innerHeight - panel.getBoundingClientRect().height - 8))}px`
    })
    remove.addEventListener('click', () => {
        panel.hidePopover()
        confirmDeletion(getRun(), onDeleted, trigger)
    })
    node.append(trigger, panel)
    return node
}
