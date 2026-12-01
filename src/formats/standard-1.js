export { gradeStandard, presentChoices, GRADER_VERSION } from './standard-1/grading.js'
export {
    buildStandardPrompts,
    buildQuestionMessages,
    PROMPT_VERSION
} from './standard-1/prompts.js'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const pointer = (path, key) => `${path}/${String(key).replaceAll('~', '~0').replaceAll('/', '~1')}`

// Validate definitions before administration or grading. Grading is exported by this handler above.
export const validateStandard = (test) => {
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
    if (object(test.metadata, '/metadata')) {
        for (const key of ['title', 'description', 'level'])
            string(test.metadata[key], `/metadata/${key}`, true)
    }
    scoring(test.scoring, '/scoring')
    const resources = Object.hasOwn(test, 'resources') ? test.resources : {}
    if (object(resources, '/resources')) {
        for (const [key, resource] of Object.entries(resources)) {
            const path = pointer('/resources', key)
            if (object(resource, path, ['type', 'value'])) {
                if (resource.type !== 'text') fail(`${path}/type`, 'Expected resource type "text".')
                string(resource.value, `${path}/value`)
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
                'choices',
                'resources',
                'scoring'
            ])
        ) {
            string(question.question, `${path}/question`, true)
            if (Object.hasOwn(question, 'instructions'))
                string(question.instructions, `${path}/instructions`)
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
