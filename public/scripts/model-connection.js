import { select, element, api } from './run-ui.js'

let revision = 0
export const serverAddress = () => {
    const text = select('server-url').value.trim()
    if (!text) throw new Error('Enter a chat server address.')
    const url = new URL(text.includes('://') ? text : `http://${text}`)
    if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.pathname !== '/' ||
        url.search ||
        url.hash
    )
        throw new Error(
            'Use an HTTP(S) server address without a path, credentials, or query. Set a custom chat endpoint below for other paths.'
        )
    return url.origin
}
export const endpointUrl = (path) => {
    const origin = serverAddress()
    if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\'))
        throw new Error('Enter an endpoint path starting with /, not a full URL.')
    const url = new URL(path, origin)
    if (url.origin !== origin || url.hash)
        throw new Error('Endpoint paths must stay on the chat server and contain no fragment.')
    return url.href
}
export const chatEndpoint = () =>
    endpointUrl(
        select('manual-endpoint').checked ? select('endpoint').value.trim() : '/v1/chat/completions'
    )
export const updateEndpoint = () => {
    const manual = select('manual-endpoint').checked
    select('endpoint-field').hidden = !manual
    select('endpoint').disabled = !manual
    try {
        serverAddress()
        select('server-url').setCustomValidity('')
        select('endpoint-preview').classList.remove('error-text')
        if (!manual) select('endpoint').value = '/v1/chat/completions'
        select('endpoint-preview').textContent = `Chat endpoint: ${chatEndpoint()}`
        return true
    } catch (error) {
        select('server-url').setCustomValidity(error.message)
        select('endpoint-preview').textContent = error.message
        select('endpoint-preview').classList.add('error-text')
        if (!manual) select('endpoint').value = ''
        return false
    }
}
const message = (text, invalid = false) => {
    select('discovery-status').textContent = text
    select('discovery-status').classList.toggle('error-text', invalid)
}
const showSettings = (show) => {
    for (const id of ['connection-settings', 'run-settings']) {
        select(id).hidden = !show
        select(id).disabled = !show
    }
    select('feedback').hidden = !show
    select('connection-options').hidden = true
}
select('connection-options').addEventListener('click', () => showSettings(true))
const manualModelFields = () => {
    const manual = select('manual-model').checked
    select('models').value = ''
    select('model').value = ''
    select('models').disabled = manual
    select('manual-field').hidden = !manual
    select('model').disabled = !manual
}
export const resetModels = (reveal = false) => {
    showSettings(reveal)
    revision += 1
    select('models').replaceChildren(element('option', 'Load models to choose one'))
    select('models').firstChild.value = ''
    select('model').value = ''
    select('connect-models').disabled = false
    select('load-models-action').hidden = false
    select('refresh-models').hidden = true
    manualModelFields()
    message('')
}
export const restoreModel = (model) => {
    select('manual-model').checked = false
    resetModels(true)
    const option = element('option', model)
    option.value = model
    select('models').append(option)
    select('models').value = model
    select('model').value = model
    message('Recorded model selected. Load Models to check what the server currently serves.')
}
for (const id of ['endpoint', 'discovery-url'])
    select(id).addEventListener('input', () => {
        updateEndpoint()
        resetModels(true)
    })
select('api-key').addEventListener('input', () => resetModels())
select('server-url').addEventListener('input', () => {
    updateEndpoint()
    resetModels()
})
select('manual-endpoint').addEventListener('change', () => {
    const previousEndpoint = select('endpoint').value
    updateEndpoint()
    if (select('endpoint').value !== previousEndpoint) resetModels(true)
})
select('manual-model').addEventListener('change', manualModelFields)
select('models').addEventListener('change', () => {
    select('model').value = select('models').value
})
const loadModels = async () => {
    select('manual-model').checked = false
    resetModels()
    const current = revision
    select('connect-models').disabled = true
    try {
        if (!updateEndpoint()) throw new Error(select('server-url').validationMessage)
        const url = endpointUrl(select('discovery-url').value.trim() || '/v1/models')
        const discovery = new URL(url)
        message(`Loading models from ${discovery.origin}${discovery.pathname}…`)
        const { models } = await api('/api/runs/models', {
            url,
            apiKey: select('api-key').value || null
        })
        if (current !== revision) return
        showSettings(true)
        select('load-models-action').hidden = true
        select('refresh-models').hidden = false
        select('models').replaceChildren()
        const placeholder = element(
            'option',
            models.length ? 'Choose a model' : 'No models available'
        )
        placeholder.value = ''
        select('models').append(placeholder)
        for (const id of models) {
            const option = element('option', id)
            option.value = id
            select('models').append(option)
        }
        if (models.length === 1) {
            select('models').value = models[0]
            select('model').value = models[0]
        }
        message(
            models.length
                ? `${models.length} model(s) available.`
                : 'The server returned no models. You can enter a model manually.',
            models.length === 0
        )
    } catch (error) {
        if (current === revision) {
            message(
                `${error.message} Use Connection options for custom settings or manual entry.`,
                true
            )
            select('connection-options').hidden = false
        }
    } finally {
        if (current === revision) select('connect-models').disabled = false
    }
}
select('connect-models').addEventListener('click', loadModels)
select('refresh-models').addEventListener('click', loadModels)
resetModels()
updateEndpoint()
