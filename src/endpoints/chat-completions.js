import { performance } from 'node:perf_hooks'
import { transportMessages } from './media.js'
import { sanitizeResponse, containsCredential, sensitiveKey } from './evidence.js'
import { classifyCompletion, normalizeUsage } from './completion.js'

export const ADAPTER_ID = 'chat-completions-1'
export const ADAPTER_VERSION = '1'
export const DEFAULT_REQUEST_TIMEOUT_MS = 300000
const MAX_TIMER_DELAY_MS = 2147483647
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const failure = (code) => ({ code, message: `Chat request failed: ${code}.` })
const forbiddenParameters = new Set([
    'model',
    'messages',
    'stream',
    'stream_options',
    'tools',
    'tool_choice',
    'functions',
    'function_call',
    'parallel_tool_calls',
    'modalities',
    'audio',
    'web_search_options'
])

const jsonCopy = (value) => {
    try {
        return JSON.parse(
            JSON.stringify(value, (_key, item) => {
                if (typeof item === 'number' && !Number.isFinite(item)) throw new TypeError()
                if (['undefined', 'function', 'symbol', 'bigint'].includes(typeof item))
                    throw new TypeError()
                return item
            })
        )
    } catch {
        throw new TypeError('Request data must be finite JSON values.')
    }
}

const validateParameters = (parameters) => {
    for (const [key, value] of Object.entries(parameters)) {
        if (sensitiveKey(key) || forbiddenParameters.has(key) || (key === 'n' && value !== 1))
            throw new TypeError('Generation parameters contain a reserved or credential field.')
        if (value !== null && typeof value === 'object') validateParameters(value)
    }
}

// Pure preflight shared with the runner. Returned data contains no authorization token.
export const prepareChatRequest = ({
    url,
    model,
    messages,
    resources,
    generationParameters = {},
    apiKey = null,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    signal
}) => {
    let endpoint
    try {
        endpoint = new URL(url)
    } catch {
        throw new TypeError('A complete HTTP(S) endpoint URL is required.')
    }
    if (
        !['http:', 'https:'].includes(endpoint.protocol) ||
        endpoint.username ||
        endpoint.password ||
        [...endpoint.searchParams.keys()].some(sensitiveKey) ||
        endpoint.hash
    )
        throw new TypeError(
            'Use an HTTP(S) URL without credentials, credential query parameters, or a fragment.'
        )
    if (typeof model !== 'string' || !model.trim())
        throw new TypeError('A model identifier is required.')
    if (
        apiKey !== null &&
        (typeof apiKey !== 'string' || !apiKey.trim() || /[^\x21-\x7e]/.test(apiKey))
    )
        throw new TypeError('API key must be a nonempty printable token without whitespace.')
    if (containsCredential(endpoint.href, apiKey))
        throw new TypeError('Endpoint URL contains credential material.')
    if (
        !Number.isInteger(requestTimeoutMs) ||
        !Number.isFinite(requestTimeoutMs) ||
        requestTimeoutMs <= 0
    )
        throw new TypeError('Request timeout must be a positive finite integer.')
    if (signal !== undefined && !(signal instanceof AbortSignal))
        throw new TypeError('Cancellation requires an AbortSignal.')
    if (
        !Array.isArray(messages) ||
        messages.length === 0 ||
        Array.from(messages).some(
            (message) =>
                !object(message) ||
                !['system', 'user', 'assistant'].includes(message.role) ||
                (typeof message.content !== 'string' && !Array.isArray(message.content)) ||
                Object.keys(message).some((key) => !['role', 'content'].includes(key))
        )
    )
        throw new TypeError('Supply only prepared system/user/assistant text messages.')
    if (!object(generationParameters))
        throw new TypeError('Generation parameters must be an object.')
    const parameters = jsonCopy(generationParameters)
    validateParameters(parameters)
    const requestBody = jsonCopy({
        ...parameters,
        model,
        messages: transportMessages(messages, resources),
        stream: false
    })
    const wireBody = JSON.stringify(requestBody)
    if (apiKey && containsCredential(wireBody, apiKey))
        throw new TypeError('Request body contains credential material.')
    return { endpoint: endpoint.href, requestBody, wireBody, requestTimeoutMs }
}

// Each call is one attempt. No examination definitions, credentials in evidence, or run state.
export const requestChatCompletion = async (options) => {
    const { apiKey = null, signal } = options
    const { endpoint, requestBody, wireBody, requestTimeoutMs } = prepareChatRequest(options)
    if (signal?.aborted)
        return {
            rawAnswer: null,
            attempt: null,
            error: failure('cancelled'),
            redactions: [],
            publicationSuitable: true
        }

    const controller = new AbortController()
    let stopReason = null
    const stop = (reason) => {
        if (stopReason === null) {
            stopReason = reason
            controller.abort()
        }
    }
    const cancel = () => stop('cancelled')
    signal?.addEventListener('abort', cancel, { once: true })
    const response = {
        httpStatus: null,
        bodyText: null,
        bodyComplete: false,
        classification: null,
        finishReason: null,
        returnedModel: null,
        refusal: null,
        providerMetadata: {}
    }
    let rawBody = null
    let timer
    let reader
    const decoder = new TextDecoder()
    const startedAt = new Date().toISOString()
    const start = performance.now()
    // Chunk long deadlines instead of letting native timer overflow turn them into 1 ms.
    const armTimeout = () => {
        const remaining = requestTimeoutMs - (performance.now() - start)
        if (remaining <= 0) stop('timeout')
        else timer = setTimeout(armTimeout, Math.min(remaining, MAX_TIMER_DELAY_MS))
    }
    armTimeout()
    try {
        const headers = { 'Content-Type': 'application/json' }
        if (apiKey !== null) headers.Authorization = `Bearer ${apiKey}`
        const received = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: wireBody,
            redirect: 'manual',
            signal: controller.signal
        })
        response.httpStatus = received.status
        rawBody = ''
        if (received.body !== null) {
            reader = received.body.getReader()
            while (true) {
                const chunk = await reader.read()
                if (chunk.done) break
                rawBody += decoder.decode(chunk.value, { stream: true })
            }
        }
        rawBody += decoder.decode()
        response.bodyComplete = true
    } catch {
        // Error objects and abort reasons can contain secrets or machine paths; never retain them.
        response.classification = stopReason ?? 'transport_error'
        if (rawBody !== null) rawBody += decoder.decode()
    } finally {
        clearTimeout(timer)
        signal?.removeEventListener('abort', cancel)
        reader?.releaseLock()
    }
    const durationMs = performance.now() - start
    const endedAt = new Date().toISOString()
    if (stopReason !== null) response.classification = stopReason
    const evidence = sanitizeResponse(rawBody, apiKey)
    response.bodyText = evidence.bodyText
    const usage = normalizeUsage(evidence.payload)
    let rawAnswer = null
    if (response.classification === null) {
        const classified = classifyCompletion(evidence.payload, response.httpStatus)
        Object.assign(response, classified.response)
        ;({ rawAnswer } = classified)
        if (
            evidence.essentialRedacted &&
            ['text', 'empty_text', 'missing_content', 'structured_refusal'].includes(
                response.classification
            )
        ) {
            response.classification = 'protocol_error'
            rawAnswer = null
        }
    }
    const error = ['text', 'empty_text'].includes(response.classification)
        ? null
        : failure(response.classification)
    const attempt = {
        number: 1,
        startedAt,
        endedAt,
        durationMs,
        requestBody,
        response,
        usage,
        cost: {
            amount: null,
            currency: null,
            complete: false,
            reason: 'No price basis configured.',
            components: []
        },
        error
    }
    return {
        rawAnswer,
        attempt,
        error,
        redactions: evidence.redactions,
        publicationSuitable: evidence.redactions.length === 0
    }
}
