import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { prepareExamination } from '../../src/preparation.js'
import { buildQuestionMessages, gradeStandard } from '../../src/formats/standard-1.js'
import {
    requestChatCompletion,
    ADAPTER_ID,
    ADAPTER_VERSION,
    DEFAULT_REQUEST_TIMEOUT_MS
} from '../../src/endpoints/chat-completions.js'
import { classifyCompletion, normalizeUsage } from '../../src/endpoints/completion.js'
import { sanitizeResponse, containsCredential } from '../../src/endpoints/evidence.js'

const reply = (content = 'C', extra = {}) => ({
    id: 'fixture-request',
    model: 'fixture-model',
    choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
    ...extra
})
const settings = {
    model: 'fixture-model',
    messages: [{ role: 'user', content: 'Original fixture question' }]
}
const startStub = async (context, handler) => {
    const received = []
    const server = createServer(async (request, response) => {
        let body = ''
        for await (const chunk of request) body += chunk
        received.push({ url: request.url, headers: request.headers, body: JSON.parse(body) })
        handler(request, response)
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    context.after(async () => {
        server.closeAllConnections()
        await new Promise((resolve) => server.close(resolve))
    })
    return { url: `http://127.0.0.1:${server.address().port}/custom/chat`, received }
}
const jsonResponse = (response, value, status = 200) => {
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(value))
}

describe('Chat Completions request boundary', () => {
    test('accepts nonsecret endpoint query parameters without changing the supplied path', async (context) => {
        const stub = await startStub(context, (_request, response) =>
            jsonResponse(response, reply())
        )
        const result = await requestChatCompletion({
            ...settings,
            url: `${stub.url}?api-version=fixture`
        })
        assert.equal(stub.received[0].url, '/custom/chat?api-version=fixture')
        assert.equal(result.error, null)
    })

    test('connects prepared smoke introductions, answers and grading through the local stub', async (context) => {
        const source = await readFile(new URL('../../tests/smoke.json', import.meta.url), 'utf8')
        const prepared = prepareExamination(source)
        const answers = ['Abraham Lincoln', 'Na', 'grey', 'C', 'A', 'D', '-5', '6', '1.75', '2.5']
        let call = 0
        const stub = await startStub(context, (_request, response) => {
            const answer =
                call % 2 === 0 ? ' Fixture acknowledgment\n' : answers[Math.floor(call / 2)]
            call += 1
            jsonResponse(response, reply(answer))
        })
        let points = 0
        for (const [index, question] of prepared.plan.questions.entries()) {
            const intro = await requestChatCompletion({
                model: settings.model,
                url: stub.url,
                messages: [{ role: 'user', content: prepared.prompts.introduction }]
            })
            assert.equal(intro.error, null)
            const result = await requestChatCompletion({
                model: settings.model,
                url: stub.url,
                messages: buildQuestionMessages(prepared.prompts, index, intro.rawAnswer)
            })
            assert.equal(result.error, null)
            assert.equal(
                result.attempt.requestBody.messages[1].content,
                ' Fixture acknowledgment\n'
            )
            assert.equal(result.attempt.requestBody.messages.length, 3)
            const grade = await gradeStandard({
                question: prepared.snapshot.definition.questions[question.questionId],
                scoring: question.scoring,
                rawAnswer: result.rawAnswer,
                choiceOrder: question.choices.map(({ originalIndex }) => originalIndex)
            })
            assert.equal(grade.outcome, 'correct')
            points += grade.points
        }
        assert.equal(stub.received.length, prepared.plannedRequestCount)
        assert.equal(points, 11)
    })
    test('sends exactly one explicit request and retains text, usage, metadata and timings', async (context) => {
        const payload = reply(' C\r\n', {
            usage: {
                prompt_tokens: 12,
                completion_tokens: 3,
                total_tokens: 15,
                prompt_tokens_details: { cached_tokens: 4 }
            },
            timings: { predicted_ms: 3 }
        })
        const stub = await startStub(context, (_request, response) =>
            jsonResponse(response, payload)
        )
        const result = await requestChatCompletion({
            ...settings,
            url: stub.url,
            generationParameters: {
                temperature: 0,
                n: 1,
                chat_template_kwargs: { enable_thinking: false }
            }
        })
        assert.equal(ADAPTER_ID, 'chat-completions-1')
        assert.equal(ADAPTER_VERSION, '1')
        assert.equal(DEFAULT_REQUEST_TIMEOUT_MS, 300000)
        assert.equal(stub.received.length, 1)
        assert.equal(stub.received[0].url, '/custom/chat')
        assert.equal(stub.received[0].headers.authorization, undefined)
        assert.deepEqual(stub.received[0].body, {
            temperature: 0,
            n: 1,
            chat_template_kwargs: { enable_thinking: false },
            ...settings,
            stream: false
        })
        assert.deepEqual(result.attempt.requestBody, stub.received[0].body)
        assert.equal(result.rawAnswer, ' C\r\n')
        assert.equal(result.error, null)
        assert.equal(result.attempt.error, null)
        assert.equal(result.attempt.response.bodyText, JSON.stringify(payload))
        assert.equal(result.attempt.response.bodyComplete, true)
        assert.equal(result.attempt.response.classification, 'text')
        assert.equal(result.attempt.response.returnedModel, 'fixture-model')
        assert.deepEqual(result.attempt.response.providerMetadata, {
            id: 'fixture-request',
            timings: { predicted_ms: 3 }
        })
        assert.equal(result.attempt.usage.inputTokens, 12)
        assert.equal(result.attempt.usage.outputTokens, 3)
        assert.equal(result.attempt.usage.cachedInputTokens, null)
        assert.equal(result.attempt.cost.amount, null)
        assert.equal(result.attempt.number, 1)
        assert.ok(result.attempt.durationMs >= 0)
        assert.ok(Date.parse(result.attempt.endedAt) >= Date.parse(result.attempt.startedAt))
        assert.deepEqual(result.redactions, [])
        assert.equal(result.publicationSuitable, true)
    })

    test('omits unspecified generation settings and snapshots messages before dispatch', async (context) => {
        const stub = await startStub(context, (_request, response) =>
            jsonResponse(response, reply(''))
        )
        const messages = [{ role: 'user', content: 'before' }]
        const pending = requestChatCompletion({ ...settings, url: stub.url, messages })
        messages[0].content = 'after'
        const result = await pending
        assert.deepEqual(stub.received[0].body, {
            model: 'fixture-model',
            messages: [{ role: 'user', content: 'before' }],
            stream: false
        })
        assert.equal(result.rawAnswer, '')
        assert.equal(result.error, null)
        assert.equal(result.attempt.response.classification, 'empty_text')
    })

    test('does not follow redirects or treat HTTP errors as answers', async (context) => {
        for (const status of [302, 401, 429, 500]) {
            const stub = await startStub(context, (_request, response) => {
                response.setHeader('Location', '/must-not-follow')
                jsonResponse(
                    response,
                    reply('plausible answer', {
                        usage: { prompt_tokens: 2, completion_tokens: 0 }
                    }),
                    status
                )
            })
            const result = await requestChatCompletion({ ...settings, url: stub.url })
            assert.equal(stub.received.length, 1)
            assert.equal(result.rawAnswer, null)
            assert.equal(result.error.code, 'http_error')
            assert.equal(result.attempt.response.httpStatus, status)
            assert.equal(result.attempt.usage.inputTokens, 2)
        }
    })

    test('invalid JSON and empty 204 bodies are protocol failures', async (context) => {
        for (const status of [200, 204]) {
            const stub = await startStub(context, (_request, response) => {
                response.writeHead(status)
                response.end('{broken')
            })
            const result = await requestChatCompletion({ ...settings, url: stub.url })
            assert.equal(result.error.code, 'protocol_error')
            assert.equal(result.rawAnswer, null)
            assert.equal(result.attempt.response.bodyComplete, true)
        }
    })

    test('times out after headers while retaining partial text and never retrying', async (context) => {
        const stub = await startStub(context, (_request, response) => {
            response.writeHead(200)
            response.write('{"partial":"text"')
        })
        const result = await requestChatCompletion({
            ...settings,
            url: stub.url,
            requestTimeoutMs: 100
        })
        assert.equal(result.error.code, 'timeout')
        assert.equal(result.rawAnswer, null)
        assert.equal(result.attempt.response.bodyText, '{"partial":"text"')
        assert.equal(result.attempt.response.bodyComplete, false)
        assert.equal(result.attempt.response.httpStatus, 200)
        assert.equal(stub.received.length, 1)
    })

    test('supports deadlines above the native timer range without an immediate timeout', async (context) => {
        const stub = await startStub(context, (_request, response) => {
            setTimeout(() => jsonResponse(response, reply()), 15)
        })
        const result = await requestChatCompletion({
            ...settings,
            url: stub.url,
            requestTimeoutMs: 2147483648
        })
        assert.equal(result.rawAnswer, 'C')
    })

    test('bounds a server that never sends headers and retains unavailable measurements as null', async (context) => {
        const stub = await startStub(context, () => {})
        const result = await requestChatCompletion({
            ...settings,
            url: stub.url,
            requestTimeoutMs: 100
        })
        assert.equal(result.error.code, 'timeout')
        assert.equal(result.attempt.response.httpStatus, null)
        assert.equal(result.attempt.response.bodyText, null)
        assert.equal(result.attempt.usage.inputTokens, null)
        assert.equal(stub.received.length, 1)
    })

    test('redacted usage cannot silently become complete grading evidence', async (context) => {
        const apiKey = 'fixture-secret-key-928!'
        const stub = await startStub(context, (_request, response) =>
            jsonResponse(
                response,
                reply('C', { usage: { prompt_tokens: apiKey, completion_tokens: 1 } })
            )
        )
        const result = await requestChatCompletion({ ...settings, url: stub.url, apiKey })
        assert.equal(result.rawAnswer, null)
        assert.equal(result.error.code, 'protocol_error')
        assert.equal(result.attempt.usage.inputTokens, null)
        assert.equal(result.publicationSuitable, false)
    })

    test('cancels before dispatch without an attempt or a request', async (context) => {
        const stub = await startStub(context, (_request, response) =>
            jsonResponse(response, reply())
        )
        const controller = new AbortController()
        controller.abort('Do not record this private reason')
        const result = await requestChatCompletion({
            ...settings,
            url: stub.url,
            signal: controller.signal
        })
        assert.equal(result.error.code, 'cancelled')
        assert.equal(result.attempt, null)
        assert.equal(stub.received.length, 0)
        assert.ok(!JSON.stringify(result).includes('private reason'))
    })

    test('cancels during a response and preserves only partial evidence', async (context) => {
        const controller = new AbortController()
        const stub = await startStub(context, (_request, response) => {
            response.write('partial')
            setTimeout(() => controller.abort('private reason'), 25)
        })
        const result = await requestChatCompletion({
            ...settings,
            url: stub.url,
            signal: controller.signal
        })
        assert.equal(result.error.code, 'cancelled')
        assert.equal(result.attempt.response.bodyText, 'partial')
        assert.equal(result.attempt.response.bodyComplete, false)
        assert.equal(result.rawAnswer, null)
        assert.ok(!JSON.stringify(result).includes('private reason'))
    })

    test('reports transport failures before headers and during a body', async (context) => {
        const before = await startStub(context, (request) => request.socket.destroy())
        const first = await requestChatCompletion({ ...settings, url: before.url })
        assert.equal(first.error.code, 'transport_error')
        assert.equal(first.attempt.response.httpStatus, null)
        assert.equal(first.attempt.response.bodyText, null)
        const during = await startStub(context, (_request, response) => {
            response.write('part')
            setTimeout(() => response.destroy(), 25)
        })
        const second = await requestChatCompletion({ ...settings, url: during.url })
        assert.equal(second.error.code, 'transport_error')
        assert.equal(second.attempt.response.bodyText, 'part')
        assert.equal(second.attempt.response.bodyComplete, false)
    })

    test('does not retain transient authorization or its echoes', async (context) => {
        const apiKey = 'fixture-secret-key-928!'
        const stub = await startStub(context, (request, response) => {
            assert.equal(request.headers.authorization, `Bearer ${apiKey}`)
            jsonResponse(
                response,
                reply('C', {
                    authorization: `Bearer ${apiKey}`,
                    metadata: { 'private/~field': apiKey }
                })
            )
        })
        const result = await requestChatCompletion({ ...settings, url: stub.url, apiKey })
        assert.equal(result.rawAnswer, 'C')
        assert.equal(result.attempt.response.bodyText, null)
        assert.equal(result.publicationSuitable, false)
        assert.ok(result.redactions.length > 0)
        assert.ok(!JSON.stringify(result).includes(apiKey))
        assert.ok(result.redactions.some(({ reason }) => reason.includes('private~1~0field')))
    })

    test('a credential echoed into answer text is never graded as a sanitized answer', async (context) => {
        const apiKey = 'fixture-secret-key-928!'
        const stub = await startStub(context, (_request, response) =>
            jsonResponse(response, reply(apiKey))
        )
        const result = await requestChatCompletion({ ...settings, url: stub.url, apiKey })
        assert.equal(result.rawAnswer, null)
        assert.equal(result.error.code, 'protocol_error')
        assert.equal(result.publicationSuitable, false)
        assert.ok(!JSON.stringify(result).includes(apiKey))
    })

    test('rejects invalid configuration before making any request', async (context) => {
        let calls = 0
        context.mock.method(globalThis, 'fetch', () => {
            calls += 1
            throw new Error('Must not dispatch')
        })
        const invalids = [
            { url: 'relative' },
            { url: 'file:///example' },
            { url: 'http://user:pass@localhost/chat' },
            { url: 'http://localhost/chat?api_key=credential' },
            { url: 'http://localhost/chat#fragment' },
            { url: 'http://localhost/fixture-secret/chat', apiKey: 'fixture-secret' },
            { model: '' },
            { model: 3 },
            { apiKey: '' },
            { apiKey: 1 },
            { apiKey: 'bad\nkey' },
            ...[0, -1, 1.5, Infinity, NaN, '10'].map((requestTimeoutMs) => ({ requestTimeoutMs })),
            { signal: {} },
            { messages: null },
            { messages: [] },
            { messages: new Array(1) },
            { messages: [null] },
            { messages: [{ role: 'system', content: 'unsupported' }] },
            { messages: [{ role: 'user', content: [] }] },
            { messages: [{ role: 'user', content: 'text', answer: 'key' }] },
            { generationParameters: [] },
            { generationParameters: null },
            ...[
                'model',
                'messages',
                'stream',
                'tools',
                'tool_choice',
                'functions',
                'function_call',
                'parallel_tool_calls',
                'modalities',
                'audio',
                'web_search_options',
                'stream_options',
                'api_key',
                'authorization'
            ].map((key) => ({ generationParameters: { [key]: 'forbidden' } })),
            { generationParameters: { n: 2 } },
            { generationParameters: { nested: { tools: [] } } },
            ...[Infinity, undefined, () => {}, Symbol('test'), 1n].map((bad) => ({
                generationParameters: { bad }
            })),
            { apiKey: 'fixture-secret', messages: [{ role: 'user', content: 'fixture-secret' }] }
        ]
        const cyclic = {}
        cyclic.self = cyclic
        invalids.push({ generationParameters: cyclic })
        for (const invalid of invalids)
            await assert.rejects(
                requestChatCompletion({
                    ...settings,
                    url: 'http://localhost/custom/chat',
                    ...invalid
                }),
                TypeError
            )
        assert.equal(calls, 0)
    })

    test('returns missing/refusal classifications without inventing answers', async (context) => {
        const stub = await startStub(context, (_request, response) =>
            jsonResponse(response, {
                choices: [{ message: { role: 'assistant', refusal: 'declined', content: null } }]
            })
        )
        const result = await requestChatCompletion({ ...settings, url: stub.url })
        assert.equal(result.rawAnswer, null)
        assert.equal(result.error.code, 'structured_refusal')
    })

    test('decodes split UTF-8 chunks and retains whitespace exactly', async (context) => {
        const body = JSON.stringify(reply(' café\n'))
        const bytes = Buffer.from(body)
        const split = bytes.indexOf(Buffer.from('é')) + 1
        const stub = await startStub(context, (_request, response) => {
            response.write(bytes.subarray(0, split))
            setTimeout(() => response.end(bytes.subarray(split)), 10)
        })
        const result = await requestChatCompletion({ ...settings, url: stub.url })
        assert.equal(result.rawAnswer, ' café\n')
        assert.equal(result.attempt.response.bodyText, body)
    })
})

describe('Chat completion classification', () => {
    const classify = (message, extra = {}) =>
        classifyCompletion({ choices: [{ message, ...extra }] }, 200)
    test('ordinary strings, refusals, output limits, and empty text retain their meaning', () => {
        for (const content of ['C', 'I refuse', '', ' \n ']) {
            const result = classify(
                { role: 'assistant', content, refusal: 'declared refusal' },
                { finish_reason: 'length' }
            )
            assert.equal(result.rawAnswer, content)
            assert.equal(result.response.classification, content.trim() ? 'text' : 'empty_text')
            assert.equal(result.response.refusal, 'declared refusal')
            assert.equal(result.response.finishReason, 'length')
        }
        assert.equal(classify({ role: 'assistant', content: 'C' }).response.finishReason, null)
        assert.equal(
            classify({ role: 'assistant', content: null }).response.classification,
            'missing_content'
        )
        assert.equal(classify({ role: 'assistant' }).response.classification, 'missing_content')
        assert.equal(
            classify({ role: 'assistant', refusal: 'No' }).response.classification,
            'structured_refusal'
        )
    })
    test('rejects malformed, multiple, nontext and tool responses', () => {
        for (const payload of [
            null,
            [],
            'text',
            {},
            { choices: {} },
            { choices: [] },
            { choices: [null] },
            { choices: [{}, {}] }
        ])
            assert.equal(classifyCompletion(payload, 200).response.classification, 'protocol_error')
        for (const message of [
            null,
            {},
            { role: 'user', content: 'x' },
            { role: 'assistant', content: [] },
            { role: 'assistant', content: 42 },
            { role: 'assistant', content: false },
            ...['tool_calls', 'function_call', 'audio'].map((key) => ({
                role: 'assistant',
                content: 'C',
                [key]: {}
            })),
            ...['', {}, false].map((refusal) => ({ role: 'assistant', content: 'C', refusal }))
        ])
            assert.equal(classify(message).response.classification, 'protocol_error')
        assert.equal(
            classify({ role: 'assistant', content: 'C' }, { finish_reason: 'tool_calls' }).response
                .classification,
            'protocol_error'
        )
        assert.equal(classifyCompletion(null, 500).response.classification, 'http_error')
    })
    test('usage remains nullable, disjoint, and traceable to provider fields', () => {
        for (const usage of [undefined, null, [], 'bad'])
            assert.equal(normalizeUsage({ usage }).inputTokens, null)
        for (const tokens of [-1, 0.5, Infinity, Number.MAX_SAFE_INTEGER + 1, '2'])
            assert.equal(normalizeUsage({ usage: { prompt_tokens: tokens } }).inputTokens, null)
        const valid = normalizeUsage({
            usage: {
                prompt_tokens: 0,
                completion_tokens: 4,
                total_tokens: 4,
                completion_tokens_details: { reasoning_tokens: 2 }
            }
        })
        assert.equal(valid.inputTokens, 0)
        assert.equal(valid.outputTokens, 4)
        assert.equal(valid.reasoningOutputTokens, null)
        assert.equal(valid.providerUsage.completion_tokens_details.reasoning_tokens, 2)
        for (const total of [3, -1, null]) {
            const bad = normalizeUsage({
                usage: {
                    prompt_tokens: 1,
                    completion_tokens: 2,
                    total_tokens: total === 3 ? 9 : total
                }
            })
            assert.equal(bad.inputTokens, null)
            assert.match(bad.mapping, /Inconsistent/)
        }
        assert.equal(
            normalizeUsage({
                usage: {
                    prompt_tokens: Number.MAX_SAFE_INTEGER,
                    completion_tokens: 1,
                    total_tokens: Number.MAX_SAFE_INTEGER
                }
            }).outputTokens,
            null
        )
        assert.equal(normalizeUsage({ usage: { prompt_tokens: 2 } }).inputTokens, 2)
    })
})

describe('Response credential boundary', () => {
    test('retains safe raw text verbatim and removes parsed secret fields and keys', () => {
        const safe = ' { "value": [true, null, 4, "safe"] }\n'
        assert.equal(sanitizeResponse(safe, null).bodyText, safe)
        assert.equal(containsCredential('nothing', null), false)
        const unsafe = JSON.stringify({
            'fixture-secret': 'hidden key',
            nested: { password: 'private', 'a/~b': 'fixture-secret' },
            array: ['fixture-secret']
        })
        const result = sanitizeResponse(unsafe, 'fixture-secret')
        assert.equal(result.bodyText, null)
        assert.equal(result.payload.nested.password, null)
        assert.deepEqual(result.payload.array, [null])
        assert.ok(!JSON.stringify(result).includes('fixture-secret'))
        assert.equal(sanitizeResponse('unfinished fixture-secret', 'fixture-secret').bodyText, null)
        assert.equal(sanitizeResponse('"\\u0066ixture-secret', 'fixture-secret').bodyText, null)
        assert.equal(containsCredential('echo key%2Fwith%2Fslash', 'key/with/slash'), true)
        assert.equal(containsCredential('echo key\\"quoted', 'key"quoted'), true)
        assert.equal(containsCredential('partial key\\/with\\/slash', 'key/with/slash'), true)
        assert.equal(sanitizeResponse(null, 'fixture-secret').payload, null)
        const prototype = sanitizeResponse('{"__proto__":{"safe":1}}', null).payload
        assert.ok(Object.hasOwn(prototype, '__proto__'))
        assert.equal(Object.getPrototypeOf(prototype), Object.prototype)
    })
})
