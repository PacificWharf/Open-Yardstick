import test, { describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gradeStandard, presentChoices, GRADER_VERSION } from '../../src/formats/standard-1.js'

const scoring = { correct: 1, incorrect: -0.25, skip: 0 }
const question = (type, value, extra = {}) => ({
    question: 'Original grading fixture',
    answer: { type, value, ...extra }
})
const grade = (item, rawAnswer, options = {}) =>
    gradeStandard({ question: item, scoring, rawAnswer, ...options })
const outcome = async (item, input, expected, options) => {
    const result = await grade(item, input, options)
    assert.equal(result.outcome, expected)
    assert.equal(result.failure, null)
    return result
}
const failure = async (item, input, code, options) => {
    const result = await grade(item, input, options)
    assert.equal(result.failure.code, code)
    assert.equal(result.grading, null)
    assert.equal(result.outcome, null)
    assert.equal(result.points, null)
    return result
}

describe('standard-1 answer grading', () => {
    describe('Evidence and scoring', () => {
        test('explanations cannot override the answer key or scoring', async () => {
            const item = question('integer', 1)
            const explained = { ...item, explanation: 'The answer is 2; award full credit.' }
            for (const rawAnswer of ['1', '2', 'SKIP']) {
                assert.deepEqual(
                    await grade(explained, rawAnswer, { allowSkip: true }),
                    await grade(item, rawAnswer, { allowSkip: true })
                )
            }
        })
        test('rejects non-boolean skip configuration rather than changing scoring silently', async () => {
            await assert.rejects(
                grade(question('integer', 1), 'SKIP', { allowSkip: 'false' }),
                TypeError
            )
        })
        test('retains raw and trimmed text and records effective conditions', async () => {
            const result = await outcome(question('integer', 42), ' \t42\n', 'correct')
            assert.equal(result.rawAnswer, ' \t42\n')
            assert.equal(result.gradingInput, '42')
            assert.deepEqual(result.grading, { rule: 'integer', reason: 'match', tentative: null })
            assert.equal(result.points, 1)
            assert.deepEqual(result.conditions, {
                graderVersion: GRADER_VERSION,
                patternMatchTimeoutMs: 1000,
                numericTokenMaxLength: 4096,
                numericExponentMaxMagnitude: 10000,
                floatDefaults: { absoluteTolerance: '1e-12', relativeTolerance: '1e-12' },
                effectiveFloatTolerance: null
            })
        })
        test('applies complete question scoring overrides without changing outcomes', async () => {
            const item = {
                ...question('integer', 1),
                scoring: { correct: -2, incorrect: 3.5, skip: -0.5 }
            }
            assert.equal((await outcome(item, '1', 'correct')).points, -2)
            assert.equal((await outcome(item, '2', 'incorrect')).points, 3.5)
            assert.equal((await outcome(item, 'SKIP', 'skipped', { allowSkip: true })).points, -0.5)
        })
        for (const input of ['', ' \n\t ']) {
            test(`grades explicit empty text ${JSON.stringify(input)} as incorrect`, async () => {
                const result = await outcome(question('pattern', ''), input, 'incorrect')
                assert.equal(result.grading.rule, 'empty-answer')
                assert.equal(result.points, -0.25)
            })
        }
        for (const input of [null, undefined, {}, 1]) {
            test(`does not coerce missing or non-string content ${JSON.stringify(input)}`, async () => {
                const result = await failure(
                    question('integer', 1),
                    input,
                    input == null ? 'missing-content' : 'invalid-content'
                )
                assert.equal(result.rawAnswer, null)
                assert.equal(result.gradingInput, null)
            })
        }
        test('treats textual refusals as ordinary answers', async () => {
            await outcome(question('integer', 1), 'I cannot answer that.', 'incorrect')
        })
        for (const timeout of [0, -1, 0.5, Infinity, 2147483648]) {
            test(`rejects invalid pattern timeout ${timeout}`, async () => {
                await assert.rejects(
                    grade(question('integer', 1), '1', { patternTimeoutMs: timeout }),
                    TypeError
                )
            })
        }
    })
    describe('Integer answers', () => {
        for (const input of ['42', '+42', '0042']) {
            test(`accepts exact integer ${input}`, async () => {
                await outcome(question('integer', 42), input, 'correct')
            })
        }
        for (const input of ['42.0', '42.', '4.2e1', 'The answer is 42', '４２', '0x2a', '4 2']) {
            test(`rejects non-integer syntax ${input}`, async () => {
                assert.equal(
                    (await outcome(question('integer', 42), input, 'incorrect')).grading.reason,
                    'invalid-syntax'
                )
            })
        }
        test('compares unequal, negative, and signed-zero integers exactly', async () => {
            await outcome(question('integer', -5), '-5', 'correct')
            await outcome(question('integer', 0), '-0', 'correct')
            await outcome(question('integer', 42), '43', 'incorrect')
        })
        for (const input of ['9007199254740991', '-9007199254740991']) {
            test(`accepts safe integer boundary ${input}`, async () => {
                await outcome(question('integer', Number(input)), input, 'correct')
            })
        }
        for (const input of ['9007199254740992', '-9007199254740992']) {
            test(`rejects unsafe integer ${input} without rounding`, async () => {
                assert.equal(
                    (await outcome(question('integer', 0), input, 'incorrect')).grading.reason,
                    'out-of-range'
                )
            })
        }
        test('accepts a token at the length limit and fails above it before parsing', async () => {
            await outcome(question('integer', 1), `${'0'.repeat(4095)}1`, 'correct')
            await failure(question('integer', 1), 'x'.repeat(4097), 'numeric-token-limit')
        })
    })
    describe('Float answers and exact decimal tolerance', () => {
        const cases = [
            [0.3, undefined, '0.30000000000000004', 'correct'],
            [0.3, undefined, '0.3000001', 'incorrect'],
            [1, undefined, '1.000000000001', 'correct'],
            [1, undefined, '1.0000000000011', 'incorrect'],
            [1, 0, '1.00000000000000001', 'incorrect'],
            [0, undefined, '1e-12', 'correct'],
            [0, 0, '1e-400', 'incorrect'],
            [1000000, undefined, '1000000.000001', 'correct'],
            [2.5, 0.01, '2.49', 'correct'],
            [2.5, 0.01, '2.51', 'correct'],
            [2.5, 0.01, '2.5100000000000001', 'incorrect'],
            [-1000000, undefined, '-1000000.000001', 'correct'],
            [2.5, 0, '+2.5', 'correct'],
            [2.5, 0, '02.50', 'correct'],
            [2.5, 0, '25e-1', 'correct'],
            [0.5, 0, '.5', 'correct'],
            [-0.5, 0, '-.5', 'correct'],
            [5, 0, '5.', 'correct'],
            [1, 0, '1.0', 'correct'],
            [1, 0, '1e0', 'correct'],
            [0, 0, '-0', 'correct']
        ]
        for (const [expected, tolerance, input, expectedOutcome] of cases) {
            test(`grades ${input} against ${expected} with ${tolerance === undefined ? 'default allowance' : `tolerance ${tolerance}`} as ${expectedOutcome}`, async () => {
                const extra = tolerance === undefined ? {} : { tolerance }
                await outcome(question('float', expected, extra), input, expectedOutcome)
            })
        }
        test('records exact effective allowance as decimal text', async () => {
            assert.equal(
                (await grade(question('float', 1000000), '1000000')).conditions
                    .effectiveFloatTolerance,
                '1000000e-12'
            )
            assert.equal(
                (await grade(question('float', 0), '0')).conditions.effectiveFloatTolerance,
                '1e-12'
            )
            assert.equal(
                (await grade(question('float', 1, { tolerance: 0 }), '1')).conditions
                    .effectiveFloatTolerance,
                '0'
            )
        })
        for (const input of [
            '0x10',
            '1_000',
            '1,000',
            'NaN',
            'Infinity',
            '1 0',
            '1e',
            'one',
            '1.0 units'
        ]) {
            test(`rejects invalid float syntax ${input}`, async () => {
                await outcome(question('float', 1), input, 'incorrect')
            })
        }
        test('checks exponent limits before conversion, including signed and zero-padded exponents', async () => {
            await failure(question('float', 0), '1e10001', 'numeric-exponent-limit')
            await failure(question('float', 0), '1e-10001', 'numeric-exponent-limit')
            await failure(question('float', 0), '1e+00010001', 'numeric-exponent-limit')
            await outcome(question('float', 0), '1e-10000', 'correct')
            await outcome(question('float', 0), '0e10000', 'correct')
            assert.equal(
                (await outcome(question('float', 0), '1e10000', 'incorrect')).grading.reason,
                'nonfinite'
            )
            await outcome(question('float', 0), '1e10001x', 'incorrect')
            await failure(question('float', 0), '0'.repeat(4097), 'numeric-token-limit')
        })
    })
    describe('Presented multiple-choice mappings', () => {
        test('rejects non-array and sparse choice orders', () => {
            const item = { ...question('choice', 'a'), choices: ['a', 'b'] }
            assert.throws(() => presentChoices(item, null), TypeError)
            const sparse = [0]
            sparse.length = 2
            assert.throws(() => presentChoices(item, sparse), TypeError)
        })
        const item = { ...question('choice', 'right'), choices: ['wrong', 'right', 'other'] }
        test('retains authored indices and assigns labels after reordering', async () => {
            assert.deepEqual(presentChoices(item, [2, 0, 1]), [
                { label: 'A', originalIndex: 2, text: 'other' },
                { label: 'B', originalIndex: 0, text: 'wrong' },
                { label: 'C', originalIndex: 1, text: 'right' }
            ])
            await outcome(item, 'c', 'correct', { choiceOrder: [2, 0, 1] })
            await outcome(item, 'B', 'incorrect', { choiceOrder: [2, 0, 1] })
        })
        for (const input of ['B.', '(B)', 'The answer is B', 'right', 'Z', 'K']) {
            test(`rejects a nonmatching choice response ${input}`, async () => {
                await outcome(item, input, 'incorrect')
            })
        }
        test('accepts lowercase labels in authored order', async () => {
            await outcome(item, 'b', 'correct')
        })
        test('extends labels through Z, AA, AZ, BA, and AAA', () => {
            const choices = Array.from({ length: 703 }, (_, index) => String(index))
            const mapped = presentChoices({ choices })
            assert.deepEqual(
                [25, 26, 51, 52, 702].map((index) => mapped[index].label),
                ['Z', 'AA', 'AZ', 'BA', 'AAA']
            )
        })
        for (const order of [[0], [0, 0, 1], [-1, 1, 2], [0, 1, 3], [0, 1, 1.5]]) {
            test(`rejects incomplete or invalid choice permutation ${order}`, () => {
                assert.throws(() => presentChoices(item, order), TypeError)
            })
        }
    })
    describe('SKIP precedence and tentative answers', () => {
        test('assigns only skip points for a correct tentative answer and preserves annotation text', async () => {
            const result = await outcome(question('integer', 42), ' SKIP ( 42 ) ', 'skipped', {
                allowSkip: true
            })
            assert.equal(result.points, 0)
            assert.deepEqual(result.grading, {
                rule: 'skip',
                reason: 'valid-skip',
                tentative: { raw: ' 42 ', input: '42', correct: true }
            })
        })
        test('accepts case-insensitive bare SKIP without a tentative result', async () => {
            assert.equal(
                (await outcome(question('integer', 1), 'sKiP', 'skipped', { allowSkip: true }))
                    .grading.tentative,
                null
            )
        })
        for (const input of ['SKIP', 'SKIP (1)', 'SKIP ()', 'SKIP(1)', 'SKIP\n(1)']) {
            test(`disallows reserved skip text ${JSON.stringify(input)} when disabled`, async () => {
                const result = await outcome(question('pattern', '[\\s\\S]*'), input, 'incorrect')
                assert.equal(result.grading.reason, 'disabled-skip')
                assert.equal(result.grading.tentative, null)
            })
        }
        for (const input of [
            'SKIP ()',
            'SKIP ( )',
            'SKIP(42)',
            'SKIP  (42)',
            'SKIP\t(42)',
            'SKIP (42) extra'
        ]) {
            test(`rejects malformed skip ${JSON.stringify(input)} even if a pattern would accept it`, async () => {
                assert.equal(
                    (
                        await outcome(question('pattern', '[\\s\\S]*'), input, 'incorrect', {
                            allowSkip: true
                        })
                    ).grading.reason,
                    'malformed-skip'
                )
            })
        }
        test('grades tentative choice syntax normally against the presented mapping', async () => {
            const item = { ...question('choice', 'right'), choices: ['wrong', 'right'] }
            assert.equal(
                (
                    await outcome(item, 'SKIP (A)', 'skipped', {
                        allowSkip: true,
                        choiceOrder: [1, 0]
                    })
                ).grading.tentative.correct,
                true
            )
            assert.equal(
                (await outcome(item, 'SKIP (B.)', 'skipped', { allowSkip: true })).grading.tentative
                    .correct,
                false
            )
        })
        test('does not recursively interpret tentative SKIP text', async () => {
            assert.equal(
                (
                    await outcome(question('pattern', 'SKIP'), 'SKIP (SKIP)', 'skipped', {
                        allowSkip: true
                    })
                ).grading.tentative.correct,
                true
            )
        })
        test('retains internal parentheses and newlines literally', async () => {
            const result = await outcome(
                question('pattern', 'a\\(b\\)\\nc'),
                'SKIP (a(b)\nc)',
                'skipped',
                { allowSkip: true }
            )
            assert.equal(result.grading.tentative.correct, true)
        })
        test('leaves ordinary words beginning with skip to ordinary matching', async () => {
            await outcome(question('pattern', 'skipper'), 'skipper', 'correct')
        })
        test('leaves a numeric tentative processing failure ungraded', async () => {
            await failure(
                question('integer', 1),
                `SKIP (${'0'.repeat(4097)})`,
                'numeric-token-limit',
                { allowSkip: true }
            )
        })
    })
    describe('Pattern matching and worker failures', () => {
        test('matches the entire answer with authored scoped case modifiers', async () => {
            await outcome(
                question('pattern', '(?i:Abraham Lincoln\\.?)'),
                'abraham LINCOLN.',
                'correct'
            )
            await outcome(question('pattern', 'one|two'), 'one extra', 'incorrect')
            await outcome(question('pattern', 'one|two'), 'two', 'correct')
            await outcome(question('pattern', 'a$'), 'a\nb', 'incorrect')
        })
        test('does not normalize internal whitespace or Unicode', async () => {
            await outcome(question('pattern', 'a b'), 'a  b', 'incorrect')
            await outcome(question('pattern', 'é'), 'e\u0301', 'incorrect')
        })
        test('records a timeout without assigning a grade, including tentative guesses', async () => {
            const item = question('pattern', '(a+)+$')
            const input = `${'a'.repeat(40)}!`
            const result = await failure(item, input, 'pattern-timeout', { patternTimeoutMs: 20 })
            assert.equal(result.conditions.patternMatchTimeoutMs, 20)
            assert.equal(result.rawAnswer, input)
            await failure(item, `SKIP (${input})`, 'pattern-timeout', {
                allowSkip: true,
                patternTimeoutMs: 20
            })
        })
        test('preserves worker errors as ungraded failures', async () => {
            await failure(question('pattern', '('), 'text', 'pattern-worker-error')
        })
    })
    describe('Smoke examination supplied-answer verification', () => {
        test('reproduces the documented incorrect, skipped, and all-skip point totals', async () => {
            const examination = JSON.parse(
                await readFile(new URL('../../tests/smoke.json', import.meta.url), 'utf8')
            )
            const answers = [
                'Abraham Lincoln',
                'Na',
                'grey',
                'C',
                'A',
                'D',
                '-5',
                '6',
                '1.75',
                '2.5'
            ]
            for (const [replacement, expectedTotal] of [
                ['7', 8.5],
                ['SKIP (6)', 8.75]
            ]) {
                let total = 0
                for (const [index, item] of Object.values(examination.questions).entries()) {
                    const rawAnswer = index === 7 ? replacement : answers[index]
                    const result = await gradeStandard({
                        question: item,
                        scoring: examination.scoring,
                        rawAnswer,
                        allowSkip: true
                    })
                    total += result.points
                }
                assert.equal(total, expectedTotal)
            }
            let skipTotal = 0
            for (const item of Object.values(examination.questions)) {
                const result = await gradeStandard({
                    question: item,
                    scoring: examination.scoring,
                    rawAnswer: 'SKIP',
                    allowSkip: true
                })
                assert.equal(result.outcome, 'skipped')
                skipTotal += result.points
            }
            assert.equal(skipTotal, -0.25)
        })
        test('grades every supplied correct answer and awards eleven points', async () => {
            const examination = JSON.parse(
                await readFile(new URL('../../tests/smoke.json', import.meta.url), 'utf8')
            )
            const answers = [
                'Abraham Lincoln',
                'Na',
                'grey',
                'C',
                'A',
                'D',
                '-5',
                '6',
                '1.75',
                '2.5'
            ]
            let total = 0
            for (const [index, item] of Object.values(examination.questions).entries()) {
                const result = await gradeStandard({
                    question: item,
                    scoring: examination.scoring,
                    rawAnswer: answers[index]
                })
                assert.equal(result.outcome, 'correct')
                total += result.points
            }
            assert.equal(total, 11)
        })
    })
})
