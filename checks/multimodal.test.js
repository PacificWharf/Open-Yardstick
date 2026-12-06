import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFileSync, mkdtempSync, cpSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { prepareExamination } from '../src/preparation.js'
import { createExaminationRun } from '../src/runner.js'
import { createRecord, expandRecord, validateRecord } from '../src/history/record.js'
import { prepareChatRequest } from '../src/endpoints/chat-completions.js'
import { transportMessages } from '../src/endpoints/media.js'
import { buildRunComparison } from '../src/comparison.js'

const path = fileURLToPath(new URL('../tests/smoke-multimodal.json', import.meta.url))
const source = readFileSync(path, 'utf8')
const application = {
    name: 'open-yardstick',
    version: '0.0.1',
    runtime: process.version,
    sourceRevision: null,
    sourceDirty: null
}
const encode = (evidence) =>
    createRecord(evidence, { checkpointEveryQuestions: null }, 0, application)

test('historical text definitions without a resources dictionary remain supported', () => {
    const definition = JSON.parse(source)
    definition.questions = { plain: definition.questions.plain }
    delete definition.resources
    const prepared = prepareExamination(JSON.stringify(definition))
    const handle = createExaminationRun({
        prepared,
        url: 'http://localhost/fixture',
        model: 'fixture'
    })
    validateRecord(encode(handle.getSnapshot()))
})

for (const conversation of ['independent', 'shared'])
    test(`multimodal ${conversation} requests, grading, snapshots and exact historical reconstruction`, async (t) => {
        const directory = mkdtempSync(join(tmpdir(), 'yardstick-history-media-'))
        t.after(() => rmSync(directory, { recursive: true, force: true }))
        cpSync(
            new URL('../tests/resources/smoke-multimodal/', import.meta.url),
            join(directory, 'resources/smoke-multimodal'),
            { recursive: true }
        )
        const definitionWithExplanations = JSON.parse(source)
        const explanation = 'PRIVATE_EXPLANATION\nImage reasoning and answer details.\r\n'
        for (const question of Object.values(definitionWithExplanations.questions))
            question.explanation = explanation
        const explainedSource = JSON.stringify(definitionWithExplanations)
        writeFileSync(join(directory, 'exam.json'), explainedSource)
        const prepared = prepareExamination(
            explainedSource,
            { conversation, choiceOrder: 'shuffled' },
            { examinationPath: join(directory, 'exam.json') }
        )
        const requests = []
        const server = createServer(async (request, response) => {
            let body = ''
            for await (const chunk of request) body += chunk
            const payload = JSON.parse(body)
            const index = requests.length
            requests.push(payload)
            const question = prepared.plan.questions[index]
            const definition = prepared.snapshot.definition.questions[question.questionId]
            const answer =
                definition.answer.type === 'choice'
                    ? question.choices.find((choice) => choice.text === definition.answer.value)
                          .label
                    : String(definition.answer.value).replace('(?i:red)', 'red')
            response.setHeader('content-type', 'application/json')
            response.end(
                JSON.stringify({ choices: [{ message: { role: 'assistant', content: answer } }] })
            )
        })
        server.listen(0, '127.0.0.1')
        await once(server, 'listening')
        t.after(() => {
            server.closeAllConnections()
            server.close()
        })
        const run = createExaminationRun({
            prepared,
            url: `http://127.0.0.1:${server.address().port}/v1/chat/completions`,
            model: 'fixture'
        })
        const evidence = await run.start()
        assert.equal(evidence.run.status, 'completed')
        assert.equal(evidence.run.summary.counts.correct, 7)
        assert.equal(evidence.run.summary.points.finalScore, 7)
        assert.equal(requests.length, 7)
        assert.ok(!JSON.stringify(requests).includes('PRIVATE_EXPLANATION'))
        assert.equal(evidence.snapshot.sourceText, explainedSource)
        for (const question of Object.values(evidence.snapshot.definition.questions))
            assert.equal(question.explanation, explanation)
        assert.equal(typeof requests[0].messages.at(-1).content, 'string')
        assert.equal(typeof requests[1].messages.at(-1).content, 'string')
        const { content } = requests[2].messages.at(-1)
        assert.equal(content[0].type, 'text')
        assert.match(content[0].text, /Figure blue:/)
        assert.equal(content[1].type, 'image_url')
        assert.match(content[1].image_url.url, /^data:image\/png;base64,/)
        assert.match(content[2].text, /How many squares/)
        assert.equal(
            requests[5].messages.at(-1).content.filter((part) => part.type === 'image_url').length,
            2
        )
        if (conversation === 'shared') {
            assert.deepEqual(requests[6].messages[5].content, content)
            assert.equal(requests[6].messages.length, 14)
        } else assert.equal(requests[6].messages.length, 2)
        const record = encode(evidence)
        assert.equal(Object.keys(record.evidence.snapshot.resources.blobs).length, 2)
        for (const blob of Object.values(record.evidence.snapshot.resources.blobs))
            assert.equal(JSON.stringify(record).split(blob.base64).length - 1, 1)
        rmSync(join(directory, 'resources'), { recursive: true })
        validateRecord(record)
        assert.deepEqual(expandRecord(record).evidence, evidence)
        assert.deepEqual(
            expandRecord(record).evidence.run.questions.map(
                (question) => question.attempts[0].requestBody
            ),
            requests
        )
        const entry = {
            ...evidence,
            history: { status: 'completed', saving: false, settling: false }
        }
        const other = structuredClone(entry)
        other.run.runId = 'different'
        assert.equal(
            Object.keys(buildRunComparison([entry, other]).examination.resources.blobs).length,
            2
        )
        other.snapshot.resources.manifest.blue.sha256 = 'different'
        assert.throws(() => buildRunComparison([entry, other]), /different examination/)
        for (const mutate of [
            (r) => {
                r.evidence.plan.modalities = []
            },
            (r) => {
                r.evidence.plan.modalities = ['text']
            },
            (r) => {
                delete r.evidence.snapshot.resources
            },
            (r) => {
                r.evidence.run.questions[2].prompt[1].sha256 = 'missing'
            }
        ]) {
            const broken = structuredClone(record)
            mutate(broken)
            assert.throws(() => validateRecord(broken))
        }
        for (const settings of [
            { modalities: ['text'] },
            { modalities: ['image'], selection: { mode: 'ids', requestedIds: ['plain', 'count'] } },
            { modalities: ['image'], selection: { mode: 'sample', sampleSize: 1 } }
        ]) {
            const subset = prepareExamination(source, settings, {
                resources: prepared.snapshot.resources
            })
            const pending = createExaminationRun({
                prepared: subset,
                url: 'http://localhost/fixture',
                model: 'fixture'
            }).getSnapshot()
            validateRecord(encode(pending))
            assert.equal(pending.plan.scope, 'subset')
        }
    })

test('image inability replies are incorrect, SKIP follows ordinary rules, HTTP errors stay ungraded without image-less retry', async (t) => {
    let status = 200
    let answer = 'I cannot see images.'
    let calls = 0
    const server = createServer(async (request, response) => {
        let text = ''
        for await (const chunk of request) text += chunk
        assert.equal(JSON.parse(text).messages.at(-1).content[1].type, 'image_url')
        calls += 1
        response.writeHead(status, { 'content-type': 'application/json' })
        response.end(
            JSON.stringify({ choices: [{ message: { role: 'assistant', content: answer } }] })
        )
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => {
        server.closeAllConnections()
        server.close()
    })
    for (const [reply, code, allowSkip, expected] of [
        ['I cannot see images.', 200, false, 'incorrect'],
        ['SKIP', 200, false, 'incorrect'],
        ['SKIP', 200, true, 'skipped'],
        ['', 400, false, 'errored']
    ]) {
        answer = reply
        status = code
        const prepared = prepareExamination(
            source,
            { selection: { mode: 'ids', requestedIds: ['count'] }, allowSkip },
            { examinationPath: path }
        )
        const handle = createExaminationRun({
            prepared,
            url: `http://127.0.0.1:${server.address().port}/`,
            model: 'fixture'
        })
        const result = await handle.start()
        assert.equal(result.run.questions[0].outcome, expected)
        assert.equal(result.run.status, 'completed')
        if (code !== 200) {
            assert.equal(result.run.summary.counts.errored, 1)
            assert.equal(result.run.summary.points.finalScore, null)
            assert.equal(result.run.questions[0].points, null)
        }
        validateRecord(encode(result))
    }
    assert.equal(calls, 4)
})

test('adapter accepts only ordered supported local image parts and preserves plain text', () => {
    const prepared = prepareExamination(source, {}, { examinationPath: path })
    const { resources } = prepared.snapshot
    const { content } = prepared.prompts.questions[2]
    const messages = [{ role: 'user', content }]
    const mapped = transportMessages(messages, resources)
    assert.deepEqual(transportMessages(mapped), mapped)
    assert.deepEqual(transportMessages([{ role: 'user', content: 'unchanged' }]), [
        { role: 'user', content: 'unchanged' }
    ])
    for (const invalid of [
        { role: 'assistant', content },
        { role: 'user', content: [] },
        { role: 'user', content: [null] },
        { role: 'user', content: [{ type: 'text', text: 42 }] },
        { role: 'user', content: [{ type: 'audio', value: 'x' }] },
        {
            role: 'user',
            content: [{ type: 'image_url', image_url: { url: 'https://example.com/image.png' } }]
        },
        { role: 'user', content: [{ type: 'image_url', image_url: { url: 1 } }] },
        { role: 'user', content: [{ type: 'image_url', image_url: {} }] }
    ])
        assert.throws(() =>
            prepareChatRequest({
                url: 'http://localhost/',
                model: 'fixture',
                messages: [invalid],
                resources
            })
        )
    assert.throws(() => transportMessages(messages))
    assert.throws(() => transportMessages(messages, { manifest: resources.manifest, blobs: {} }))
    const changed = structuredClone(resources)
    changed.manifest.blue.sha256 = 'wrong'
    assert.throws(() => transportMessages(messages, changed))
})

test('pending historical prompts cannot omit, replace, reorder, or embed required media', () => {
    const prepared = prepareExamination(source, {}, { examinationPath: path })
    const evidence = createExaminationRun({
        prepared,
        url: 'http://localhost/fixture',
        model: 'fixture'
    }).getSnapshot()
    for (const change of [
        (prompts) => {
            prompts[2].content = 'Image omitted'
        },
        (prompts) => {
            prompts[2].content[1].sha256 = 'wrong'
        },
        (prompts) => {
            prompts[5].content.reverse()
        },
        (prompts) => {
            prompts[0].content = [{ type: 'text', text: 'unexpected array' }]
        },
        (prompts) => {
            prompts[2].content.push({
                type: 'image_url',
                image_url: { url: 'data:image/png;base64,AAAA' }
            })
        }
    ]) {
        const changed = structuredClone(evidence)
        change(changed.prompts.questions)
        assert.throws(() => validateRecord(encode(changed)))
    }
})

test('historical modality filtering still rejects malformed original ID selections', () => {
    const prepared = prepareExamination(
        source,
        {
            modalities: ['image'],
            selection: { mode: 'ids', requestedIds: ['plain', 'count'] }
        },
        { examinationPath: path }
    )
    const evidence = createExaminationRun({
        prepared,
        url: 'http://localhost/fixture',
        model: 'fixture'
    }).getSnapshot()
    for (const ids of [
        [],
        ['plain', 'plain', 'count'],
        ['missing', 'count'],
        [null, 'count'],
        ['', 'count']
    ]) {
        const changed = structuredClone(evidence)
        changed.plan.selection.requestedIds = ids
        assert.throws(() => validateRecord(encode(changed)))
    }
    const changed = structuredClone(evidence)
    changed.plan.modalities = null
    assert.throws(() => validateRecord(encode(changed)))
})
