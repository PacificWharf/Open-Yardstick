import { createHash } from 'node:crypto'
import { closeSync, fstatSync, lstatSync, openSync, readSync, realpathSync } from 'node:fs'
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { PNG } from 'pngjs'
import jpeg from 'jpeg-js'

export const RESOURCE_LIMITS = Object.freeze({
    fileBytes: 8 * 1024 * 1024,
    totalBytes: 64 * 1024 * 1024,
    pixels: 16_000_000
})
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const mediaTypes = new Map([
    ['.png', 'image/png'],
    ['.jpg', 'image/jpeg'],
    ['.jpeg', 'image/jpeg']
])

// Use one portable spelling. Reject Windows drive/UNC/ADS/device paths on every platform.
export const validResourcePath = (value) =>
    typeof value === 'string' &&
    value.length > 0 &&
    !/[\\\x00-\x1f\x7f:%?#]/.test(value) &&
    value
        .split('/')
        .every(
            (part) =>
                part !== '' &&
                part !== '.' &&
                part !== '..' &&
                !/[. ]$/.test(part) &&
                !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part)
        )

export const inspectImage = (bytes, mediaType) => {
    if (!Buffer.isBuffer(bytes) || bytes.length === 0 || bytes.length > RESOURCE_LIMITS.fileBytes)
        throw new TypeError('Image must contain 1 byte through 8 MiB.')
    try {
        if (mediaType === 'image/png') {
            if (
                bytes.length < 33 ||
                bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
                bytes.toString('ascii', 12, 16) !== 'IHDR' ||
                bytes.readUInt32BE(16) === 0 ||
                bytes.readUInt32BE(20) === 0 ||
                bytes.readUInt32BE(16) * bytes.readUInt32BE(20) > RESOURCE_LIMITS.pixels
            )
                throw new Error()
            PNG.sync.read(bytes, { checkCRC: true })
        } else if (mediaType === 'image/jpeg') {
            if (bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9)
                throw new Error()
            jpeg.decode(bytes, {
                tolerantDecoding: false,
                maxResolutionInMP: RESOURCE_LIMITS.pixels / 1_000_000,
                maxMemoryUsageInMB: 256
            })
        } else throw new Error()
    } catch {
        throw new TypeError(
            'Invalid or unsupported image contents, or image exceeds 16 megapixels.'
        )
    }
}

const contained = (root, path) => {
    const remainder = relative(root, path)
    return remainder !== '..' && !remainder.startsWith(`..${sep}`) && !isAbsolute(remainder)
}
const checkedFile = (root, value) => {
    let path = root
    for (const part of value.split('/')) {
        path = join(path, part)
        if (lstatSync(path).isSymbolicLink())
            throw new TypeError('Symbolic links and junctions are not permitted.')
    }
    if (!contained(root, realpathSync(path)))
        throw new TypeError('Resource escapes the examination directory.')
    return path
}
const readResource = (root, value) => {
    const path = checkedFile(root, value)
    const before = lstatSync(path)
    if (!before.isFile() || before.size > RESOURCE_LIMITS.fileBytes)
        throw new TypeError('Resource must be a regular file no larger than 8 MiB.')
    const descriptor = openSync(path, 'r')
    try {
        const opened = fstatSync(descriptor)
        if (opened.dev !== before.dev || opened.ino !== before.ino)
            throw new TypeError('Resource changed while opening it.')
        const buffer = Buffer.alloc(RESOURCE_LIMITS.fileBytes + 1)
        let length = 0
        let count
        do {
            count = readSync(descriptor, buffer, length, buffer.length - length, null)
            length += count
        } while (count > 0 && length < buffer.length)
        checkedFile(root, value)
        const after = lstatSync(path)
        if (after.dev !== opened.dev || after.ino !== opened.ino || after.size !== length)
            throw new TypeError('Resource changed while reading it.')
        return buffer.subarray(0, length)
    } finally {
        closeSync(descriptor)
    }
}

// All declared binaries participate in full-examination identity, independently of selection.
export const loadResources = (examination, examinationPath) => {
    const entries = Object.entries(examination.resources ?? {}).filter(
        ([, resource]) => resource.type !== 'text'
    )
    if (entries.length === 0) return null
    if (typeof examinationPath !== 'string' || !isAbsolute(examinationPath))
        throw new TypeError(
            'Image resources require the examination JSON file location and accompanying local files.'
        )
    const root = realpathSync(dirname(resolve(examinationPath)))
    const manifest = new Map()
    const blobs = new Map()
    const paths = new Map()
    let total = 0
    for (const [id, resource] of entries) {
        try {
            if (resource.type !== 'image' || !validResourcePath(resource.value))
                throw new TypeError('Expected an image with a safe relative local path.')
            const mediaType = mediaTypes.get(extname(resource.value).toLowerCase())
            if (!mediaType)
                throw new TypeError('Supported image extensions are .png, .jpg, and .jpeg.')
            if (!paths.has(resource.value)) {
                const bytes = readResource(root, resource.value)
                inspectImage(bytes, mediaType)
                const sha256 = hash(bytes)
                const entry = { mediaType, byteLength: bytes.length, sha256 }
                paths.set(resource.value, entry)
                if (!blobs.has(sha256)) {
                    total += bytes.length
                    if (total > RESOURCE_LIMITS.totalBytes)
                        throw new TypeError('Examination resources exceed 64 MiB.')
                    blobs.set(sha256, {
                        mediaType,
                        byteLength: bytes.length,
                        base64: bytes.toString('base64')
                    })
                }
            }
            manifest.set(id, paths.get(resource.value))
        } catch (error) {
            const reason =
                error instanceof TypeError
                    ? error.message
                    : 'File is missing, unreadable, or not a permitted local resource.'
            throw new TypeError(`Resource ${JSON.stringify(id)} (${resource.value}): ${reason}`)
        }
    }
    return { manifest: Object.fromEntries(manifest), blobs: Object.fromEntries(blobs) }
}

export const examinationFingerprint = (sourceText, resources = null) => {
    if (resources === null)
        return {
            algorithm: 'sha256',
            encoding: 'utf8',
            value: hash(Buffer.from(sourceText, 'utf8'))
        }
    const manifest = Object.keys(resources.manifest)
        .sort()
        .map((id) => {
            const { mediaType, byteLength, sha256 } = resources.manifest[id]
            return [id, mediaType, byteLength, sha256]
        })
    return {
        algorithm: 'sha256',
        encoding: 'source-and-resources-1',
        value: hash(
            Buffer.from(
                JSON.stringify(['open-yardstick-resources-1', sourceText, manifest]),
                'utf8'
            )
        )
    }
}

// Verify historical snapshots without touching the original resource paths or regrading answers.
export const validateResourceSnapshot = (examination, resources) => {
    if (
        !object(resources) ||
        Object.keys(resources).sort().join() !== 'blobs,manifest' ||
        !object(resources.manifest) ||
        !object(resources.blobs)
    )
        throw new TypeError('Invalid resource snapshot.')
    const expected = Object.entries(examination.resources ?? {})
        .filter(([, item]) => item.type !== 'text')
        .map(([id]) => id)
        .sort()
    if (JSON.stringify(Object.keys(resources.manifest).sort()) !== JSON.stringify(expected))
        throw new TypeError('Resource manifest does not match the examination.')
    const used = new Set()
    let total = 0
    for (const id of expected) {
        const entry = resources.manifest[id]
        if (
            !object(entry) ||
            Object.keys(entry).sort().join() !== 'byteLength,mediaType,sha256' ||
            !/^[a-f0-9]{64}$/.test(entry.sha256) ||
            entry.mediaType !==
                mediaTypes.get(extname(examination.resources[id].value).toLowerCase())
        )
            throw new TypeError('Invalid resource manifest entry.')
        const blob = resources.blobs[entry.sha256]
        if (
            !object(blob) ||
            Object.keys(blob).sort().join() !== 'base64,byteLength,mediaType' ||
            blob.mediaType !== entry.mediaType ||
            blob.byteLength !== entry.byteLength ||
            typeof blob.base64 !== 'string' ||
            blob.base64.length > Math.ceil(RESOURCE_LIMITS.fileBytes / 3) * 4
        )
            throw new TypeError('Missing or inconsistent resource snapshot.')
        if (!used.has(entry.sha256)) {
            const bytes = Buffer.from(blob.base64, 'base64')
            if (
                bytes.toString('base64') !== blob.base64 ||
                bytes.length !== entry.byteLength ||
                hash(bytes) !== entry.sha256
            )
                throw new TypeError('Resource contents do not match their fingerprint.')
            inspectImage(bytes, entry.mediaType)
            used.add(entry.sha256)
            total += bytes.length
        }
    }
    if (used.size !== Object.keys(resources.blobs).length || total > RESOURCE_LIMITS.totalBytes)
        throw new TypeError('Unexpected or excessive resource snapshots.')
    return resources
}

export const questionModalities = (examination, question) => {
    const types = [
        ...new Set(
            (question.resources ?? [])
                .map((id) => examination.resources[id].type)
                .filter((type) => type !== 'text')
        )
    ]
    return types.length ? types : ['text']
}
export const eligibleQuestionIds = (examination, modalities) =>
    Object.keys(examination.questions).filter((id) =>
        questionModalities(examination, examination.questions[id]).every((type) =>
            modalities.includes(type)
        )
    )
