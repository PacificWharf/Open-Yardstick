import { element } from './run-ui.js'

// Filters only the displayed cards; the examination and administration remain unchanged.
export const createQuestionFilters = (
    container,
    definition,
    questionIds,
    onChange,
    onReset = () => {},
    additionalControls = []
) => {
    const fields = element('fieldset', undefined, 'question-browser-filters')
    fields.append(element('legend', 'Filter questions'))
    const controls = element('div', undefined, 'question-browser-controls')
    const search = element('input')
    search.type = 'search'
    search.placeholder = 'Question ID or text'
    const searchLabel = element('label', 'Search questions')
    searchLabel.append(search)
    const category = element('select')
    const all = element('option', 'All categories')
    all.value = ''
    category.append(all)
    const categoryLabel = element('label', 'Category')
    categoryLabel.append(category)
    const assigned = new Set()
    const categories = new Map()
    for (const [index, group] of (definition.metadata.categories ?? []).entries()) {
        const members = new Set(group.questionIds)
        const ids = questionIds.filter((id) => members.has(id))
        if (ids.length) {
            ids.forEach((id) => assigned.add(id))
            const value = String(index)
            categories.set(value, new Set(ids))
            const option = element('option', group.name)
            option.value = value
            category.append(option)
        }
    }
    const uncategorized = questionIds.filter((id) => !assigned.has(id))
    if (uncategorized.length) {
        categories.set('uncategorized', new Set(uncategorized))
        const option = element('option', 'Uncategorized')
        option.value = 'uncategorized'
        category.append(option)
    }
    const indexed = new Map(
        questionIds.map((id) => {
            const question = definition.questions[id]
            const modalities = new Set(
                (question.resources ?? [])
                    .map((resourceId) => definition.resources[resourceId].type)
                    .filter((type) => type !== 'text')
            )
            if (!modalities.size) modalities.add('text')
            return [id, { text: `${id}\n${question.question}`.toLowerCase(), modalities }]
        })
    )
    const modalityFields = element('fieldset', undefined, 'question-browser-modalities')
    modalityFields.append(element('legend', 'Question modalities'))
    const modalityInputs = new Map()
    for (const [type, title] of [
        ['text', 'Text'],
        ['image', 'Image']
    ]) {
        const label = element('label', undefined, 'check-row')
        const input = element('input')
        input.type = 'checkbox'
        input.checked = true
        label.append(input, element('span', title))
        modalityFields.append(label)
        modalityInputs.set(type, input)
        input.addEventListener('change', onChange)
    }
    const reset = element('button', 'Reset filters', 'secondary')
    reset.type = 'button'
    reset.addEventListener('click', () => {
        search.value = ''
        category.value = ''
        for (const input of modalityInputs.values()) input.checked = true
        onReset()
        onChange()
    })
    search.addEventListener('input', onChange)
    category.addEventListener('change', onChange)
    controls.append(searchLabel, categoryLabel, ...additionalControls)
    fields.append(controls, modalityFields, reset)
    const count = element('p', undefined, 'muted')
    count.setAttribute('role', 'status')
    container.replaceChildren(fields, count)
    return {
        matches: (id) => {
            const question = indexed.get(id)
            return (
                question.text.includes(search.value.trim().toLowerCase()) &&
                (!category.value || categories.get(category.value).has(id)) &&
                [...question.modalities].every((type) => modalityInputs.get(type)?.checked)
            )
        },
        isFiltered: () =>
            Boolean(search.value.trim() || category.value) ||
            [...modalityInputs.values()].some((input) => !input.checked),
        showCount: (visible) => {
            const text = `Showing ${visible} of ${questionIds.length} questions`
            if (count.textContent !== text) count.textContent = text
        }
    }
}
