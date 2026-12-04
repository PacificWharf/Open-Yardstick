import { renderAttribution } from './attribution.js'

const select = (id) => document.getElementById(id)
const loadButton = select('load-exam')
const bundled = select('bundled-exam')
const fileInput = select('exam-file')
const inspection = select('inspection')
const status = select('status')
const errors = select('errors')
const element = (tag, text, className) => {
    const node = document.createElement(tag)
    if (text !== undefined) node.textContent = text
    if (className) node.className = className
    return node
}
const pointsText = (scoring) =>
    `Correct: ${scoring.correct} · Incorrect: ${scoring.incorrect} · Skip: ${scoring.skip}`
const detail = (title, text) => {
    const node = element('details')
    node.append(element('summary', title), element('pre', text))
    return node
}
const render = ({ examination, summary }) => {
    renderAttribution(select('exam-attribution'), examination.metadata)
    select('exam-title').textContent = examination.metadata.title
    select('exam-description').textContent = examination.metadata.description
    select('exam-identity').textContent =
        `${examination.id} · Version ${examination.version} · ${examination.formatVersion} · ${examination.metadata.level}`
    select('question-count').textContent = summary.questionCount
    select('all-correct').textContent = summary.allCorrectPoints
    select('resource-count').textContent = summary.resourceCount
    select('exam-rules').replaceChildren(
        element('pre', examination.instructions || '(No test-wide instructions.)'),
        element('p', pointsText(examination.scoring))
    )
    const questions = select('questions')
    questions.replaceChildren()
    Object.entries(examination.questions).forEach(([id, question], index) => {
        const card = element('article', undefined, 'question')
        const heading = element('div', undefined, 'section-heading')
        heading.append(
            element('p', `${String(index + 1).padStart(2, '0')} / ${id}`, 'mono'),
            element('span', question.answer.type, 'type-badge')
        )
        card.append(heading, element('h4', question.question))
        if (question.instructions)
            card.append(element('p', question.instructions, 'question-instructions'))
        if (question.choices) {
            const choices = element('ol', undefined, 'choices')
            question.choices.forEach((choice) => choices.append(element('li', choice)))
            card.append(choices)
        }
        for (const resourceId of question.resources ?? []) {
            card.append(detail(`Resource · ${resourceId}`, examination.resources[resourceId].value))
        }
        card.append(
            element('p', pointsText(question.scoring ?? examination.scoring), 'scoring'),
            detail('Inspect answer key', JSON.stringify(question.answer, null, 4))
        )
        questions.append(card)
    })
    inspection.hidden = false
}
const load = async (label, request) => {
    loadButton.disabled = true
    bundled.disabled = true
    fileInput.disabled = true
    inspection.hidden = true
    errors.replaceChildren()
    errors.hidden = true
    select('feedback').classList.remove('invalid')
    status.textContent = `Validating ${label}…`
    try {
        const response = await request()
        const result = await response.json()
        if (!response.ok || !result.valid) {
            status.textContent = `${label} could not be loaded. Resolve these issues and try again.`
            select('feedback').classList.add('invalid')
            for (const error of result.errors ?? [
                { path: '/', message: 'Unexpected server response.' }
            ]) {
                errors.append(element('li', `${error.path}: ${error.message}`))
            }
            errors.hidden = false
        } else {
            render(result)
            status.textContent = `${label} validated. All questions and resources were checked.`
        }
    } catch {
        status.textContent =
            'Unable to load this examination. Check that the local server is running and try again.'
        select('feedback').classList.add('invalid')
    } finally {
        bundled.disabled = bundled.options.length === 0
        loadButton.disabled = !bundled.value
        fileInput.disabled = false
        fileInput.value = ''
    }
}
loadButton.addEventListener('click', () => {
    const filename = bundled.value
    if (filename)
        load(bundled.selectedOptions[0].textContent, () =>
            fetch(`/api/examinations/${encodeURIComponent(filename)}`)
        )
})
const showDescription = () => {
    const description = bundled.selectedOptions[0]?.dataset.description ?? ''
    select('library-description').textContent = description
}
bundled.addEventListener('change', showDescription)
const loadLibrary = async () => {
    const previous = bundled.value
    fileInput.disabled = true
    bundled.disabled = true
    loadButton.disabled = true
    select('library-status').textContent = 'Loading examination list…'
    try {
        const response = await fetch('/api/examinations')
        if (!response.ok) throw new Error('Unable to list examinations')
        const { examinations } = await response.json()
        bundled.replaceChildren()
        for (const { filename, title, description } of examinations) {
            const option = element('option', title)
            option.value = filename
            option.dataset.description = description
            bundled.append(option)
        }
        if (examinations.some((entry) => entry.filename === previous)) bundled.value = previous
        showDescription()
        bundled.disabled = examinations.length === 0
        loadButton.disabled = examinations.length === 0
        select('library-status').textContent = examinations.length
            ? 'Choose a file to validate and inspect.'
            : 'No bundled examinations found. You can still upload a file.'
    } catch {
        bundled.replaceChildren()
        showDescription()
        select('library-status').textContent =
            'Unable to load the examination list. Reload the page to try again.'
    } finally {
        fileInput.disabled = false
    }
}
loadLibrary()
fileInput.addEventListener('change', () => {
    const file = fileInput.files[0]
    if (!file) return
    load(file.name, () =>
        fetch('/api/examinations/validate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: file
        })
    )
})
