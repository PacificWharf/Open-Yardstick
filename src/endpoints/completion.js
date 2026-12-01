const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const count = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null)

export const normalizeUsage = (payload) => {
    const providerUsage = object(payload?.usage) ? payload.usage : null
    let inputTokens = count(providerUsage?.prompt_tokens)
    let outputTokens = count(providerUsage?.completion_tokens)
    let mapping =
        'prompt_tokens -> inputTokens; completion_tokens -> outputTokens. Invalid/missing counts remain null. Cached/reasoning breakdowns are not mapped without verified endpoint semantics.'
    if (
        providerUsage &&
        Object.hasOwn(providerUsage, 'total_tokens') &&
        inputTokens !== null &&
        outputTokens !== null &&
        (count(providerUsage.total_tokens) === null ||
            !Number.isSafeInteger(inputTokens + outputTokens) ||
            providerUsage.total_tokens !== inputTokens + outputTokens)
    ) {
        inputTokens = null
        outputTokens = null
        mapping += ' Inconsistent total_tokens; inclusive counts left unavailable.'
    }
    return {
        inputTokens,
        outputTokens,
        cachedInputTokens: null,
        reasoningOutputTokens: null,
        providerUsage,
        mapping
    }
}

export const classifyCompletion = (payload, httpStatus) => {
    const response = {
        classification: 'protocol_error',
        finishReason: null,
        returnedModel: null,
        refusal: null,
        providerMetadata: {}
    }
    if (object(payload)) {
        response.returnedModel = typeof payload.model === 'string' ? payload.model : null
        response.providerMetadata = Object.fromEntries(
            Object.entries(payload).filter(([key]) => !['choices', 'usage', 'model'].includes(key))
        )
    }
    if (httpStatus < 200 || httpStatus >= 300) {
        response.classification = 'http_error'
        return { rawAnswer: null, response }
    }
    if (
        !object(payload) ||
        !Array.isArray(payload.choices) ||
        payload.choices.length !== 1 ||
        !object(payload.choices[0])
    )
        return { rawAnswer: null, response }
    const choice = payload.choices[0]
    const { message } = choice
    response.finishReason = typeof choice.finish_reason === 'string' ? choice.finish_reason : null
    if (
        !object(message) ||
        message.role !== 'assistant' ||
        message.tool_calls != null ||
        message.function_call != null ||
        message.audio != null ||
        ['tool_calls', 'function_call'].includes(choice.finish_reason)
    )
        return { rawAnswer: null, response }
    if (
        message.refusal != null &&
        (typeof message.refusal !== 'string' || message.refusal.length === 0)
    )
        return { rawAnswer: null, response }
    response.refusal = message.refusal ?? null
    if (message.content == null) {
        response.classification =
            response.refusal === null ? 'missing_content' : 'structured_refusal'
        return { rawAnswer: null, response }
    }
    if (typeof message.content !== 'string') return { rawAnswer: null, response }
    response.classification = message.content.trim() === '' ? 'empty_text' : 'text'
    return { rawAnswer: message.content, response }
}
