import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { prepareExamination } from '../../src/preparation.js'
import { buildQuestionMessages } from '../../src/formats/standard-1.js'

const source = await readFile(new URL('../../tests/smoke.json', import.meta.url), 'utf8')
const contract = await readFile(new URL('../../docs/prompts.md', import.meta.url), 'utf8')
const examples = [...contract.replaceAll('\r\n', '\n').matchAll(/```text\n([\s\S]*?)\n```/g)].map(
    (match) => match[1]
)
const fromDefinition = (examination, settings) =>
    prepareExamination(JSON.stringify(examination), settings)

describe('standard-1 prompt construction', () => {
    for (const conversation of ['independent', 'shared']) {
        test(`explanations survive snapshots without changing ${conversation} prompts`, () => {
            const examination = JSON.parse(source)
            const before = fromDefinition(examination, { conversation })
            const explanation = 'PRIVATE_EXPLANATION\r\nAnswer reasoning stays with the key.\n'
            for (const question of Object.values(examination.questions))
                question.explanation = explanation
            const after = fromDefinition(examination, { conversation })
            assert.deepEqual(after.prompts, before.prompts)
            assert.notEqual(after.snapshot.fingerprint.value, before.snapshot.fingerprint.value)
            assert.deepEqual(JSON.parse(after.snapshot.sourceText), examination)
            for (const question of Object.values(after.snapshot.definition.questions))
                assert.equal(question.explanation, explanation)
            const index = after.prompts.questions.length - 1
            const previousAnswers =
                conversation === 'shared' ? Array(index).fill('original raw reply') : []
            const messages = buildQuestionMessages(after.prompts, index, previousAnswers)
            assert.deepEqual(
                messages,
                buildQuestionMessages(before.prompts, index, previousAnswers)
            )
            assert.ok(!JSON.stringify(messages).includes('PRIVATE_EXPLANATION'))
        })
    }
    test('matches the complete approved system instructions and question examples byte for byte', () => {
        assert.equal(examples.length, 4)
        const { prompts } = prepareExamination(source)
        assert.equal(prompts.system, examples[0])
        assert.equal(
            prompts.questions.find(({ questionId }) => questionId === 'E4B921').content,
            examples[2]
        )
        assert.equal(
            prompts.questions.find(({ questionId }) => questionId === 'B832F1').content,
            examples[3]
        )
        const enabled = prepareExamination(source, { allowSkip: true }).prompts
        assert.equal(
            enabled.system,
            examples[0].replace(
                'Skipping is disabled. Commit to an answer for each question. A SKIP response is incorrect and receives the applicable incorrect points.',
                examples[1]
            )
        )
        assert.deepEqual(enabled.questions, prompts.questions)
        for (const { content } of prompts.questions) {
            assert.ok(!content.endsWith('\n'))
            assert.ok(!content.includes('\r'))
        }
        for (const type of ['pattern', 'integer', 'float', 'choice']) {
            const line = contract.split('\n').find((text) => text.startsWith(`| \`${type}\``))
            const expected = line.match(/\| `([^`]+)`\s*\|\s*$/)[1]
            const examination = JSON.parse(source)
            const id = Object.keys(examination.questions).find(
                (key) => examination.questions[key].answer.type === type
            )
            assert.ok(
                prompts.questions
                    .find(({ questionId }) => questionId === id)
                    .content.includes(`Answer format:\n${expected}\n\n`)
            )
        }
    })

    test('preserves authored whitespace, line breaks, duplicate passages and choice text', () => {
        const examination = JSON.parse(source)
        examination.instructions = '  test\r\ninstructions\n'
        const question = examination.questions.E4B921
        question.instructions = ' \r\n '
        question.question = ' Question\r\ntext\n '
        question.resources = ['D63A80', 'F82C01', 'D63A80']
        examination.resources.D63A80.value = ' passage\r\n '
        question.choices[0] = ' 36\r\n '
        const { prompts } = fromDefinition(examination)
        assert.ok(prompts.system.includes(`Test-wide instructions:\n${examination.instructions}`))
        const { content } = prompts.questions.find(({ questionId }) => questionId === 'E4B921')
        assert.ok(content.startsWith('Question instructions:\n \r\n \n\n'))
        assert.ok(
            content.includes(
                `Passage 1:\n passage\r\n \n\nPassage 2:\n${examination.resources.F82C01.value}\n\nPassage 3:\n passage\r\n `
            )
        )
        assert.ok(content.includes('Question:\n Question\r\ntext\n \n\nChoices:\nA.  36\r\n '))
    })

    test('retains an empty test instruction heading and omits empty optional sections', () => {
        const examination = JSON.parse(source)
        examination.instructions = ''
        const question = examination.questions.B71E42
        question.instructions = ''
        question.resources = []
        const empty = fromDefinition(examination).prompts
        assert.ok(empty.system.endsWith('Test-wide instructions:'))
        const { content } = empty.questions.find(({ questionId }) => questionId === 'B71E42')
        assert.ok(content.startsWith('Answer format:'))
        assert.ok(!content.includes('Passage'))
        assert.ok(!content.includes('Choices:'))
        delete question.instructions
        delete question.resources
        assert.equal(
            fromDefinition(examination).prompts.questions.find(
                ({ questionId }) => questionId === 'B71E42'
            ).content,
            content
        )
    })

    test('private keys, tolerances, choice identity and metadata cannot change public messages', () => {
        const examination = JSON.parse(source)
        const before = fromDefinition(examination).prompts
        examination.id = 'PRIVATE_ID'
        examination.version = 'PRIVATE_VERSION'
        examination.metadata = {
            title: 'PRIVATE_TITLE',
            description: 'PRIVATE_DESCRIPTION',
            level: 'postgraduate',
            language: 'en-US',
            author: 'PRIVATE_AUTHOR',
            references: [
                {
                    title: 'PRIVATE_REFERENCE',
                    url: 'https://example.com/PRIVATE_REFERENCE',
                    note: 'PRIVATE_NOTE'
                }
            ],
            limitations: ['PRIVATE_LIMITATION'],
            categories: [
                {
                    name: 'PRIVATE_CATEGORY',
                    description: 'PRIVATE_CATEGORY_DESCRIPTION',
                    questionIds: ['A7C2F9']
                }
            ]
        }
        examination.questions.A7C2F9.answer.value = 'PRIVATE_REGEX'
        examination.questions.B71E42.answer.value = 739281
        examination.questions.C92D14.answer.value = 1234.56789
        examination.questions.C92D14.answer.tolerance = 0.123456789
        examination.questions.E60C83.answer.tolerance = 0
        examination.questions.E4B921.answer.value = '36'
        examination.resources.unused = { type: 'text', value: 'PRIVATE_UNUSED_RESOURCE' }
        const after = fromDefinition(examination)
        assert.deepEqual(after.prompts, before)
        assert.ok(JSON.stringify(after.snapshot).includes('PRIVATE_REGEX'))
        const messages = buildQuestionMessages(after.prompts, 0)
        assert.ok(!JSON.stringify(messages).includes('PRIVATE_'))
        for (const message of messages) assert.deepEqual(Object.keys(message), ['role', 'content'])
    })
})

describe('standard-1 conversation assembly', () => {
    const subset = { selection: { mode: 'ids', requestedIds: ['E4B921', 'B832F1'] } }
    test('assembles shared history exactly, including incorrect and empty replies', () => {
        const { prompts } = prepareExamination(source, { ...subset, conversation: 'shared' })
        const answer = ' SKIP (wrong)\n '
        assert.deepEqual(buildQuestionMessages(prompts, 1, [answer]), [
            { role: 'system', content: prompts.system },
            { role: 'user', content: prompts.questions[0].content },
            { role: 'assistant', content: answer },
            { role: 'user', content: prompts.questions[1].content }
        ])
        const empty = buildQuestionMessages(prompts, 1, [''])
        assert.equal(empty[2].content, '')
        assert.equal(buildQuestionMessages(prompts, 0).length, 2)
    })
    test('independent questions use system instructions and share no mutable history', () => {
        const { prompts } = prepareExamination(source, subset)
        const first = buildQuestionMessages(prompts, 0)
        const second = buildQuestionMessages(prompts, 1)
        assert.deepEqual(second, [
            { role: 'system', content: prompts.system },
            { role: 'user', content: prompts.questions[1].content }
        ])
        first[0].content = 'changed'
        assert.equal(second[0].content, prompts.system)
        assert.equal(buildQuestionMessages(prompts, 0)[0].content, prompts.system)
        assert.throws(
            () => buildQuestionMessages(prompts, 1, 'fresh reply', ['prior answer']),
            /preceding raw answers/
        )
    })
    test('rejects invalid positions and incomplete or nontext histories', () => {
        const { prompts } = prepareExamination(source, { ...subset, conversation: 'shared' })
        for (const index of [-1, 2, 0.5, '0', NaN])
            assert.throws(() => buildQuestionMessages(prompts, index), /Question index/)
        for (const answers of [
            null,
            'text',
            [],
            ['a', 'b'],
            [42],
            [{ rawAnswer: 'text', grade: 'correct' }],
            new Array(1)
        ])
            assert.throws(() => buildQuestionMessages(prompts, 1, answers), /preceding raw answers/)
    })
})
