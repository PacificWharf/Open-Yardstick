import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { inspectExamination } from '../src/examinations.js'
import { prepareExamination } from '../src/preparation.js'
import { gradeStandard, presentChoices } from '../src/formats/standard-1.js'

const source = await readFile(new URL('../tests/gata.json', import.meta.url), 'utf8')
const definition = JSON.parse(source)

test('GATA is one valid examination with complete category coverage and source notices', () => {
    const result = inspectExamination(source)
    assert.deepEqual(result.errors, [])
    assert.equal(result.valid, true)
    assert.equal(definition.id, 'gata')
    assert.equal(definition.version, '1.0.0')
    assert.deepEqual(result.summary, {
        questionCount: 409,
        allCorrectPoints: 409,
        resourceCount: 0
    })
    const ids = Object.keys(definition.questions).sort()
    const assigned = definition.metadata.categories.flatMap(({ questionIds }) => questionIds)
    assert.equal(definition.metadata.categories.length, 9)
    assert.equal(new Set(assigned).size, 409)
    assert.deepEqual(assigned.sort(), ids)
    const references = definition.metadata.references.filter(({ title }) =>
        title.startsWith('Trades Access Common Core ')
    )
    assert.equal(references.length, 4)
    for (const reference of references) {
        assert.match(reference.note, /Copyright Camosun College/)
        assert.match(reference.note, /creativecommons\.org\/licenses\/by\/4\.0/)
        assert.match(reference.note, /Download for free at/)
    }
    const prompts = new Set()
    for (const [id, question] of Object.entries(definition.questions)) {
        assert.equal(question.answer.type, 'choice', id)
        assert.equal(question.choices.length, 4, id)
        assert.equal(new Set(question.choices).size, 4, id)
        assert.ok(!prompts.has(question.question), id)
        prompts.add(question.question)
        const text = [question.question, ...question.choices].join('\n')
        assert.doesNotMatch(text, /<\/?(?:img|sup|sub|span)\b|&(?:nbsp|amp);/i, id)
        assert.doesNotMatch(text, /all of the above|none of the above|figure \d|shown below/i, id)
        assert.doesNotMatch(text, /\^\(\s*\)/, id)
        assert.equal(question.resources, undefined, id)
    }
})

test('every GATA key grades correctly at every display position and rejects other options', async () => {
    for (const question of Object.values(definition.questions)) {
        for (let shift = 0; shift < 4; shift += 1) {
            const choiceOrder = [0, 1, 2, 3].map((index) => (index + shift) % 4)
            for (const { label, text } of presentChoices(question, choiceOrder)) {
                const correct = text === question.answer.value
                const result = await gradeStandard({
                    question,
                    scoring: definition.scoring,
                    rawAnswer: label,
                    choiceOrder
                })
                assert.equal(result.failure, null)
                assert.equal(result.outcome, correct ? 'correct' : 'incorrect')
                assert.equal(result.points, correct ? 1 : 0)
            }
        }
    }
})

test('GATA preparation retains all questions and excludes attribution and private metadata', () => {
    const copy = structuredClone(definition)
    copy.metadata.author = 'PRIVATE_METADATA_SENTINEL'
    copy.metadata.references[0].note += ' ATTRIBUTION_SENTINEL'
    const prepared = prepareExamination(JSON.stringify(copy))
    assert.equal(prepared.plannedRequestCount, 409)
    assert.equal(prepared.allCorrectPoints, 409)
    assert.equal(prepared.plan.scope, 'full')
    assert.equal(prepared.prompts.questions.length, 409)
    assert.ok(!JSON.stringify(prepared.prompts).includes('PRIVATE_METADATA_SENTINEL'))
    assert.ok(!JSON.stringify(prepared.prompts).includes('ATTRIBUTION_SENTINEL'))
    for (const { questionId, content } of prepared.prompts.questions) {
        assert.ok(content.includes(definition.questions[questionId].question))
        assert.doesNotMatch(content, /Copyright Camosun College|Download for free at/)
    }
    const ids = Object.keys(definition.questions).slice(-3)
    const subset = prepareExamination(source, {
        selection: { mode: 'ids', requestedIds: ids },
        choiceOrder: 'shuffled'
    })
    assert.equal(subset.plan.scope, 'subset')
    assert.equal(subset.plannedRequestCount, 3)
    assert.throws(
        () =>
            prepareExamination(source, {
                selection: { mode: 'ids', requestedIds: ['NOT_AN_ITEM'] }
            }),
        /existing question IDs/
    )
})

test('reviewed source-bank key corrections are retained', () => {
    assert.equal(definition.questions.QB3E9F.answer.value, '27/32')
    assert.equal(5 / 8 + 9 / 32 - 1 / 16, 27 / 32)
    assert.equal(definition.questions.Q6876A.answer.value, 'A load')
    assert.equal(definition.questions.Q5A562.answer.value, 'They are useful for small tight areas.')
    assert.equal(definition.questions.Q495C5.answer.value, 'Ball-peen')
    assert.match(definition.questions.Q79DFF.question, /positive/)
    assert.match(definition.questions.Q54FB1.question, /right triangle/)
    assert.match(definition.questions.Q7B167.question, /fixed pulley/)
    assert.match(definition.questions.Q5A562.question, /without a quick-release mechanism/)
    assert.match(definition.questions.Q29400.question, /centre of a round bar/)
    assert.equal(definition.questions.Q29400.answer.value, 'Centre head')
    assert.equal(definition.questions.QC320B.answer.value, `${(15 * 35 * (12 - 4)) / 1000}L`)
    assert.match(definition.questions.QC320B.question, /1 cm\^3 = 1 mL/)
})

test('gravity and atmospheric pressure choices have only one physically equivalent answer', () => {
    const gravity = definition.questions.Q9467F
    const nearSurface = gravity.choices.filter((choice) => {
        const match = choice.match(/^([\d.]+) (metres|feet) per second²$/)
        if (!match) return false
        const acceleration = Number(match[1]) * (match[2] === 'feet' ? 0.3048 : 1)
        return Math.abs(acceleration - 9.80665) < 0.2
    })
    assert.deepEqual(nearSurface, [gravity.answer.value])

    const pressure = definition.questions.QD8E8F
    for (const choice of pressure.choices) assert.match(choice, /^\d+(?:\.\d+)? kPa$/)
    const nearAtmosphere = pressure.choices.filter(
        (choice) => Math.abs(parseFloat(choice) - 101.325) < 1
    )
    assert.deepEqual(nearAtmosphere, [pressure.answer.value])
    for (const choice of pressure.choices.filter((option) => option !== pressure.answer.value))
        assert.ok(Math.abs(parseFloat(choice) - 101.325) > 25)
})

test('numerical application keys agree with independently computed results', () => {
    const calculations = [
        ['Q6D562', `${7}/${3}`],
        ['Q37313', String((6 + 8 + 10 + 12) / 4)],
        ['Q7DA53', String([2, 9, 4, 11, 6].sort((a, b) => a - b)[2])],
        ['Q8F3AE', String(Math.abs(-17))],
        ['Q7FD18', String((11 - 3) / (6 - 2))],
        ['Q3A8BB', String(3 * 0 - 5)],
        ['QA5031', `${12 * 7} square centimetres`],
        ['QA80B4', `${((6 + 10) * 4) / 2} square metres`],
        ['QF2AB2', `${2 * (2 * 3 + 2 * 4 + 3 * 4)} square centimetres`],
        ['QD5E4A', `${(6 * 10) / 4} cm`]
    ]
    for (const [id, expected] of calculations) {
        assert.equal(definition.questions[id].answer.value, expected)
    }
    assert.equal(definition.questions.Q3434B.answer.value, `${24 / 6} A`)
    assert.equal(definition.questions.QA3F75.answer.value, `${8 * 20} V`)
    assert.equal(definition.questions.QDFD13.answer.value, `${120 / 5} ohms`)
    assert.equal(definition.questions.QCF6FA.answer.value, `${15 * 120} W`)
    assert.equal(definition.questions.Q46406.answer.value, `${60 / 24} A`)
    assert.equal(definition.questions.Q43150.answer.value, `${120 / 10} ohms`)
    assert.equal(definition.questions.Q88F9E.answer.value, `${4 * 2} ohms`)
    assert.equal(definition.questions.Q95474.answer.value, `${120 / 20 + 120 / 12 + 120 / 24} A`)
    assert.equal(definition.questions.Q541FD.answer.value, `${(100 * 98 * 1) / (10 * 2)} N.`)
    assert.equal(definition.questions.Q1E787.answer.value, `${(600 * 30) / 1800} cm.`)
    assert.equal(definition.questions.QD62A9.answer.value, `${(500 * 150) / 600} rpm.`)
})
