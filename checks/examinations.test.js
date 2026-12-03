import test, { describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { inspectExamination } from '../src/examinations.js'

const smokeSource = await readFile(new URL('../tests/smoke.json', import.meta.url), 'utf8')

describe('Examination parsing and summaries', () => {
    test('accepts the smoke examination without validation errors', () => {
        const result = inspectExamination(smokeSource)

        assert.equal(result.valid, true)
        assert.deepEqual(result.errors, [])
    })

    test('reports 10 questions, 11 all-correct points, and 2 resources', () => {
        const result = inspectExamination(smokeSource)

        assert.deepEqual(result.summary, {
            questionCount: 10,
            allCorrectPoints: 11,
            resourceCount: 2
        })
    })

    test('bundled exams declare language and math categories cover every question exactly once', async () => {
        const source = await readFile(
            new URL('../tests/grade-5-mathematics.json', import.meta.url),
            'utf8'
        )
        const result = inspectExamination(source)
        assert.deepEqual(result.errors, [])
        assert.equal(result.valid, true)
        assert.equal(result.examination.metadata.language, 'en-US')
        assert.equal(inspectExamination(smokeSource).examination.metadata.language, 'en-US')
        assert.deepEqual(result.summary, {
            questionCount: 100,
            allCorrectPoints: 100,
            resourceCount: 0
        })
        const { categories } = result.examination.metadata
        assert.deepEqual(
            categories.map(({ name, questionIds }) => [name, questionIds.length]),
            [
                ['Whole numbers and place value', 16],
                ['Decimals', 18],
                ['Fractions', 24],
                ['Expressions and patterns', 12],
                ['Measurement and data', 14],
                ['Geometry and volume', 16]
            ]
        )
        const assigned = categories.flatMap(({ questionIds }) => questionIds)
        assert.equal(assigned.length, 100)
        assert.equal(new Set(assigned).size, 100)
        assert.deepEqual([...assigned].sort(), Object.keys(result.examination.questions).sort())
    })

    for (const source of ['{', '', '\ufeff{}']) {
        test(`rejects invalid JSON ${JSON.stringify(source)}`, () => {
            const result = inspectExamination(source)
            assert.equal(result.valid, false)
            assert.equal(result.errors[0].path, '/')
            assert.match(result.errors[0].message, /Invalid JSON/)
            assert.equal(Object.hasOwn(result, 'examination'), false)
        })
    }
    for (const source of ['null', '[]', '{}', '42', '{"formatVersion":"future"}']) {
        test(`rejects missing or unsupported format in ${source}`, () => {
            const result = inspectExamination(source)
            assert.equal(result.valid, false)
            assert.equal(result.errors[0].path, '/formatVersion')
        })
    }

    test('returns format validation errors without a summary or accepted examination', () => {
        const definition = JSON.parse(smokeSource)
        definition.questions.E4B921.choices[0] = '40'
        const result = inspectExamination(JSON.stringify(definition))
        assert.equal(result.valid, false)
        assert.ok(result.errors.some((error) => error.path === '/questions/E4B921/choices'))
        assert.equal(Object.hasOwn(result, 'summary'), false)
        assert.equal(Object.hasOwn(result, 'examination'), false)
    })

    test('counts absent resources as zero and applies fractional scoring overrides', () => {
        const definition = JSON.parse(smokeSource)
        delete definition.resources
        definition.questions = {
            first: { question: 'One?', answer: { type: 'integer', value: 1 } },
            second: {
                question: 'Two?',
                answer: { type: 'integer', value: 2 },
                scoring: { correct: -0.5, incorrect: 2, skip: 0 }
            }
        }
        definition.scoring.correct = 1.25
        const result = inspectExamination(JSON.stringify(definition))
        assert.equal(result.valid, true)
        assert.deepEqual(result.summary, {
            questionCount: 2,
            allCorrectPoints: 0.75,
            resourceCount: 0
        })
        assert.deepEqual(result.examination, definition)
    })

    test('uses ordinary JSON last-member-wins parsing', () => {
        const result = inspectExamination(
            smokeSource.replace(
                '"formatVersion": "standard-1"',
                '"formatVersion": "unsupported", "formatVersion": "standard-1"'
            )
        )
        assert.equal(result.valid, true)
        assert.equal(result.examination.formatVersion, 'standard-1')
    })

    test('rejects JSON numeric overflow without coercion', () => {
        const result = inspectExamination(smokeSource.replace('1.75', '1e309'))
        assert.equal(result.valid, false)
        assert.ok(result.errors.some((error) => error.path === '/questions/C92D14/answer/value'))
    })
})
