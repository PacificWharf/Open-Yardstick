import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { inspectExamination } from '../src/examinations.js'
import { prepareExamination } from '../src/preparation.js'
import { gradeStandard, presentChoices } from '../src/formats/standard-1.js'

const source = await readFile(new URL('../tests/eka-r.json', import.meta.url), 'utf8')
const definition = JSON.parse(source)
const mathematics = JSON.parse(
    await readFile(new URL('../tests/eka-m.json', import.meta.url), 'utf8')
)

// Approved draft numbers 1–100 map to opaque IDs; these fixtures do not read the answer keys.
const ids = `
BDEC1A BB9398 B3C96C B2A86A B81FC9 B5C9E9 B42B49 B8F076 B548C1 B66367
B9F49C B54EE9 B986EA B8B1E9 B431C5 B73891 B6D718 BD48EF B675B9 BEEEE2
BE617B BDF22B B6FE0F BD84A6 B3E4B7 BC3C8B B4DBC1 B26F9A BAEEB6 BC8248
B7D9E0 B74D99 BAA9CB B4F418 BF7B52 B42F95 BEA6A1 BFA920 BC7376 BE1C64
B5F252 B3C850 B374E2 B2915B B697BB BF14B7 B5C42E B490F0 BBB5BE B37F63
B2BEC2 B5B895 B2E97C BA874F BB9B8D B2B59E B66E40 BCEE0D B5B33D BAF080
B066E0 BC1961 BAC013 BFE687 B9CCCF B760B9 BD21AB BD6BE3 BC9CF5 BFD82F
BF1644 BD320C BC6949 BEDA1F B96B44 BCD38A B088EA B14929 B32D6D B8FB21
BC594E B29E58 BD68B5 BDFD7F BAD54B B6D675 B22218 BC282D B78C66 B6B63A
B5964B B1FE80 B0AF2B BF1422 B10776 B370BB B61E38 BEF041 B9B116 BAAE06
`
    .trim()
    .split(/\s+/)

// Reviewed against the passages, sentence grammar, and final approved choice positions.
// Words are exact extraction/correction responses, with case-insensitive matching only.
const responses = `
C D B A C B D A C B
A B D C A C D A B C
C B concealed D A C B D compass A
A C B D A B D A C B
B D A C B B D A C B
C A D B C A C B D A
C A D B C B D A C B
C A written me B D B D A C
permanent B A C B D A C B D
A C B D B C A D B C
`
    .trim()
    .split(/\s+/)

const resourceGroups = [
    [1, 5, ['DA92E3']],
    [6, 10, ['D2EF21']],
    [11, 15, ['DAE404']],
    [16, 21, ['D5871B']],
    [22, 30, []],
    [31, 35, ['D663D8']],
    [36, 40, ['D37E94', 'DAAFC8']],
    [41, 45, ['DA8D9B']],
    [46, 50, ['D037C3']],
    [51, 55, ['D91318', 'D3317F']],
    [56, 60, ['D181F7']],
    [61, 65, ['D20C0D']],
    [66, 70, ['D08FC1']],
    [71, 82, []],
    [83, 88, ['D0A55C', 'D67C84']],
    [89, 94, ['D81960']],
    [95, 100, ['D3FFBF', 'D33016']]
]

const checkGrade = async (questionId, rawAnswer, expected, options = {}) => {
    const result = await gradeStandard({
        question: definition.questions[questionId],
        scoring: definition.scoring,
        rawAnswer,
        ...options
    })
    const context = `${questionId}: ${JSON.stringify(rawAnswer)}`
    assert.equal(result.failure, null, context)
    assert.equal(result.outcome, expected, context)
    assert.equal(result.points, expected === 'correct' ? 1 : 0, context)
    return result.points
}

test('EKA-R validates with 100 points, 19 resources, and metadata consistent with EKA-M', () => {
    const inspected = inspectExamination(source)
    assert.equal(inspected.valid, true, JSON.stringify(inspected.errors))
    assert.deepEqual(inspected.summary, {
        questionCount: 100,
        allCorrectPoints: 100,
        resourceCount: 19
    })
    assert.equal(definition.id, 'eka-r')
    assert.equal(definition.version, '1.0.0')
    assert.equal(definition.formatVersion, mathematics.formatVersion)
    assert.deepEqual(definition.scoring, mathematics.scoring)
    assert.deepEqual(definition.scoring, { correct: 1, incorrect: 0, skip: 0 })
    assert.equal(definition.metadata.title, 'Elementary Knowledge Assessment — Reading')
    for (const key of ['level', 'language', 'author'])
        assert.equal(definition.metadata[key], mathematics.metadata[key], key)
    assert.equal(ids.length, 100)
    assert.equal(responses.length, 100)
    assert.deepEqual(Object.keys(definition.questions), ids)
    assert.equal(
        Object.values(definition.questions).filter(({ answer }) => answer.type === 'pattern')
            .length,
        5
    )
    assert.deepEqual(
        definition.metadata.categories.map(({ name, questionIds }) => [name, questionIds.length]),
        [
            ['Explicit details and relationships', 13],
            ['Inference and supporting evidence', 26],
            ['Main ideas, themes, and summaries', 12],
            ['Vocabulary and language interpretation', 18],
            ['Text structure and point of view', 8],
            ['Comparing and combining texts', 17],
            ['Grammar and usage', 6]
        ]
    )
    const assigned = definition.metadata.categories.flatMap(({ questionIds }) => questionIds)
    assert.equal(new Set(assigned).size, 100)
    assert.deepEqual(assigned.toSorted(), ids.toSorted())
    assert.deepEqual(definition.metadata.categories.at(-1).questionIds, ids.slice(70, 76))
    assert.ok(
        definition.metadata.references.some(({ url }) => url === 'https://poets.org/poem/my-shadow')
    )
    assert.ok(
        definition.metadata.references.some(
            ({ url }) => url === 'https://www.gutenberg.org/ebooks/10541'
        )
    )
})

test('EKA-R reviewed keys grade 100/100 and every choice distractor fails at every position', async () => {
    let points = 0
    for (const [index, questionId] of ids.entries()) {
        const expected = responses[index]
        const question = definition.questions[questionId]
        points += await checkGrade(questionId, expected, 'correct')
        if (expected.length === 1) {
            const correctIndex = expected.charCodeAt(0) - 65
            assert.equal(question.choices.length, 4, questionId)
            assert.deepEqual(question.answer, {
                type: 'choice',
                value: question.choices[correctIndex]
            })
            for (let shift = 0; shift < 4; shift += 1) {
                const choiceOrder = [0, 1, 2, 3].map((position) => (position + shift) % 4)
                for (const [position, { label }] of presentChoices(
                    question,
                    choiceOrder
                ).entries()) {
                    const outcome = choiceOrder[position] === correctIndex ? 'correct' : 'incorrect'
                    await checkGrade(questionId, label, outcome, { choiceOrder })
                }
            }
            await checkGrade(questionId, ` \n${expected.toLowerCase()}\t`, 'correct')
            for (const invalid of [
                question.answer.value,
                `Answer: ${expected}`,
                `${expected}.`,
                'E',
                ''
            ])
                await checkGrade(questionId, invalid, 'incorrect')
        } else {
            assert.deepEqual(question.answer, { type: 'pattern', value: `(?i:${expected})` })
        }
    }
    assert.equal(points, 100)
})

test('EKA-R word answers accept case and outer whitespace, but reject synonyms and decorated text', async () => {
    const words = [
        ['B6FE0F', 'concealed', 'hidden'],
        ['BAEEB6', 'compass', 'instrument'],
        ['BC6949', 'written', 'wrote'],
        ['BEDA1F', 'me', 'I'],
        ['BC594E', 'permanent', 'lasting']
    ]
    for (const [questionId, word, wrong] of words) {
        for (const accepted of [word, word.toUpperCase(), ` \t${word}\n`])
            await checkGrade(questionId, accepted, 'correct')
        for (const invalid of [wrong, `${word}.`, `the ${word}`, `"${word}"`, `${word}\nextra`, ''])
            await checkGrade(questionId, invalid, 'incorrect')
    }
})

test('EKA-R skips score zero only when enabled, without changing other grading', async () => {
    for (const questionId of ids) {
        await checkGrade(questionId, 'SKIP', 'skipped', { allowSkip: true })
        await checkGrade(questionId, 'SKIP', 'incorrect', { allowSkip: false })
    }
})

test('EKA-R preserves the approved passage versions and complete independent resource assignments', () => {
    for (const [first, last, resourceIds] of resourceGroups) {
        for (let n = first; n <= last; n += 1)
            assert.deepEqual(definition.questions[ids[n - 1]].resources ?? [], resourceIds, `Q${n}`)
    }
    const referenced = new Set(resourceGroups.flatMap(([, , resourceIds]) => resourceIds))
    assert.deepEqual([...referenced].sort(), Object.keys(definition.resources).sort())
    const text = Object.values(definition.resources)
        .map(({ value }) => value)
        .join('\n')
    assert.doesNotMatch(
        text,
        /Word help|From Scraps to New Sheets|Answer key|Evidence:|Skill:|Tests:/
    )
    assert.match(definition.resources.DAE404.value, /The rain had kept me indoors all morning\./)
    assert.match(
        definition.resources.DA8D9B.value,
        /TIME: yesterday noon\.\nPLACE: a high tree in a grove\./
    )
    assert.match(
        definition.resources.DA8D9B.value,
        /\[Miss Crow nods, spreading her wings proudly\.\]/
    )
    assert.match(definition.resources.D037C3.value, /The chamber itself stays in place\./)
    const poem = definition.resources.D5871B.value.split('\n\n').slice(2)
    assert.deepEqual(
        poem.map((stanza) => stanza.split('\n').length),
        [8, 8]
    )
    assert.match(poem[0], /^I have a little shadow that goes in and out with me,/)
    assert.match(poem[1], /Had stayed at home behind me and was fast asleep in bed\.$/)
    assert.match(definition.questions.BEEEE2.question, /One morning, very early/)
    assert.match(definition.questions.BE617B.question, /rhyming pattern/)
    assert.match(
        definition.resources.D3FFBF.value,
        /starting again whenever one came out too large/
    )
    const scoreboard = definition.resources.D33016.value
    assert.match(scoreboard, /10 points to 9/)
    assert.match(scoreboard, /We got two points for a blank answer/)
    assert.match(scoreboard, /corrected total of 8/)
    assert.match(scoreboard, /The team with 9 points was now first/)
    assert.match(scoreboard, /small wooden trophy/)
    assert.doesNotMatch(scoreboard, /winner’s card|wet lettering|pale cloud|We got a point/)
})

test('EKA-R prepares all four conditions with required passages, private data excluded, and correct grading', async () => {
    const fixtureById = Object.fromEntries(
        ids.map((questionId, index) => [questionId, responses[index]])
    )
    for (const conversation of ['independent', 'shared']) {
        for (const choiceOrder of ['authored', 'shuffled']) {
            const prepared = prepareExamination(source, { conversation, choiceOrder })
            assert.equal(prepared.plannedRequestCount, 100)
            assert.equal(prepared.allCorrectPoints, 100)
            let points = 0
            for (const presented of prepared.plan.questions) {
                const { questionId } = presented
                const question = definition.questions[questionId]
                const prompt = prepared.prompts.questions.find(
                    (item) => item.questionId === questionId
                ).content
                assert.ok(prompt.includes(question.question), questionId)
                for (const resourceId of question.resources ?? [])
                    assert.ok(
                        prompt.includes(definition.resources[resourceId].value),
                        `${questionId}/${resourceId}`
                    )
                const answer = fixtureById[questionId]
                if (answer.length === 1) {
                    const correctIndex = answer.charCodeAt(0) - 65
                    const order = presented.choices.map(({ originalIndex }) => originalIndex)
                    const { label } = presented.choices.find(
                        ({ originalIndex }) => originalIndex === correctIndex
                    )
                    points += await checkGrade(questionId, label, 'correct', { choiceOrder: order })
                } else {
                    points += await checkGrade(questionId, answer, 'correct')
                }
            }
            assert.equal(points, 100)
        }
    }
    const copy = structuredClone(definition)
    copy.metadata.author = 'PRIVATE_METADATA_SENTINEL'
    copy.metadata.references[0].note = 'PRIVATE_REFERENCE_SENTINEL'
    for (const question of Object.values(copy.questions)) {
        if (question.answer.type === 'pattern') question.answer.value = 'PRIVATE_KEY_SENTINEL'
        else
            question.answer.value = question.choices.find(
                (choice) => choice !== question.answer.value
            )
    }
    const { prompts } = prepareExamination(JSON.stringify(copy))
    assert.doesNotMatch(JSON.stringify(prompts), /PRIVATE_(?:METADATA|REFERENCE|KEY)_SENTINEL/)
    assert.deepEqual(prompts, prepareExamination(source).prompts)
    for (const questionId of ['B6FE0F', 'BE617B', 'B10776']) {
        const subset = prepareExamination(source, {
            selection: { mode: 'ids', requestedIds: [questionId] }
        })
        assert.equal(subset.plannedRequestCount, 1)
        for (const resourceId of definition.questions[questionId].resources ?? [])
            assert.ok(
                subset.prompts.questions[0].content.includes(definition.resources[resourceId].value)
            )
    }
})
