import { renderAttribution } from './attribution.js'
import { appendReferenceLinks } from './question-references.js'
import { levelLabel } from './run-ui.js'
import { enableExamDeletion, initializeExamActions } from './examination-actions.js'
import { createQuestionFilters } from './question-filters.js'

const select = (id) => document.getElementById(id)
const inspection = select('inspection')
const status = select('status')
const errors = select('errors')
initializeExamActions()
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
const fact = (label, value) => {
    const node = element('div')
    node.append(element('dt', label), element('dd', value))
    return node
}
const choiceLabel = (index) => {
    let number = index + 1
    let label = ''
    while (number > 0) {
        number -= 1
        label = String.fromCharCode(65 + (number % 26)) + label
        number = Math.floor(number / 26)
    }
    return label
}
const answerDisplay = (answer, tolerance) => {
    const section = element('div', undefined, 'review-answers')
    const content = element('div')
    content.append(
        element('h4', answer.type === 'pattern' ? 'Accepted pattern' : 'Correct answer'),
        element(
            'pre',
            answer.type === 'float' ? `${answer.value} ± ${tolerance}` : String(answer.value),
            'outcome-correct'
        )
    )
    section.append(content)
    return section
}
const languageName = (tag) => {
    if (!tag) return 'Unspecified'
    try {
        const name = new Intl.DisplayNames(['en'], { type: 'language' }).of(tag)
        return name === tag ? tag : `${name} (${tag})`
    } catch {
        return tag
    }
}
const renderOverview = (examination) => {
    const { metadata, questions, scoring } = examination
    select('exam-facts').replaceChildren(
        fact('Version', examination.version),
        fact('Level', levelLabel(metadata.level)),
        fact('Language', languageName(metadata.language)),
        ...(metadata.author ? [fact('Author', metadata.author)] : [])
    )
    const categories = metadata.categories ?? []
    const assigned = new Set(categories.flatMap(({ questionIds }) => questionIds))
    const uncategorized = Object.keys(questions).filter((id) => !assigned.has(id))
    const groups = [...categories]
    if (uncategorized.length) groups.push({ name: 'Uncategorized', questionIds: uncategorized })
    select('exam-categories').replaceChildren(
        ...groups.map(({ name, description, questionIds }) => {
            const row = element('tr')
            const heading = element('th')
            heading.scope = 'row'
            heading.append(element('span', name))
            if (description) heading.append(element('p', description, 'muted'))
            row.append(heading, element('td', String(questionIds.length)))
            return row
        })
    )
    select('exam-scoring').replaceChildren(
        fact('Correct', String(scoring.correct)),
        fact('Incorrect', String(scoring.incorrect)),
        fact('Skipped', String(scoring.skip))
    )
    const overrides = Object.values(questions).filter(
        (question) =>
            question.scoring &&
            ['correct', 'incorrect', 'skip'].some((key) => question.scoring[key] !== scoring[key])
    ).length
    select('exam-scoring-overrides').hidden = overrides === 0
    select('exam-scoring-overrides').textContent = overrides
        ? `${overrides} ${overrides === 1 ? 'question uses' : 'questions use'} different point values, shown with the questions below. All-correct points include these differences.`
        : ''
    select('exam-instructions').hidden = !examination.instructions
    select('exam-instructions').open = false
    select('exam-rules').textContent = examination.instructions ?? ''
    const limitations = metadata.limitations ?? []
    select('exam-limitations-section').hidden = limitations.length === 0
    select('exam-limitations').replaceChildren(...limitations.map((text) => element('li', text)))
    renderAttribution(select('exam-attribution'), { references: metadata.references })
}
const render = ({ examination, summary, resourceSnapshot, answerTolerances }) => {
    renderOverview(examination)
    select('exam-title').textContent = examination.metadata.title
    select('exam-heading').hidden = false
    document.title = `${examination.metadata.title} — Open Yardstick`
    select('exam-description').textContent = examination.metadata.description
    select('exam-identity').textContent = `${examination.id} · ${examination.formatVersion}`
    select('question-count').textContent = summary.questionCount
    select('all-correct').textContent = summary.allCorrectPoints
    select('resource-count').textContent = summary.resourceCount
    const questions = select('questions')
    const cards = new Map()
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
            const choices = element('ul', undefined, 'review-choices')
            question.choices.forEach((choice, choiceIndex) => {
                const row = element('li')
                const content = element('div')
                content.append(
                    element(
                        'span',
                        choice,
                        choice === question.answer.value
                            ? 'review-choice-text outcome-correct'
                            : 'review-choice-text'
                    )
                )
                row.append(
                    element(
                        'strong',
                        choiceLabel(choiceIndex),
                        choice === question.answer.value ? 'outcome-correct' : undefined
                    ),
                    content
                )
                choices.append(row)
            })
            card.append(choices)
        }
        for (const resourceId of question.resources ?? []) {
            if (examination.resources[resourceId].type === 'text')
                card.append(
                    detail(`Resource · ${resourceId}`, examination.resources[resourceId].value)
                )
        }
        appendReferenceLinks(
            card,
            {
                resources: (question.resources ?? []).filter(
                    (resourceId) => examination.resources[resourceId].type === 'image'
                )
            },
            examination,
            resourceSnapshot
        )
        if (question.answer.type !== 'choice')
            card.append(answerDisplay(question.answer, answerTolerances[id]))
        if (question.explanation) card.append(detail('Answer explanation', question.explanation))
        if (
            question.scoring &&
            ['correct', 'incorrect', 'skip'].some(
                (key) => question.scoring[key] !== examination.scoring[key]
            )
        )
            card.append(element('p', pointsText(question.scoring), 'scoring'))
        questions.append(card)
        cards.set(id, card)
    })
    let filters = null
    const applyFilters = () => {
        let visible = 0
        for (const [id, card] of cards) {
            card.hidden = !filters.matches(id)
            card.inert = card.hidden
            if (!card.hidden) visible += 1
        }
        filters.showCount(visible)
        select('exam-question-empty').hidden = visible > 0
    }
    filters = createQuestionFilters(
        select('exam-question-filters'),
        examination,
        [...cards.keys()],
        applyFilters
    )
    applyFilters()
    inspection.hidden = false
}
const load = async () => {
    try {
        const parts = location.pathname.split('/').filter(Boolean).map(decodeURIComponent)
        const custom = parts.length === 3 && parts[1] === 'custom'
        const key = parts.at(-1)
        const endpoint = custom
            ? `/api/examinations/custom/${encodeURIComponent(key)}`
            : `/api/examinations/${encodeURIComponent(key)}`
        const response = await fetch(endpoint)
        const result = await response.json()
        if (custom && /^[a-f0-9]{64}$/.test(key) && (response.ok || response.status === 422)) {
            const title = result.examination?.metadata.title ?? 'Invalid custom exam'
            select('exam-title').textContent = title
            select('exam-heading').hidden = false
            enableExamDeletion(key, title)
        }
        if (!response.ok || !result.valid) {
            status.textContent = 'This examination could not be loaded.'
            select('feedback').classList.add('invalid')
            errors.replaceChildren(
                ...(
                    result.errors ?? [
                        { path: '/', message: result.error ?? 'Examination unavailable.' }
                    ]
                ).map(({ path, message }) => element('li', `${path}: ${message}`))
            )
            errors.hidden = false
            return
        }
        render(result)
        select('feedback').hidden = true
        const setup = select('set-up-exam')
        setup.href = `/runs/new?${custom ? 'custom' : 'exam'}=${encodeURIComponent(key)}`
        setup.hidden = false
        const download = select('download-exam')
        download.href = URL.createObjectURL(
            new Blob([result.sourceText], { type: 'application/json;charset=utf-8' })
        )
        download.download = custom
            ? `${result.examination.id.replace(/[^a-z0-9_-]/gi, '-')}.json`
            : key
        download.hidden = false
    } catch {
        status.textContent =
            'Unable to load this examination. Check that the server is running and refresh to try again.'
        select('feedback').classList.add('invalid')
    }
}
load()
