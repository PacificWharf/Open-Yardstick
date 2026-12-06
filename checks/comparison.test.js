import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { buildRunComparison } from '../src/comparison.js'

const fixture = (
    runId,
    outcomes = [
        ['B', 'incorrect'],
        ['A', 'correct'],
        ['C', 'skipped']
    ]
) => ({
    snapshot: {
        id: 'exam',
        version: '1',
        formatVersion: 'standard-1',
        definition: {
            metadata: {
                title: 'Example',
                categories: [
                    { name: 'Group', questionIds: ['B', 'A'] },
                    { name: 'Empty', questionIds: ['Z'] }
                ]
            },
            questions: Object.fromEntries(
                ['A', 'B', 'C', 'D', 'Z', '__proto__', ''].map((id) => [
                    id,
                    { question: id, answer: { type: 'integer', value: 1 } }
                ])
            )
        }
    },
    configuration: {
        model: 'example',
        url: 'http://localhost:8080/v1/chat/completions',
        generationParameters: {},
        requestTimeoutMs: 300000,
        promptVersion: 'prompt',
        graderVersion: 'grader',
        gradingLimits: { depth: 1 },
        floatDefaults: { tolerance: 0 }
    },
    history: { status: 'completed', saving: false, settling: false },
    run: {
        runId,
        startedAt: null,
        summary: { points: { finalScore: 1 } },
        questions: outcomes.map(([questionId, outcome]) => ({
            questionId,
            outcome,
            rawAnswer: ' 1 ',
            gradingInput: '1',
            grading: { reason: 'match', tentative: null },
            points: outcome === 'correct' ? 1 : 0
        }))
    },
    plan: {
        conversation: 'independent',
        allowSkip: true,
        selection: { mode: 'all' },
        questionOrder: 'default',
        choiceOrder: 'authored',
        questionSequence: outcomes.map(([id]) => id),
        questions: outcomes.map(([questionId]) => ({ questionId, choices: [] }))
    },
    annotations: [],
    publicationSuitable: true
})

describe('Saved run comparison', () => {
    test('compares four runs, groups a union in exact ID order, and leaves evidence unchanged', () => {
        const entries = [
            fixture('1'),
            fixture('2'),
            fixture('3', [
                ['C', 'incorrect'],
                ['A', 'incorrect'],
                ['B', 'incorrect']
            ]),
            fixture('4', [['A', 'correct']])
        ]
        const before = structuredClone(entries)
        const result = buildRunComparison(entries)
        assert.deepEqual(entries, before)
        assert.deepEqual(
            result.runs.map(({ runId }) => runId),
            ['1', '2', '3', '4']
        )
        assert.deepEqual(
            result.groups.map(({ name, questions }) => [
                name,
                questions.map(({ questionId }) => questionId)
            ]),
            [
                ['Group', ['A', 'B']],
                ['Uncategorized', ['C']]
            ]
        )
        const [a, b] = result.groups[0].questions
        assert.deepEqual(
            a.cells.map(({ state }) => state),
            ['correct', 'correct', 'incorrect', 'correct']
        )
        assert.equal(a.incorrect, 1)
        assert.equal(a.graded, 4)
        assert.equal(a.mixed, true)
        assert.equal(a.alwaysIncorrect, false)
        assert.equal(b.incorrect, 3)
        assert.equal(b.graded, 3)
        assert.equal(b.alwaysIncorrect, true)
        assert.equal(b.mixed, false)
        assert.deepEqual(b.cells[3], { state: 'omitted' })
        assert.equal(a.cells[0].position, 2)
        assert.equal(a.cells[2].position, 2)
        assert.equal(a.cells[0].rawAnswer, ' 1 ')
        assert.equal(result.groups[1].questions[0].graded, 3)
        assert.deepEqual(result.differences, ['Question selection', 'Question sequence'])
        assert.deepEqual(
            result.groups.map(({ summaries }) => summaries),
            [
                [
                    { correct: 1, graded: 2 },
                    { correct: 1, graded: 2 },
                    { correct: 0, graded: 2 },
                    { correct: 1, graded: 1 }
                ],
                [
                    { correct: 0, graded: 1 },
                    { correct: 0, graded: 1 },
                    { correct: 0, graded: 1 },
                    { correct: 0, graded: 0 }
                ]
            ]
        )
    })
    test('separates ungraded from omitted, includes skips, and requires two grades for always incorrect', () => {
        const first = fixture('1', [
            ['A', null],
            ['B', 'incorrect'],
            ['C', 'skipped']
        ])
        first.history.status = 'interrupted'
        const second = fixture('2', [
            ['A', null],
            ['C', null]
        ])
        second.history.status = 'failed'
        const result = buildRunComparison([first, second])
        const [a, b] = result.groups[0].questions
        assert.equal(a.graded, 0)
        assert.equal(a.mixed, false)
        assert.equal(a.alwaysIncorrect, false)
        assert.equal(a.cells[0].state, 'ungraded')
        assert.equal(b.graded, 1)
        assert.equal(b.alwaysIncorrect, false)
        assert.equal(result.groups[1].questions[0].graded, 1)
        assert.equal(result.groups[1].questions[0].incorrect, 0)
        assert.equal(result.groups[1].questions[0].mixed, false)
        assert.deepEqual(
            result.groups.map(({ summaries }) => summaries),
            [
                [
                    { correct: 0, graded: 1 },
                    { correct: 0, graded: 0 }
                ],
                [
                    { correct: 0, graded: 1 },
                    { correct: 0, graded: 0 }
                ]
            ]
        )
    })
    test('handles absent/empty categories and opaque IDs, including prototype names and empty IDs', () => {
        for (const categories of [undefined, []]) {
            const entries = [
                fixture('1', [
                    ['__proto__', 'correct'],
                    ['', 'incorrect'],
                    ['C', null]
                ]),
                fixture('2', [['C', 'correct']])
            ]
            for (const entry of entries) entry.snapshot.definition.metadata.categories = categories
            const result = buildRunComparison(entries)
            assert.deepEqual(
                result.groups.map(({ name }) => name),
                ['Uncategorized']
            )
            assert.deepEqual(
                result.groups[0].questions.map(({ questionId }) => questionId),
                ['', 'C', '__proto__']
            )
        }
    })
    test('accepts object property reorder, differing model/administration conditions, and preserved choice mappings', () => {
        const first = fixture('1')
        const second = fixture('2')
        const { definition } = second.snapshot
        second.snapshot.definition = {
            questions: definition.questions,
            metadata: definition.metadata
        }
        second.configuration.generationParameters = { temperature: 0, top_p: 1 }
        first.configuration.generationParameters = { top_p: 1, temperature: 0 }
        assert.deepEqual(buildRunComparison([first, second]).differences, [])
        second.configuration.model = 'other'
        second.plan.conversation = 'shared'
        second.plan.allowSkip = false
        second.plan.questions[0].choices = [{ label: 'A', text: 'one' }]
        first.plan.questions[0].choices = [{ label: 'B', text: 'one' }]
        const result = buildRunComparison([first, second])
        assert.deepEqual(result.differences, [
            'Model',
            'Conversation mode',
            'SKIP policy',
            'Presented choices'
        ])
        assert.deepEqual(
            result.groups[0].questions[1].cells.map(({ choices }) => choices[0].label),
            ['B', 'A']
        )
    })
    test('rejects incompatible exam identity/content/metadata and grader settings', () => {
        const edits = [
            (entry) => {
                entry.snapshot.id = 'other'
            },
            (entry) => {
                entry.snapshot.version = '2'
            },
            (entry) => {
                entry.snapshot.formatVersion = 'other'
            },
            (entry) => {
                entry.snapshot.definition.questions.A.answer.value = 2
            },
            (entry) => {
                entry.snapshot.definition.metadata.title = 'Other'
            },
            (entry) => {
                entry.snapshot.definition.metadata.categories.reverse()
            }
        ]
        for (const edit of edits) {
            const changed = fixture('2')
            edit(changed)
            assert.throws(
                () => buildRunComparison([fixture('1'), changed]),
                /different examination/
            )
        }
        for (const key of ['graderVersion', 'gradingLimits', 'floatDefaults']) {
            const changed = fixture('2')
            changed.configuration[key] = 'different'
            assert.throws(() => buildRunComparison([fixture('1'), changed]), /different grading/)
        }
    })
    test('rejects insufficient/duplicate runs and unsettled history while accepting settled terminal states', () => {
        for (const entries of [[], [fixture('1')]])
            assert.throws(() => buildRunComparison(entries), /at least two/)
        assert.throws(() => buildRunComparison([fixture('1'), fixture('1')]), /only once/)
        for (const history of [
            { status: 'pending' },
            { status: 'running' },
            { status: 'completed', saving: true },
            { status: 'completed', settling: true }
        ]) {
            const entry = fixture('1')
            entry.history = history
            assert.throws(() => buildRunComparison([entry, fixture('2')]), /not settled/)
        }
        for (const status of ['completed', 'cancelled', 'failed', 'interrupted']) {
            const entry = fixture('1')
            entry.history.status = status
            assert.equal(buildRunComparison([entry, fixture('2')]).runs[0].status, status)
        }
    })
})

test('comparison separates request errors from grades and reports changed error policy', () => {
    const first = fixture('1', [
        ['A', 'errored'],
        ['B', 'correct']
    ])
    first.configuration.questionErrorPolicy = 'continue'
    const other = fixture('2', [
        ['A', 'correct'],
        ['B', 'correct']
    ])
    const result = buildRunComparison([first, other])
    assert.ok(result.differences.includes('Question error policy'))
    const row = result.groups[0].questions.find((q) => q.questionId === 'A')
    assert.equal(row.cells[0].state, 'errored')
    assert.equal(row.graded, 1)
    assert.equal(row.incorrect, 0)
    assert.deepEqual(result.groups[0].summaries, [
        { correct: 1, graded: 1 },
        { correct: 2, graded: 2 }
    ])
})
