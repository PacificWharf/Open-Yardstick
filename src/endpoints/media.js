const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const keys = (value, names) => object(value) && Object.keys(value).sort().join() === names

// Only this adapter boundary knows the Chat Completions image_url representation.
export const transportMessages = (messages, resources) =>
    messages.map((message) => {
        if (!Array.isArray(message?.content)) return message
        if (message.role !== 'user' || message.content.length === 0)
            throw new TypeError('Only user messages may contain nonempty multimodal content.')
        const content = message.content.map((part) => {
            if (keys(part, 'text,type') && part.type === 'text' && typeof part.text === 'string')
                return part
            if (keys(part, 'resourceId,sha256,type') && part.type === 'image') {
                const entry = resources?.manifest?.[part.resourceId]
                const blob = resources?.blobs?.[part.sha256]
                if (!entry || entry.sha256 !== part.sha256 || !blob)
                    throw new TypeError(
                        'Image content references an unavailable resource snapshot.'
                    )
                return {
                    type: 'image_url',
                    image_url: { url: `data:${blob.mediaType};base64,${blob.base64}` }
                }
            }
            // Expanded historical request evidence already contains the transport representation.
            if (
                keys(part, 'image_url,type') &&
                part.type === 'image_url' &&
                keys(part.image_url, 'url') &&
                typeof part.image_url.url === 'string' &&
                /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(part.image_url.url)
            )
                return part
            throw new TypeError(
                'Unsupported multimodal message part; images must use local resource snapshots.'
            )
        })
        return { ...message, content }
    })
