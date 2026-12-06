import { validResourcePath } from '../resources.js'
export { gradeStandard, presentChoices, GRADER_VERSION } from './standard-1/grading.js'
export {
    buildStandardPrompts,
    buildQuestionMessages,
    PROMPT_VERSION
} from './standard-1/prompts.js'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const pointer = (path, key) => `${path}/${String(key).replaceAll('~', '~0').replaceAll('/', '~1')}`

// Validate definitions before administration or grading. Grading is exported by this handler above.
export const validateStandard = (test, { allowLegacyLevel = false } = {}) => {
    const errors = []
    const fail = (path, message) => errors.push({ path: path || '/', message })
    const object = (value, path, allowed) => {
        if (!isObject(value)) {
            fail(path, 'Expected an object.')
            return false
        }
        if (allowed) {
            for (const key of Object.keys(value)) {
                if (!allowed.includes(key)) fail(pointer(path, key), 'Unknown property.')
            }
        }
        return true
    }
    const string = (value, path, nonempty = false) => {
        if (typeof value !== 'string' || (nonempty && !value.trim())) {
            fail(path, nonempty ? 'Expected a nonempty string.' : 'Expected a string.')
        }
    }
    const scoring = (value, path) => {
        if (!object(value, path, ['correct', 'incorrect', 'skip'])) return
        for (const key of ['correct', 'incorrect', 'skip']) {
            if (!Number.isFinite(value[key])) fail(pointer(path, key), 'Expected a finite number.')
        }
    }
    if (
        !object(test, '', [
            'formatVersion',
            'id',
            'version',
            'metadata',
            'instructions',
            'scoring',
            'questions',
            'resources'
        ])
    )
        return errors
    for (const key of ['id', 'version']) string(test[key], `/${key}`, true)
    string(test.instructions, '/instructions')
    if (
        object(test.metadata, '/metadata', [
            'title',
            'description',
            'level',
            'language',
            'author',
            'references',
            'limitations',
            'categories'
        ])
    ) {
        for (const key of ['title', 'description'])
            string(test.metadata[key], `/metadata/${key}`, true)
        const { metadata } = test
        if (allowLegacyLevel) string(metadata.level, '/metadata/level', true)
        else if (
            !['elementary', 'secondary', 'undergraduate', 'postgraduate'].includes(metadata.level)
        )
            fail(
                '/metadata/level',
                'Expected one of: elementary, secondary, undergraduate, postgraduate.'
            )
        if (Object.hasOwn(metadata, 'language')) {
            string(metadata.language, '/metadata/language', true)
            if (typeof metadata.language === 'string') {
                try {
                    const locale = new Intl.Locale(metadata.language)
                    const names = new Intl.DisplayNames(['en'], {
                        type: 'language',
                        fallback: 'none'
                    })
                    if (names.of(locale.language ?? 'und') === undefined)
                        fail('/metadata/language', 'Unrecognized primary language code.')
                } catch {
                    fail(
                        '/metadata/language',
                        'Expected a Unicode BCP 47 language tag, such as en-US.'
                    )
                }
            }
        }
        if (Object.hasOwn(metadata, 'author')) string(metadata.author, '/metadata/author', true)
        if (Object.hasOwn(metadata, 'limitations')) {
            if (!Array.isArray(metadata.limitations))
                fail('/metadata/limitations', 'Expected an array of nonempty strings.')
            else
                metadata.limitations.forEach((value, index) =>
                    string(value, `/metadata/limitations/${index}`, true)
                )
        }
        if (Object.hasOwn(metadata, 'references')) {
            if (!Array.isArray(metadata.references))
                fail('/metadata/references', 'Expected an array of reference objects.')
            else
                metadata.references.forEach((reference, index) => {
                    const path = `/metadata/references/${index}`
                    if (!object(reference, path, ['title', 'url', 'note'])) return
                    string(reference.title, `${path}/title`, true)
                    string(reference.url, `${path}/url`, true)
                    if (typeof reference.url === 'string') {
                        try {
                            const url = new URL(reference.url)
                            if (
                                !/^https?:\/\//i.test(reference.url) ||
                                url.username ||
                                url.password ||
                                /\s/.test(reference.url)
                            )
                                fail(
                                    `${path}/url`,
                                    'Expected an absolute HTTP(S) URL without credentials or whitespace.'
                                )
                        } catch {
                            fail(`${path}/url`, 'Expected an absolute HTTP(S) URL.')
                        }
                    }
                    if (Object.hasOwn(reference, 'note'))
                        string(reference.note, `${path}/note`, true)
                })
        }
        if (Object.hasOwn(metadata, 'categories')) {
            if (!Array.isArray(metadata.categories))
                fail('/metadata/categories', 'Expected an array of category objects.')
            else {
                const names = new Set()
                const assigned = new Set()
                metadata.categories.forEach((category, index) => {
                    const path = `/metadata/categories/${index}`
                    if (!object(category, path, ['name', 'description', 'questionIds'])) return
                    string(category.name, `${path}/name`, true)
                    if (typeof category.name === 'string') {
                        const name = category.name.trim().toLowerCase()
                        if (name === 'uncategorized')
                            fail(
                                `${path}/name`,
                                'Uncategorized is reserved for unassigned questions.'
                            )
                        if (names.has(name)) fail(`${path}/name`, 'Category names must be unique.')
                        names.add(name)
                    }
                    if (Object.hasOwn(category, 'description'))
                        string(category.description, `${path}/description`, true)
                    if (!Array.isArray(category.questionIds) || category.questionIds.length === 0)
                        fail(`${path}/questionIds`, 'Expected a nonempty array of question IDs.')
                    if (Array.isArray(category.questionIds))
                        category.questionIds.forEach((id, questionIndex) => {
                            const idPath = `${path}/questionIds/${questionIndex}`
                            if (
                                typeof id !== 'string' ||
                                !isObject(test.questions) ||
                                !Object.hasOwn(test.questions, id)
                            ) {
                                fail(idPath, 'Question ID must reference an existing question.')
                                return
                            }
                            if (assigned.has(id))
                                fail(
                                    idPath,
                                    'A question may be assigned only once across all categories.'
                                )
                            assigned.add(id)
                        })
                })
            }
        }
    }
    scoring(test.scoring, '/scoring')
    const resources = Object.hasOwn(test, 'resources') ? test.resources : {}
    if (object(resources, '/resources')) {
        for (const [key, resource] of Object.entries(resources)) {
            const path = pointer('/resources', key)
            if (object(resource, path, ['type', 'value'])) {
                if (!['text', 'image'].includes(resource.type))
                    fail(`${path}/type`, 'Expected resource type "text" or "image".')
                string(resource.value, `${path}/value`)
                if (resource.type === 'image' && !validResourcePath(resource.value))
                    fail(`${path}/value`, 'Image resource must use a safe relative local path.')
            }
        }
    }
    if (!object(test.questions, '/questions')) return errors
    if (!Object.keys(test.questions).length)
        fail('/questions', 'At least one question is required.')
    let absoluteScoreBound = 0
    for (const [key, question] of Object.entries(test.questions)) {
        const path = pointer('/questions', key)
        if (
            object(question, path, [
                'question',
                'instructions',
                'answer',
                'explanation',
                'choices',
                'resources',
                'scoring'
            ])
        ) {
            string(question.question, `${path}/question`, true)
            if (Object.hasOwn(question, 'instructions'))
                string(question.instructions, `${path}/instructions`)
            if (Object.hasOwn(question, 'explanation'))
                string(question.explanation, `${path}/explanation`, true)
            if (Object.hasOwn(question, 'scoring')) scoring(question.scoring, `${path}/scoring`)
            const points = Object.hasOwn(question, 'scoring') ? question.scoring : test.scoring
            if (
                isObject(points) &&
                ['correct', 'incorrect', 'skip'].every((outcome) =>
                    Number.isFinite(points[outcome])
                )
            ) {
                absoluteScoreBound += Math.max(
                    Math.abs(points.correct),
                    Math.abs(points.incorrect),
                    Math.abs(points.skip)
                )
            }
            if (Object.hasOwn(question, 'resources')) {
                if (!Array.isArray(question.resources))
                    fail(`${path}/resources`, 'Expected an array of resource IDs.')
                else
                    question.resources.forEach((id, index) => {
                        if (
                            typeof id !== 'string' ||
                            !isObject(resources) ||
                            !Object.hasOwn(resources, id)
                        ) {
                            fail(
                                `${path}/resources/${index}`,
                                'Resource ID must reference an existing resource.'
                            )
                        }
                    })
            }
            const { answer } = question
            if (
                object(answer, `${path}/answer`, [
                    'type',
                    'value',
                    ...(answer?.type === 'float' ? ['tolerance'] : [])
                ])
            ) {
                const answerPath = `${path}/answer/value`
                switch (answer.type) {
                    case 'pattern':
                        string(answer.value, answerPath)
                        if (typeof answer.value === 'string') {
                            try {
                                new RegExp(answer.value)
                                new RegExp(`^(?:${answer.value})(?![\\s\\S])`)
                            } catch {
                                fail(
                                    answerPath,
                                    'Pattern or whole-response wrapper does not compile in this runtime.'
                                )
                            }
                        }
                        break
                    case 'integer':
                        if (!Number.isSafeInteger(answer.value))
                            fail(answerPath, 'Expected a safe integer number.')
                        break
                    case 'float':
                        if (!Number.isFinite(answer.value))
                            fail(answerPath, 'Expected a finite number.')
                        if (
                            Object.hasOwn(answer, 'tolerance') &&
                            (!Number.isFinite(answer.tolerance) || answer.tolerance < 0)
                        ) {
                            fail(
                                `${path}/answer/tolerance`,
                                'Expected a finite, nonnegative number.'
                            )
                        }
                        break
                    case 'choice':
                        string(answer.value, answerPath)
                        if (!Array.isArray(question.choices) || question.choices.length < 2)
                            fail(`${path}/choices`, 'At least two choices are required.')
                        if (Array.isArray(question.choices)) {
                            question.choices.forEach((choice, index) =>
                                string(choice, `${path}/choices/${index}`, true)
                            )
                            if (new Set(question.choices).size !== question.choices.length)
                                fail(`${path}/choices`, 'All choices must be distinct.')
                            if (
                                question.choices.filter((choice) => choice === answer.value)
                                    .length !== 1
                            )
                                fail(answerPath, 'Answer must match exactly one choice.')
                        }
                        break
                    default:
                        fail(`${path}/answer/type`, 'Expected pattern, integer, float, or choice.')
                }
            }
            if (Object.hasOwn(question, 'choices') && answer?.type !== 'choice')
                fail(`${path}/choices`, 'Choices are only permitted for choice answers.')
        }
    }
    if (!Number.isFinite(absoluteScoreBound))
        fail('/scoring', 'Possible examination totals exceed finite numeric range.')
    return errors
}
