import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import crypto from 'node:crypto'
import { syncBuiltinESMExports } from 'node:module'
import { prepareExamination } from '../src/preparation.js'
import { gradeStandard, buildQuestionMessages } from '../src/formats/standard-1.js'

const source = await readFile(new URL('../tests/smoke.json', import.meta.url), 'utf8')
const definition = () => JSON.parse(source)
const withDefinition = (examination, settings) =>
    prepareExamination(JSON.stringify(examination), settings)

describe('Examination preparation', () => {
    test('prepares the smoke defaults with immutable source, evidence, and public prompts', () => {
        const prepared = prepareExamination(source)
        const { snapshot, plan, prompts } = prepared
        assert.equal(snapshot.sourceText, source)
        assert.deepEqual(snapshot.definition, definition())
        assert.equal(
            snapshot.fingerprint.value,
            crypto.createHash('sha256').update(source).digest('hex')
        )
        assert.match(snapshot.snapshotId, /^[0-9a-f-]{36}$/)
        assert.match(plan.planId, /^[0-9a-f-]{36}$/)
        assert.notEqual(plan.planId, snapshot.snapshotId)
        assert.equal(plan.snapshotId, snapshot.snapshotId)
        assert.deepEqual(snapshot.source, { reference: null, revision: null })
        assert.deepEqual(plan.selection, { mode: 'all', requestedIds: [], sampleSize: null })
        assert.deepEqual(plan.questionSequence, Object.keys(definition().questions))
        assert.deepEqual(
            plan.questions.map(({ questionId }) => questionId),
            plan.questionSequence
        )
        assert.equal(plan.scope, 'full')
        assert.equal(plan.allowSkip, false)
        assert.equal(plan.conversation, 'independent')
        assert.deepEqual(plan.randomization, { method: 'none', seed: null })
        assert.equal(prepared.allCorrectPoints, 11)
        assert.equal(prepared.plannedRequestCount, 20)
        assert.equal(prompts.promptVersion, 'standard-1-prompt-3')
        assert.equal(prompts.questions.length, 10)
        assert.throws(() => plan.questionSequence.reverse(), TypeError)
        assert.throws(() => {
            snapshot.definition.scoring.correct = 99
        }, TypeError)
        assert.throws(() => {
            plan.questions[0].scoring.correct = 99
        }, TypeError)
        assert.throws(() => {
            prompts.questions[0].content = 'changed'
        }, TypeError)
    })

    test('fingerprints source text rather than its parsed serialization', () => {
        const compact = JSON.stringify(definition())
        const first = prepareExamination(compact)
        const second = prepareExamination(`\r\n${compact}\r\n`)
        assert.deepEqual(first.snapshot.definition, second.snapshot.definition)
        assert.notEqual(first.snapshot.fingerprint.value, second.snapshot.fingerprint.value)
        assert.equal(second.snapshot.sourceText, `\r\n${compact}\r\n`)
    })

    test('explicit IDs define membership, retain requested order as evidence, and copy settings', () => {
        const requestedIds = ['B832F1', 'E4B921']
        const prepared = prepareExamination(source, {
            selection: { mode: 'ids', requestedIds },
            conversation: 'shared',
            allowSkip: true
        })
        requestedIds.push('A7C2F9')
        assert.deepEqual(prepared.plan.questionSequence, ['E4B921', 'B832F1'])
        assert.deepEqual(prepared.plan.selection.requestedIds, ['B832F1', 'E4B921'])
        assert.equal(prepared.plan.scope, 'subset')
        assert.equal(prepared.plan.allowSkip, true)
        assert.equal(prepared.allCorrectPoints, 3)
        assert.equal(prepared.plannedRequestCount, 3)
        assert.deepEqual(prepared.plan.questions[1].scoring, {
            correct: 2,
            incorrect: -0.5,
            skip: -0.25
        })
        assert.deepEqual(prepared.plan.questions[1].choices, [])
    })

    test('full scope depends on membership rather than selection mode', () => {
        assert.equal(
            prepareExamination(source, {
                selection: {
                    mode: 'ids',
                    requestedIds: Object.keys(definition().questions).reverse()
                }
            }).plan.scope,
            'full'
        )
        const prepared = prepareExamination(source, {
            selection: { mode: 'sample', sampleSize: 10 },
            conversation: 'shared'
        })
        assert.equal(prepared.plan.scope, 'full')
        assert.equal(prepared.plannedRequestCount, 11)
        assert.deepEqual(prepared.plan.questionSequence, Object.keys(definition().questions))
    })

    test('samples without replacement and restores object iteration order', () => {
        for (const sampleSize of [1, 4, 10]) {
            const { plan } = prepareExamination(source, {
                selection: { mode: 'sample', sampleSize }
            })
            assert.equal(plan.questionSequence.length, sampleSize)
            assert.equal(new Set(plan.questionSequence).size, sampleSize)
            assert.deepEqual(
                plan.questionSequence,
                Object.keys(definition().questions).filter((id) =>
                    plan.questionSequence.includes(id)
                )
            )
            assert.deepEqual(plan.randomization, {
                method: 'native-unseeded-fisher-yates-1',
                seed: null
            })
            assert.deepEqual(plan.selection, { mode: 'sample', requestedIds: [], sampleSize })
        }
    })

    test('uses Fisher-Yates bounded native draws for sampling and presentation', (context) => {
        const limits = []
        context.mock.method(crypto, 'randomInt', (limit) => {
            limits.push(limit)
            return 0
        })
        syncBuiltinESMExports()
        try {
            const sampled = prepareExamination(source, {
                selection: { mode: 'sample', sampleSize: 2 }
            })
            assert.deepEqual(limits, [10, 9, 8, 7, 6, 5, 4, 3, 2])
            assert.deepEqual(sampled.plan.questionSequence, ['F3D804', 'D19B76'])
            limits.length = 0
            const shuffled = prepareExamination(source, {
                selection: { mode: 'ids', requestedIds: ['E4B921', 'B832F1'] },
                questionOrder: 'shuffled',
                choiceOrder: 'shuffled'
            })
            assert.deepEqual(limits, [2, 4, 3, 2])
            assert.deepEqual(shuffled.plan.questionSequence, ['B832F1', 'E4B921'])
            assert.deepEqual(shuffled.plan.questions[1].choices, [
                { label: 'A', originalIndex: 1, text: '40' },
                { label: 'B', originalIndex: 2, text: '42' },
                { label: 'C', originalIndex: 3, text: '48' },
                { label: 'D', originalIndex: 0, text: '36' }
            ])
        } finally {
            context.mock.restoreAll()
            syncBuiltinESMExports()
        }
    })

    test('handles integer-like and unusual own-property question and resource IDs', () => {
        const examination = definition()
        const question = examination.questions.B832F1
        examination.questions = JSON.parse(
            JSON.stringify({
                10: question,
                2: question,
                constructor: question,
                ['__proto__']: question,
                'a/b~c': question,
                '': question
            })
        )
        examination.resources = { ['__proto__']: { type: 'text', value: 'Own resource' } }
        Object.values(examination.questions).forEach((item) => {
            item.resources = ['__proto__']
        })
        const prepared = withDefinition(examination)
        assert.deepEqual(prepared.plan.questionSequence, [
            '2',
            '10',
            'constructor',
            '__proto__',
            'a/b~c',
            ''
        ])
        assert.match(prepared.prompts.questions[3].content, /Passage 1:\nOwn resource/)
        assert.deepEqual(
            withDefinition(examination, {
                selection: { mode: 'ids', requestedIds: ['__proto__', 'constructor'] }
            }).plan.questionSequence,
            ['constructor', '__proto__']
        )
    })

    for (const settings of [
        null,
        [],
        3,
        { extra: true },
        { questionOrder: null },
        { questionOrder: 'random' },
        { choiceOrder: 'random' },
        { conversation: 'other' },
        { allowSkip: 1 },
        { selection: null },
        { selection: [] },
        { selection: { mode: 'all', extra: true } },
        { selection: {} },
        { selection: { mode: 'other' } },
        { selection: { mode: 'all', requestedIds: 'x' } },
        { selection: { mode: 'all', requestedIds: ['A7C2F9'] } },
        { selection: { mode: 'ids', requestedIds: ['A7C2F9'], sampleSize: 1 } }
    ]) {
        test(`rejects invalid settings ${JSON.stringify(settings)}`, () =>
            assert.throws(() => prepareExamination(source, settings), TypeError))
    }
    for (const requestedIds of [
        [],
        ['missing'],
        ['toString'],
        [''],
        [1],
        ['A7C2F9', 'A7C2F9'],
        new Array(1)
    ]) {
        test(`rejects invalid selection ${JSON.stringify(requestedIds)}`, () =>
            assert.throws(
                () => prepareExamination(source, { selection: { mode: 'ids', requestedIds } }),
                /question IDs/
            ))
    }
    for (const sampleSize of [null, 0, -1, 1.5, 11, '2', Infinity, Number.MAX_SAFE_INTEGER + 1]) {
        test(`rejects sample size ${sampleSize}`, () =>
            assert.throws(
                () => prepareExamination(source, { selection: { mode: 'sample', sampleSize } }),
                /Sample size/
            ))
    }
    test('rejects nontext, malformed JSON, unsupported formats, and invalid unselected questions', () => {
        assert.throws(() => prepareExamination({}), /source must be text/)
        for (const invalid of [
            '{',
            `\uFEFF${source}`,
            source.replace('standard-1', 'unsupported')
        ]) {
            assert.throws(
                () => prepareExamination(invalid),
                (error) => error instanceof TypeError && error.errors.length > 0
            )
        }
        const examination = definition()
        examination.questions.B832F1.answer.value = 'bad'
        assert.throws(
            () =>
                withDefinition(examination, {
                    selection: { mode: 'ids', requestedIds: ['E4B921'] }
                }),
            (error) => error.errors.some(({ path }) => path === '/questions/B832F1/answer/value')
        )
    })
    test('rejects possible score overflow and accepts finite boundary totals', () => {
        const examination = definition()
        examination.scoring.correct = Number.MAX_VALUE
        assert.throws(
            () => withDefinition(examination),
            (error) => error.errors.some(({ path }) => path === '/scoring')
        )
        examination.questions = { only: examination.questions.A7C2F9 }
        assert.equal(withDefinition(examination).allCorrectPoints, Number.MAX_VALUE)
        examination.questions.second = examination.questions.only
        examination.scoring = { correct: 0, incorrect: -Number.MAX_VALUE, skip: 0 }
        assert.throws(() => withDefinition(examination), /Invalid examination/)
    })

    test('rejects overflow introduced by rounding in the prepared sequence', (context) => {
        context.mock.method(crypto, 'randomInt', () => 0)
        syncBuiltinESMExports()
        try {
            for (const outcome of ['correct', 'incorrect']) {
                const examination = definition()
                const question = examination.questions.B71E42
                examination.questions = Object.fromEntries(
                    [Number.MAX_VALUE, 2 ** 969, 2 ** 969].map((value, index) => [
                        String(index),
                        {
                            ...question,
                            scoring: { correct: 0, incorrect: 0, skip: 0, [outcome]: value }
                        }
                    ])
                )
                // Individually adding the tiny values rounds down; combining them first overflows.
                assert.ok(Number.isFinite(withDefinition(examination).allCorrectPoints))
                assert.throws(
                    () => withDefinition(examination, { questionOrder: 'shuffled' }),
                    /prepared totals/
                )
            }
        } finally {
            context.mock.restoreAll()
            syncBuiltinESMExports()
        }
    })

    test('all four conversation/choice combinations grade supplied smoke answers with the prepared mapping', async () => {
        const supplied = {
            A7C2F9: 'Abraham Lincoln',
            F3D804: 'Na',
            D19B76: 'grey',
            B71E42: '-5',
            B832F1: '6',
            C92D14: '1.75',
            E60C83: '2.5'
        }
        for (const conversation of ['independent', 'shared']) {
            for (const choiceOrder of ['authored', 'shuffled']) {
                const prepared = prepareExamination(source, { conversation, choiceOrder })
                let points = 0
                const answers = []
                for (const [index, item] of prepared.plan.questions.entries()) {
                    const question = prepared.snapshot.definition.questions[item.questionId]
                    const answer = item.choices.length
                        ? item.choices.find(({ text }) => text === question.answer.value).label
                        : supplied[item.questionId]
                    const messages = buildQuestionMessages(
                        prepared.prompts,
                        index,
                        ' supplied acknowledgment \n',
                        conversation === 'shared' ? answers : []
                    )
                    assert.equal(messages.length, conversation === 'shared' ? 3 + index * 2 : 3)
                    assert.equal(messages.at(-1).content, prepared.prompts.questions[index].content)
                    for (const choice of item.choices)
                        assert.ok(
                            messages.at(-1).content.includes(`${choice.label}. ${choice.text}`)
                        )
                    const grade = await gradeStandard({
                        question,
                        scoring: item.scoring,
                        rawAnswer: answer,
                        choiceOrder: item.choices.map(({ originalIndex }) => originalIndex)
                    })
                    assert.equal(grade.outcome, 'correct')
                    assert.deepEqual(grade.choices, item.choices)
                    points += grade.points
                    answers.push(answer)
                }
                assert.equal(points, 11)
            }
        }
    })
})
