import { select, element, levelLabel } from './run-ui.js'

const levelFilter = select('exam-level')
let cards = []
const applyLevelFilter = () => {
    const level = levelFilter.value
    for (const { entry, node } of cards) {
        const matches = !level || entry.level === level
        if (!matches && node.contains(document.activeElement)) levelFilter.focus()
        node.inert = !matches
        node.hidden = !matches
    }
    for (const [custom, statusId] of [
        [false, 'library-status'],
        [true, 'custom-library-status']
    ]) {
        const group = cards.filter((card) => card.custom === custom)
        const visible = group.some(({ node }) => !node.hidden)
        const status = select(statusId)
        status.hidden = visible || (custom && group.length === 0)
        status.textContent = group.length
            ? 'No examinations match this level.'
            : 'No bundled examinations available.'
    }
}
levelFilter.addEventListener('change', applyLevelFilter)
const showFeedback = (text, invalid = false, errors = []) => {
    select('feedback').hidden = false
    select('feedback').classList.toggle('invalid', invalid)
    select('status').textContent = text
    select('errors').replaceChildren(
        ...errors.map(({ path, message }) => element('li', `${path}: ${message}`))
    )
    select('errors').hidden = errors.length === 0
}
const card = (entry, custom) => {
    const node = element('a', undefined, 'exam-library-card')
    node.href = custom
        ? `/examinations/custom/${encodeURIComponent(entry.key)}`
        : `/examinations/${encodeURIComponent(entry.filename)}`
    node.append(element('h3', entry.title), element('p', entry.description))
    const facts = element('dl', undefined, 'exam-card-facts')
    for (const [label, value] of [
        ['Level', levelLabel(entry.level)],
        ['Questions', entry.questionCount == null ? 'Unavailable' : String(entry.questionCount)]
    ]) {
        const field = element('div')
        field.append(element('dt', label), element('dd', value))
        facts.append(field)
    }
    node.append(facts)
    return node
}
const loadLibrary = async () => {
    const response = await fetch('/api/examinations')
    if (!response.ok)
        throw new Error('Unable to load the examination library. Refresh to try again.')
    const { examinations, customExaminations = [], customError } = await response.json()
    cards = [
        ...customExaminations.map((entry) => ({ entry, custom: true, node: card(entry, true) })),
        ...examinations.map((entry) => ({ entry, custom: false, node: card(entry, false) }))
    ]
    select('bundled-exams').replaceChildren(
        ...cards.filter(({ custom }) => !custom).map(({ node }) => node)
    )
    select('custom-exams').replaceChildren(
        ...cards.filter(({ custom }) => custom).map(({ node }) => node)
    )
    applyLevelFilter()
    levelFilter.disabled = cards.length === 0
    if (customError) showFeedback(customError, true)
}
loadLibrary().catch((error) => {
    select('library-status').hidden = true
    showFeedback(error.message, true)
})
