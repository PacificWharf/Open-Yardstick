import { select, element, api, feedback } from './run-ui.js'
import { resetModels, restoreModel, updateEndpoint, chatEndpoint } from './model-connection.js'

const repeatRunId = new URLSearchParams(location.search).get('repeat')
const requestedExam = new URLSearchParams(location.search).get('exam')
const requestedCustomExam = new URLSearchParams(location.search).get('custom')
let repeatSource = null

const connectionStorageKey = 'open-yardstick.last-connection.v1'
const restoreConnection = () => {
    try {
        const saved = JSON.parse(window.localStorage.getItem(connectionStorageKey))
        if (typeof saved?.url === 'string') {
            const endpoint = new URL(saved.url)
            select('server-url').value =
                typeof saved.server === 'string' ? saved.server : endpoint.origin
            select('endpoint').value = endpoint.pathname + endpoint.search
            select('manual-endpoint').checked =
                typeof saved.manualEndpoint === 'boolean'
                    ? saved.manualEndpoint
                    : endpoint.pathname !== '/v1/chat/completions' || Boolean(endpoint.search)
        }
    } catch {
        select('connection-memory').textContent =
            'Browser storage is unavailable or unreadable. You can still enter a connection and run.'
    }
}
const rememberConnection = () => {
    try {
        // Remember the endpoint, but rediscover models after server changes.
        window.localStorage.setItem(
            connectionStorageKey,
            JSON.stringify({
                url: chatEndpoint(),
                server: select('server-url').value.trim(),
                manualEndpoint: select('manual-endpoint').checked
            })
        )
    } catch {
        // Storage restrictions must not prevent reviewing or starting a run.
    }
}
select('forget-connection').addEventListener('click', () => {
    if (
        !window.confirm(
            'Forget the saved connection and reset the server address to localhost:8080?'
        )
    )
        return
    try {
        window.localStorage.removeItem(connectionStorageKey)
        select('server-url').value = 'localhost:8080'
        select('manual-endpoint').checked = false
        select('discovery-url').value = ''
        updateEndpoint()
        select('model').value = ''
        resetModels()
        select('connection-memory').textContent = 'Saved connection forgotten in this browser.'
    } catch {
        select('connection-memory').textContent = 'Unable to clear browser storage.'
    }
})
restoreConnection()
updateEndpoint()

const timeoutFields = () => {
    const custom = select('custom-timeout').checked
    select('timeout-field').hidden = !custom
    select('timeout').disabled = !custom
    if (!custom) select('timeout').value = '300'
}
select('custom-timeout').addEventListener('change', timeoutFields)
timeoutFields()

let examination = null
let source = null
let loading = 0
const enabledModalities = () =>
    ['text', 'image'].filter((type) => select(`modality-${type}`).checked)
const refreshSelection = () => {
    if (!examination) return
    const modalities = enabledModalities()
    const ids = Object.keys(examination.questions)
    const eligible = ids.filter((id) => {
        const types = [
            ...new Set(
                (examination.questions[id].resources ?? [])
                    .map((resourceId) => examination.resources[resourceId].type)
                    .filter((type) => type !== 'text')
            )
        ]
        return (types.length ? types : ['text']).every((type) => modalities.includes(type))
    })
    const inputs = [...select('question-selection').querySelectorAll('input')]
    for (const input of inputs) {
        input.disabled = !eligible.includes(input.value)
        input.closest('label').hidden = input.disabled
    }
    select('sample-size').max = eligible.length
    let count = eligible.length
    if (select('selection').value === 'ids')
        count = inputs.filter((input) => input.checked && !input.disabled).length
    if (select('selection').value === 'sample') count = Number(select('sample-size').value)
    const valid =
        modalities.length > 0 &&
        Number.isSafeInteger(count) &&
        count > 0 &&
        count <= eligible.length
    let selectionSummary = `${count} of ${ids.length} questions selected · ${count === ids.length ? 'Full examination' : 'Subset'}`
    if (eligible.length !== ids.length)
        selectionSummary = `${count} of ${eligible.length} eligible questions selected · Subset (${ids.length} questions in full examination)`
    select('selected-question-count').textContent = valid
        ? selectionSummary
        : 'Select a nonempty question set within the enabled modalities.'
    select('review-run').disabled = !valid
}
select('question-modalities').addEventListener('change', refreshSelection)
select('question-selection').addEventListener('change', refreshSelection)
select('sample-size').addEventListener('input', refreshSelection)
const selectionFields = () => {
    select('id-selection').hidden = select('selection').value !== 'ids'
    select('sample-field').hidden = select('selection').value !== 'sample'
    select('sample-size').disabled = select('selection').value !== 'sample'
    refreshSelection()
}
select('selection').addEventListener('change', selectionFields)
const validateSource = async (text) => {
    const response = await fetch('/api/examinations/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: text
    })
    const result = await response.json()
    if (!response.ok && !result.errors) throw new Error('Unable to validate this examination.')
    return result
}
const showExamination = (result) => {
    if (!result.valid)
        throw new Error(result.errors.map(({ path, message }) => `${path}: ${message}`).join('\n'))
    ;({ examination } = result)
    select('exam-description').textContent =
        `${examination.metadata.title} · ${Object.keys(examination.questions).length} questions · ${examination.metadata.description}`
    select('sample-size').max = Object.keys(examination.questions).length
    select('question-selection').replaceChildren()
    Object.entries(examination.questions).forEach(([questionId, question], index) => {
        const label = element('label', undefined, 'check-row')
        const input = element('input')
        input.type = 'checkbox'
        input.value = questionId
        input.id = `question-${index}`
        label.append(input, element('span', `${questionId || '(empty ID)'} — ${question.question}`))
        select('question-selection').append(label)
    })
    select('review-run').disabled = false
    refreshSelection()
    feedback('Examination validated. Choose the connection and conditions, then review your run.')
}
const load = async () => {
    loading += 1
    const current = loading
    source = null
    examination = null
    select('review-run').disabled = true
    select('exam-description').textContent = ''
    select('question-selection').replaceChildren()
    select('library-field').hidden = select('source-kind').value !== 'library'
    select('upload-field').hidden = select('source-kind').value !== 'upload'
    feedback('Loading examination…')
    try {
        let result
        let chosen
        if (select('source-kind').value === 'repeat') {
            if (!repeatSource) throw new Error('The original examination is unavailable.')
            ;({ result } = repeatSource)
            chosen = { repeatRunId }
        } else if (select('source-kind').value === 'library') {
            const filename = select('library').value
            if (!filename) {
                feedback('Choose a library examination or upload a file.')
                return
            }
            const custom = select('library').selectedOptions[0]?.dataset.custom === 'true'
            result = await api(
                custom
                    ? `/api/examinations/custom/${encodeURIComponent(filename)}`
                    : `/api/examinations/${encodeURIComponent(filename)}`
            )
            chosen = custom ? { customKey: filename } : { filename }
        } else {
            const file = select('upload').files[0]
            if (!file) {
                feedback('Choose a UTF-8 JSON examination file.')
                return
            }
            if (file.size > 5 * 1024 * 1024) throw new Error('Examination exceeds the 5 MiB limit.')
            const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
                await file.arrayBuffer()
            )
            result = await validateSource(text)
            chosen = { text }
        }
        if (current !== loading) return
        showExamination(result)
        source = chosen
    } catch (error) {
        if (current === loading) feedback(error.message, true)
    }
}
for (const id of ['source-kind', 'library', 'upload']) select(id).addEventListener('change', load)
select('run-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    if (!source || !examination || select('run-settings').hidden) return
    if (!updateEndpoint()) {
        select('server-url').reportValidity()
        return
    }
    select('setup-fields').disabled = true
    feedback('Preparing your run. No model requests have been sent.')
    try {
        const mode = select('selection').value
        const selection = { mode }
        if (mode === 'sample') selection.sampleSize = Number(select('sample-size').value)
        if (mode === 'ids')
            selection.requestedIds = [
                ...select('question-selection').querySelectorAll('input:checked')
            ]
                .filter((input) => !input.disabled)
                .map(({ value }) => value)
        let generationParameters
        try {
            generationParameters = JSON.parse(select('generation').value)
        } catch {
            throw new Error('Generation settings must be a JSON object.')
        }
        const result = await api('/api/runs', {
            source,
            runCount: Number(select('run-count').value),
            settings: {
                selection,
                modalities: enabledModalities(),
                conversation: select('conversation').value,
                questionOrder: select('question-order').value,
                choiceOrder: select('choice-order').value,
                allowSkip: select('allow-skip').checked
            },
            connection: {
                url: chatEndpoint(),
                model: select('model').value.trim(),
                generationParameters,
                questionErrorPolicy: select('question-error-policy').value,
                requestTimeoutMs: select('custom-timeout').checked
                    ? Number(select('timeout').value) * 1000
                    : 300000
            },
            apiKey: select('api-key').value || null,
            savePolicy: {
                checkpointEveryQuestions: select('checkpoint-enabled').checked
                    ? Number(select('checkpoint-interval').value)
                    : null
            }
        })
        rememberConnection()
        select('api-key').value = ''
        location.assign(
            result.batchId
                ? `/batches/${encodeURIComponent(result.batchId)}`
                : `/runs/${encodeURIComponent(result.runId)}`
        )
    } catch (error) {
        feedback(`${error.message} No run was started. Re-enter an API key if needed.`, true)
        select('setup-fields').disabled = false
    } finally {
        select('api-key').value = ''
    }
})
// A restored history entry must not restore a password field.
window.addEventListener('pageshow', (event) => {
    if (!repeatRunId) {
        select('checkpoint-enabled').checked = false
        select('checkpoint-field').hidden = true
        select('checkpoint-interval').disabled = true
    }
    select('api-key').value = ''
    if (event.persisted) select('setup-fields').disabled = false
    if (event.persisted) resetModels()
})
window.addEventListener('pagehide', () => {
    select('api-key').value = ''
})
const restoreRun = async () => {
    const { evidence, savePolicy } = await api(
        `/api/runs/${encodeURIComponent(repeatRunId)}/download`
    )
    const { configuration, snapshot, plan } = evidence
    const result = await validateSource(snapshot.sourceText)
    showExamination(result)
    repeatSource = { text: snapshot.sourceText, result }
    const option = element('option', 'Original examination from run')
    option.value = 'repeat'
    select('source-kind').append(option)
    select('source-kind').value = 'repeat'
    source = { repeatRunId }
    select('library-field').hidden = true
    select('upload-field').hidden = true

    const endpoint = new URL(configuration.url)
    select('server-url').value = endpoint.origin
    select('endpoint').value = endpoint.pathname + endpoint.search
    select('manual-endpoint').checked =
        endpoint.pathname !== '/v1/chat/completions' || Boolean(endpoint.search)
    select('discovery-url').value = ''
    updateEndpoint()
    restoreModel(configuration.model)
    select('custom-timeout').checked = configuration.requestTimeoutMs !== 300000
    timeoutFields()
    select('timeout').value = String(configuration.requestTimeoutMs / 1000)
    select('generation').value = JSON.stringify(configuration.generationParameters, null, 2)
    select('question-error-policy').value = configuration.questionErrorPolicy ?? 'stop'
    select('selection').value = plan.selection.mode
    select('sample-size').value = String(plan.selection.sampleSize ?? 1)
    const requestedIds = new Set(plan.selection.requestedIds)
    for (const type of ['text', 'image'])
        select(`modality-${type}`).checked = (plan.modalities ?? ['text', 'image']).includes(type)
    for (const input of select('question-selection').querySelectorAll('input'))
        input.checked = requestedIds.has(input.value)
    selectionFields()
    select('conversation').value = plan.conversation
    select('question-order').value = plan.questionOrder
    select('choice-order').value = plan.choiceOrder
    select('allow-skip').checked = plan.allowSkip
    const interval = savePolicy.checkpointEveryQuestions
    select('checkpoint-enabled').checked = interval !== null
    select('checkpoint-field').hidden = interval === null
    select('checkpoint-interval').disabled = interval === null
    select('checkpoint-interval').value = String(interval ?? 10)
    select('api-key').value = ''
    const randomizationNote =
        plan.selection.mode === 'sample' ||
        plan.questionOrder === 'shuffled' ||
        plan.choiceOrder === 'shuffled'
            ? ' Random samples and shuffled orders are drawn again when you review the run.'
            : ''
    select('repeat-note').textContent =
        `Settings copied from the previous run. Review or change them below; enter an API key if required.${randomizationNote}`
}
const initialize = async () => {
    // Only repeats restore connection fields; ordinary examination loading must not block discovery.
    select('setup-fields').disabled = Boolean(repeatRunId)
    select('library').disabled = true
    if (repeatRunId) {
        select('repeat-note').hidden = false
        select('repeat-note').textContent = 'Loading settings from the previous run…'
    }
    try {
        const { examinations, customExaminations = [] } = await api('/api/examinations')
        for (const [label, entries, custom] of [
            ['Custom Exams', customExaminations, true],
            ['Bundled Exams', examinations, false]
        ]) {
            const group = element('optgroup')
            group.label = label
            for (const item of entries) {
                const option = element('option', item.title)
                option.value = custom ? item.key : item.filename
                option.dataset.custom = String(custom)
                group.append(option)
            }
            if (entries.length) select('library').append(group)
        }
        if (!repeatRunId && (requestedExam !== null || requestedCustomExam !== null)) {
            const selected = [...select('library').options].find(
                (option) =>
                    option.value === (requestedCustomExam ?? requestedExam) &&
                    option.dataset.custom === String(requestedCustomExam !== null)
            )
            if (!selected) {
                select('library').selectedIndex = -1
                throw new Error(
                    'The selected examination is no longer available. Choose another examination.'
                )
            }
            selected.selected = true
        }
    } catch {
        feedback(
            'Unable to load the library. You can choose an upload, or reload when the server is available.',
            true
        )
    } finally {
        select('library').disabled = false
    }
    try {
        if (repeatRunId) await restoreRun()
        else await load()
    } catch (error) {
        source = null
        examination = null
        select('review-run').disabled = true
        select('repeat-note').classList.add('error-text')
        select('repeat-note').textContent =
            `Unable to repeat this run: ${error.message} Reload to try again, or choose a new examination.`
    } finally {
        select('setup-fields').disabled = false
    }
}
selectionFields()
select('checkpoint-enabled').addEventListener('change', () => {
    select('checkpoint-field').hidden = !select('checkpoint-enabled').checked
    select('checkpoint-interval').disabled = !select('checkpoint-enabled').checked
})
initialize()
