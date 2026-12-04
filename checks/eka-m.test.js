import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { inspectExamination } from '../src/examinations.js'
import { prepareExamination } from '../src/preparation.js'
import { gradeStandard, presentChoices } from '../src/formats/standard-1.js'

const source = await readFile(new URL('../tests/eka-m.json', import.meta.url), 'utf8')
const definition = JSON.parse(source)

// Calculations use the question quantities, never the authored answer keys.
const integers = {
    AE3779: 4876 + 2358,
    AC6EF2: 7004 - 2687,
    AAA66B: 9 * 6,
    A8DDE4: 326 * 24,
    A7155D: 1872 / 24,
    A54CD6: 3456 / 32,
    A3844F: 46 * 10 ** 2,
    A1BBC8: (Math.floor(50 / 8) + 1) * 8,
    AFF341: 620 - 175,
    AE2ABA: 1248 - 967,
    AC6233: 18 * 24,
    AA99AC: 1512 / 24,
    A8D125: Math.ceil(157 / 12),
    A7089E: [5, 6, 7, 8].find((size) => 28 % size === 0),
    A188CC: 6 * 3,
    AFB386: 3 * 4,
    A6C8E3: 6 * (8 + 5),
    A5005C: 48 / (10 - 4) + 7,
    A337D5: 5 * (18 - 3 * 4),
    AFA6C7: 10 + (4 - 1),
    ADDE40: (15 / 3) * 8,
    AC15B9: 6 * 12 - 17,
    AA4D32: 4 * 18 + 3 * 12,
    A1628F: (34 * 1000) / 10,
    AF9A08: 5 * 12,
    ADD181: 3 * 60 + 25,
    AA4073: 240 - 85,
    A877EC: (3 * 75 * 1000) / 100,
    A6AF65: (3 * 16) / 6,
    A4E6DE: 10 * 60 + 20 - (9 * 60 + 35),
    A31E57: 60 + 35 + 20 + 45,
    ADC4C2: (5 - 3) * 4,
    A86B2D: 2 * (9 + 4),
    A6A2A6: 90 - 34,
    A4DA1F: [6, 9][1],
    A31198: 7 * 3 * 4,
    A14911: 8 * 5,
    AF808A: 50 / 2 - 15,
    ADB803: 35 + 50,
    ABEF7C: 7 - 2,
    AA26F5: 8 * 5 * 4,
    A85E6E: 3 * 5 * 4,
    A695E7: 120 / (6 * 5),
    A4CD60: 4 * 3 * 2 + 2 * 3 * 5
}

// Scale to integers before decimal arithmetic to avoid binary rounding artifacts.
const decimals = {
    A1AF09: (5000 + 300 + 80 + 2) / 1000,
    AFE682: 7 / 100,
    AE1DFB: Math.max(608, 680) / 1000,
    AC5574: Math.round(9746 / 10) / 100,
    AA8CED: (1847 + 685) / 100,
    A8C466: (2000 - 768) / 100,
    A6FBDF: (24 * 3) / 100,
    A53358: 672 / 80,
    A36AD1: Math.round(2368 / 10) / 100,
    A1A24A: (1275 + 860) / 100,
    AFD9C3: (525 - 185) / 100,
    AE113C: (235 * 4) / 100,
    AC48B5: 36 / (10 * 8),
    AA802E: 450 / 75
}

// Numerator/denominator pairs are reduced independently of the regex answer keys.
const fractions = {
    A1958B: [18, 24],
    AFCD04: 5 * 3 > 2 * 8 ? [5, 8] : [2, 3],
    AE047D: [3 * 5 + 2 * 4, 4 * 5],
    AC3BF6: [7 * 3 - 1 * 8, 8 * 3],
    AA736F: [(4 * 6 + 1) * 4 - (1 * 4 + 3) * 6, 6 * 4],
    A8AAE8: [7 * 3, 8],
    A6E261: [2 * 9, 3 * 10],
    A519DA: [5, 8],
    A35153: [1, 4 * 3],
    AFC045: 5 * 9 > 7 * 6 ? [5, 6] : [7, 9],
    ADF7BE: [2 * 8 + 3 * 3, 3 * 8],
    AC2F37: [7 * 4 - 1 * 10, 10 * 4],
    AA66B0: [3 * 12 - 5 * 4, 4 * 12],
    A89E29: [(2 * 3 + 2) * 6 + (1 * 6 + 5) * 3, 3 * 6],
    A6D5A2: [(1 * 5 + 3) * 4, 5],
    A50D1B: [3 * 2, 4 * 5],
    A34494: [7, 4],
    A17C0D: [1, 2 * 5],
    AC08FA: [1 * 4 - 1 * 2, 2 * 4],
    A155D0: [3 + 2 * 2 + 3, 8],
    AF8D49: [1 + 2 + 3 + 2, 4 * 4]
}

const simplestFraction = ([numerator, denominator]) => {
    let a = numerator
    let b = denominator
    while (b) [a, b] = [b, a % b]
    return denominator / a === 1 ? String(numerator / a) : `${numerator / a}/${denominator / a}`
}

// Reviewed authored positions (zero-based), with the mathematical reason for each selection.
const choices = {
    A54017: 1, // Quotient times divisor equals dividend.
    A37790: 2, // 50,000 is ten times 5,000.
    A8B7A7: 2, // 3 + 0.4 + 0.006 = 3.406.
    A6EF20: 1, // Trailing decimal zeros preserve value.
    A52699: 3, // Multiplying a positive number by 0.4 reduces it.
    A35E12: 0, // 7 * 0.6 = 4.2.
    ADEAFF: 1, // Subdividing each third into fourths preserves the amount.
    AC2278: 2, // A positive addend increases 5/6; 8/14 is less than 5/6.
    AA59F1: 0, // 5/4 > 1, so the positive product increases.
    A8916A: 3, // Divide one third into four equal shares.
    A16F4E: 1, // Subtract before multiplying.
    A884AB: 2, // The parentheses make the multiplier apply to the entire sum.
    A6BC24: 0, // Three times a sum.
    A4F39D: 3, // Odd plus even stays odd.
    A32B16: 1, // Both the initial value and increment are doubled.
    ABFC3B: 2, // Each length must be multiplied by its frequency.
    AA33B4: 1, // Milliliters measure capacity.
    A304D9: 2, // Equal perimeters do not determine equal areas.
    A13C52: 0, // A square satisfies the rectangle definition.
    AF73CB: 1, // x is rightward distance and y is upward distance.
    ADAB44: 3 // Non-overlapping volumes add.
}

const checkGrade = async (id, rawAnswer, expected, options = {}) => {
    const result = await gradeStandard({
        question: definition.questions[id],
        scoring: definition.scoring,
        rawAnswer,
        ...options
    })
    const context = `${id}: ${JSON.stringify(rawAnswer)}`
    assert.equal(result.failure, null, context)
    assert.equal(result.outcome, expected, context)
    assert.equal(result.points, expected === 'correct' ? 1 : 0, context)
}

test('EKA-M validates with 100 questions, six exclusive categories, and complete answer fixtures', () => {
    const result = inspectExamination(source)
    assert.equal(result.valid, true)
    assert.deepEqual(result.errors, [])
    assert.equal(definition.id, 'eka-m')
    assert.equal(definition.version, '1.0.0')
    assert.equal(definition.metadata.language, 'en-US')
    assert.equal(definition.metadata.level, 'elementary')
    assert.deepEqual(result.summary, {
        questionCount: 100,
        allCorrectPoints: 100,
        resourceCount: 0
    })
    assert.deepEqual(definition.scoring, { correct: 1, incorrect: 0, skip: 0 })
    assert.deepEqual(
        definition.metadata.categories.map(({ name, questionIds }) => [name, questionIds.length]),
        [
            ['Whole numbers and place value', 16],
            ['Decimals', 18],
            ['Fractions', 24],
            ['Expressions and patterns', 12],
            ['Measurement and data', 14],
            ['Geometry and volume', 16]
        ]
    )
    const ids = Object.keys(definition.questions).sort()
    const assigned = definition.metadata.categories.flatMap(({ questionIds }) => questionIds)
    assert.equal(new Set(assigned).size, 100)
    assert.deepEqual(assigned.sort(), ids)
    const fixtures = [integers, decimals, fractions, choices].flatMap(Object.keys)
    assert.deepEqual(fixtures.sort(), ids)
})

test('EKA-M whole-number keys match independent calculations and reject wrong or decorated answers', async () => {
    for (const [id, value] of Object.entries(integers)) {
        assert.deepEqual(definition.questions[id].answer, { type: 'integer', value }, id)
        await checkGrade(id, String(value), 'correct')
        await checkGrade(id, String(value + 1), 'incorrect')
        await checkGrade(id, `The answer is ${value}`, 'incorrect')
    }
})

test('EKA-M decimal patterns accept equivalent notation and reject wrong values and forbidden formats', async () => {
    for (const [id, value] of Object.entries(decimals)) {
        assert.equal(definition.questions[id].answer.type, 'pattern', id)
        const canonical = String(value)
        const decimal = canonical.includes('.') ? canonical : `${canonical}.0`
        for (const answer of new Set([
            canonical,
            `${decimal}0`,
            `+00${decimal}`,
            decimal.replace(/^0\./, '.')
        ]))
            await checkGrade(id, answer, 'correct')
        for (const answer of [
            String(value + 1),
            `${canonical}e0`,
            `$${canonical}`,
            `${canonical} meters`,
            `Answer: ${canonical}`
        ])
            await checkGrade(id, answer, 'incorrect')
    }
})

test('EKA-M fraction patterns require independently reduced fractions and reject equivalent forbidden forms', async () => {
    for (const [id, pair] of Object.entries(fractions)) {
        const canonical = simplestFraction(pair)
        assert.deepEqual(definition.questions[id].answer, { type: 'pattern', value: canonical }, id)
        await checkGrade(id, canonical, 'correct')
        for (const answer of [
            `${pair[0] * 2}/${pair[1] * 2}`,
            String(pair[0] / pair[1]),
            canonical.replace('/', ' / '),
            `${canonical} meters`,
            '0'
        ])
            await checkGrade(id, answer, 'incorrect')
    }
    await checkGrade('A89E29', '4 1/2', 'incorrect')
})

test('EKA-M reviewed choice answers grade at every position and reject all distractors', async () => {
    for (const [id, correctIndex] of Object.entries(choices)) {
        const question = definition.questions[id]
        assert.equal(question.choices.length, 4, id)
        assert.deepEqual(
            question.answer,
            { type: 'choice', value: question.choices[correctIndex] },
            id
        )
        for (let shift = 0; shift < 4; shift += 1) {
            const choiceOrder = [0, 1, 2, 3].map((index) => (index + shift) % 4)
            for (const [position, { label }] of presentChoices(question, choiceOrder).entries()) {
                const expected = choiceOrder[position] === correctIndex ? 'correct' : 'incorrect'
                await checkGrade(id, label, expected, { choiceOrder })
            }
        }
        await checkGrade(id, question.choices[correctIndex], 'incorrect')
        await checkGrade(id, `Answer: ${String.fromCharCode(65 + correctIndex)}`, 'incorrect')
    }
})

test('EKA-M skips are allowed only when enabled', async () => {
    for (const id of Object.keys(definition.questions)) {
        await checkGrade(id, 'SKIP', 'skipped', { allowSkip: true })
        await checkGrade(id, 'SKIP', 'incorrect', { allowSkip: false })
    }
})

test('EKA-M preparation includes all questions and keeps metadata and answer keys out of prompts', () => {
    const copy = structuredClone(definition)
    copy.metadata.author = 'PRIVATE_METADATA_SENTINEL'
    copy.metadata.references[0].note = 'PRIVATE_REFERENCE_SENTINEL'
    for (const question of Object.values(copy.questions)) {
        if (question.answer.type === 'pattern') question.answer.value = 'PRIVATE_KEY_SENTINEL'
    }
    const prepared = prepareExamination(JSON.stringify(copy))
    assert.equal(prepared.plannedRequestCount, 100)
    assert.equal(prepared.allCorrectPoints, 100)
    assert.equal(prepared.prompts.questions.length, 100)
    for (const { questionId, content } of prepared.prompts.questions)
        assert.ok(content.includes(definition.questions[questionId].question), questionId)
    assert.doesNotMatch(
        JSON.stringify(prepared.prompts),
        /PRIVATE_(?:METADATA|REFERENCE|KEY)_SENTINEL/
    )
    const subset = prepareExamination(source, {
        selection: { mode: 'ids', requestedIds: ['A8B7A7', 'AFE682', 'A89E29'] },
        choiceOrder: 'shuffled'
    })
    assert.equal(subset.plannedRequestCount, 3)
    assert.equal(subset.plan.scope, 'subset')
    assert.throws(
        () => prepareExamination(source, { selection: { mode: 'ids', requestedIds: ['MISSING'] } }),
        /existing question IDs/
    )
})
