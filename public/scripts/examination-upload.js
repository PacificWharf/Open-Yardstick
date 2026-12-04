import { select, element, levelLabel } from './run-ui.js'

const fileInput = select('exam-file')
const chooseButton = select('choose-exam-file')
const confirmButton = select('confirm-exam-upload')
const dropZone = select('exam-drop-zone')
let validatedFile = null
let validationSequence = 0
let saving = false
let dragDepth = 0

const feedback = (text, invalid = false, errors = []) => {
    select('feedback').hidden = false
    select('feedback').classList.toggle('invalid', invalid)
    select('status').textContent = text
    select('errors').replaceChildren(
        ...errors.map(({ path, message }) => element('li', `${path}: ${message}`))
    )
    select('errors').hidden = errors.length === 0
}
const validateFiles = async (files) => {
    if (saving || files.length === 0) return
    validationSequence += 1
    const sequence = validationSequence
    validatedFile = null
    select('upload-review').hidden = true
    select('uploaded-exam-link').hidden = true
    confirmButton.hidden = true
    if (files.length !== 1) {
        feedback('Choose one exam file at a time.', true)
        return
    }
    const [file] = files
    if (file.size > 5 * 1024 * 1024) {
        feedback('File exceeds the 5 MiB upload limit.', true)
        return
    }
    feedback(`Validating ${file.name}…`)
    try {
        const response = await fetch('/api/examinations/validate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: file
        })
        const result = await response.json()
        // A slower response must not restore an earlier file after the selection changes.
        if (sequence !== validationSequence) return
        if (!response.ok || !result.valid) {
            feedback(result.error ?? 'The exam did not pass validation.', true, result.errors)
            return
        }
        const { metadata } = result.examination
        validatedFile = file
        select('upload-title').textContent = metadata.title
        select('upload-description').textContent = metadata.description
        select('upload-level').textContent = levelLabel(metadata.level)
        select('upload-questions').textContent = String(result.summary.questionCount)
        confirmButton.hidden = false
        select('upload-review').hidden = false
        feedback('Validation passed. Review the exam below, then select Add exam to save it.')
        select('upload-title').focus()
    } catch {
        if (sequence === validationSequence)
            feedback(
                'Unable to validate this file. Check the connection and choose the file again.',
                true
            )
    }
}
chooseButton.addEventListener('click', () => fileInput.click())
fileInput.addEventListener('change', () => {
    const files = [...fileInput.files]
    fileInput.value = ''
    void validateFiles(files)
})
const isFileDrag = (event) => [...event.dataTransfer.types].includes('Files')
for (const name of ['dragover', 'drop'])
    document.addEventListener(name, (event) => {
        if (isFileDrag(event)) event.preventDefault()
    })
dropZone.addEventListener('dragenter', (event) => {
    if (!isFileDrag(event)) return
    event.preventDefault()
    dragDepth += 1
    if (!saving) dropZone.classList.add('drag-over')
})
dropZone.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1)
    if (dragDepth === 0) dropZone.classList.remove('drag-over')
})
dropZone.addEventListener('dragover', (event) => {
    if (!isFileDrag(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = saving ? 'none' : 'copy'
})
dropZone.addEventListener('drop', (event) => {
    event.preventDefault()
    dragDepth = 0
    dropZone.classList.remove('drag-over')
    void validateFiles([...event.dataTransfer.files])
})
confirmButton.addEventListener('click', async () => {
    if (saving || !validatedFile) return
    saving = true
    chooseButton.disabled = true
    fileInput.disabled = true
    confirmButton.disabled = true
    feedback('Adding exam…')
    try {
        const response = await fetch('/api/examinations/custom', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Open-Yardstick': '1' },
            body: validatedFile
        })
        const result = await response.json()
        if (!response.ok || !result.valid) {
            feedback(result.error ?? 'The exam could not be added.', true, result.errors)
            return
        }
        validatedFile = null
        confirmButton.hidden = true
        const link = select('uploaded-exam-link')
        link.href = `/examinations/custom/${encodeURIComponent(result.key)}`
        link.hidden = false
        feedback(
            result.added ? 'Exam added to Custom Exams.' : 'This exam is already in Custom Exams.'
        )
        link.focus()
    } catch {
        feedback('Unable to confirm the save. Check the connection and try Add exam again.', true)
    } finally {
        saving = false
        chooseButton.disabled = false
        fileInput.disabled = false
        confirmButton.disabled = false
    }
})
