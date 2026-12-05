import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { syncBuiltinESMExports } from 'node:module'
import { createHash } from 'node:crypto'
import { crc32 } from 'node:zlib'
import { PNG } from 'pngjs'
import { inspectExamination } from '../src/examinations.js'
import { prepareExamination } from '../src/preparation.js'
import {
    RESOURCE_LIMITS,
    validResourcePath,
    inspectImage,
    loadResources,
    examinationFingerprint,
    validateResourceSnapshot,
    questionModalities,
    eligibleQuestionIds
} from '../src/resources.js'

const smokePath = fileURLToPath(new URL('../tests/smoke-multimodal.json', import.meta.url))
const source = fs.readFileSync(smokePath, 'utf8')
const definition = JSON.parse(source)
const png = fs.readFileSync(
    new URL('../tests/resources/smoke-multimodal/three-squares.png', import.meta.url)
)
const jpg = fs.readFileSync(
    new URL('../tests/resources/smoke-multimodal/two-squares.jpg', import.meta.url)
)
const fixture = (t) => {
    const directory = fs.mkdtempSync(join(tmpdir(), 'yardstick-media-'))
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
    fs.writeFileSync(join(directory, 'figure.png'), png)
    return {
        directory,
        path: join(directory, 'exam.json'),
        examination: { resources: { figure: { type: 'image', value: 'figure.png' } } }
    }
}

test('aggregate byte limits apply to unique files and saved snapshots', (t) => {
    const f = fixture(t)
    const manifests = {}
    const blobs = {}
    const examination = { resources: {} }
    for (let index = 0; index < 9; index += 1) {
        const chunk = Buffer.alloc(RESOURCE_LIMITS.fileBytes - png.length - 32, 65 + index)
        chunk.write('tEXt', 0, 'ascii')
        const length = Buffer.alloc(4)
        length.writeUInt32BE(chunk.length - 4)
        const crc = Buffer.alloc(4)
        crc.writeUInt32BE(crc32(chunk))
        const bytes = Buffer.concat([png.subarray(0, -12), length, chunk, crc, png.subarray(-12)])
        const id = String(index)
        examination.resources[id] = { type: 'image', value: `${id}.png` }
        fs.writeFileSync(join(f.directory, `${id}.png`), bytes)
        const sha256 = createHash('sha256').update(bytes).digest('hex')
        manifests[id] = { sha256, byteLength: bytes.length, mediaType: 'image/png' }
        blobs[sha256] = {
            byteLength: bytes.length,
            mediaType: 'image/png',
            base64: bytes.toString('base64')
        }
    }
    assert.throws(() => loadResources(examination, f.path), /64 MiB/)
    assert.throws(
        () => validateResourceSnapshot(examination, { manifest: manifests, blobs }),
        /excessive/
    )
})

test('portable resource paths reject traversal, URLs, absolute and Windows special paths', () => {
    for (const path of ['resources/arka/T-1.png', 'image.JPEG', 'a b/figure.png'])
        assert.equal(validResourcePath(path), true)
    for (const path of [
        null,
        1,
        '',
        '/image.png',
        '//host/share/a.png',
        'C:/a.png',
        'C:a.png',
        '../a.png',
        './a.png',
        'a/../b.png',
        'a//b.png',
        'a\\b.png',
        'https://example.com/a.png',
        'data:image/png;base64,a',
        'a%2fb.png',
        'a.png?x',
        'a.png#x',
        'a\0.png',
        'aux.png',
        'NUL',
        'COM1.txt',
        'a./b.png',
        'a /b.png'
    ])
        assert.equal(validResourcePath(path), false, String(path))
    assert.equal(inspectExamination(source).valid, true)
    const bad = structuredClone(definition)
    bad.resources.blue.value = '../escape.png'
    assert.equal(inspectExamination(JSON.stringify(bad)).valid, false)
})

test('image decoding verifies PNG CRC/data, JPEG scans, media type, and byte/pixel limits', () => {
    inspectImage(png, 'image/png')
    inspectImage(jpg, 'image/jpeg')
    for (const value of [
        null,
        new Uint8Array(),
        Buffer.alloc(0),
        Buffer.alloc(RESOURCE_LIMITS.fileBytes + 1)
    ])
        assert.throws(() => inspectImage(value, 'image/png'), /1 byte/)
    for (const bytes of [Buffer.from('x'), jpg, Buffer.alloc(34), png.subarray(0, 33)])
        assert.throws(() => inspectImage(bytes, 'image/png'), /Invalid/)
    for (const offset of [0, 12, 20, 50]) {
        const broken = Buffer.from(png)
        broken[offset] = (broken[offset] + 1) % 256
        assert.throws(() => inspectImage(broken, 'image/png'))
    }
    for (const [width, height] of [
        [0, 1],
        [1, 0],
        [10000, 10000]
    ]) {
        const broken = Buffer.from(png)
        broken.writeUInt32BE(width, 16)
        broken.writeUInt32BE(height, 20)
        assert.throws(() => inspectImage(broken, 'image/png'))
    }
    for (const bytes of [
        Buffer.from('x'),
        png,
        jpg.subarray(0, 20),
        Buffer.from([255, 216, 255, 217])
    ])
        assert.throws(() => inspectImage(bytes, 'image/jpeg'))
    assert.throws(() => inspectImage(png, 'image/gif'))
})

test('loads once per path, deduplicates equal bytes, and hashes content independently of location', (t) => {
    const a = fixture(t)
    const b = fixture(t)
    fs.copyFileSync(join(a.directory, 'figure.png'), join(a.directory, 'copy.png'))
    a.examination.resources.other = { type: 'image', value: 'figure.png' }
    a.examination.resources.copy = { type: 'image', value: 'copy.png' }
    const originalOpen = fs.openSync
    let opened = 0
    t.mock.method(fs, 'openSync', (...args) => {
        opened += 1
        return originalOpen(...args)
    })
    syncBuiltinESMExports()
    t.after(() => {
        t.mock.restoreAll()
        syncBuiltinESMExports()
    })
    const loaded = loadResources(a.examination, a.path)
    assert.equal(opened, 2)
    assert.equal(Object.keys(loaded.blobs).length, 1)
    assert.equal(Object.keys(loaded.manifest).length, 3)
    assert.deepEqual(validateResourceSnapshot(a.examination, loaded), loaded)
    assert.deepEqual(loadResources(b.examination, b.path).manifest.figure, loaded.manifest.figure)
    const first = examinationFingerprint('same', loadResources(b.examination, b.path))
    const changed = PNG.sync.read(png)
    changed.data[0] = 10
    fs.writeFileSync(join(b.directory, 'figure.png'), PNG.sync.write(changed))
    assert.notDeepEqual(examinationFingerprint('same', loadResources(b.examination, b.path)), first)
    const reordered = {
        ...loaded,
        manifest: Object.fromEntries(Object.entries(loaded.manifest).reverse())
    }
    assert.deepEqual(
        examinationFingerprint('same', loaded),
        examinationFingerprint('same', reordered)
    )
    assert.equal(loadResources({}), null)
    assert.equal(loadResources({ resources: { t: { type: 'text', value: 'passage' } } }), null)
})

test('missing, unsupported, oversized and nonregular resource files fail preparation', (t) => {
    const f = fixture(t)
    for (const path of [undefined, null, 'exam.json'])
        assert.throws(() => loadResources(f.examination, path), /location/)
    for (const value of ['missing.png', '../figure.png', 'figure.gif']) {
        f.examination.resources.figure.value = value
        assert.throws(() => loadResources(f.examination, f.path), /Resource "figure"/)
    }
    f.examination.resources.figure = { type: 'audio', value: 'figure.png' }
    assert.throws(() => loadResources(f.examination, f.path), /Expected an image/)
    f.examination.resources.figure = { type: 'image', value: 'figure.png' }
    fs.writeFileSync(join(f.directory, 'figure.png'), Buffer.alloc(RESOURCE_LIMITS.fileBytes + 1))
    assert.throws(() => loadResources(f.examination, f.path), /8 MiB/)
    fs.unlinkSync(join(f.directory, 'figure.png'))
    fs.mkdirSync(join(f.directory, 'figure.png'))
    assert.throws(() => loadResources(f.examination, f.path), /regular file/)
})

test('rejects directory junction or symlink escapes before reading their contents', (t) => {
    const f = fixture(t)
    const outside = fixture(t)
    fs.symlinkSync(
        outside.directory,
        join(f.directory, 'linked'),
        process.platform === 'win32' ? 'junction' : 'dir'
    )
    f.examination.resources.figure.value = 'linked/figure.png'
    assert.throws(() => loadResources(f.examination, f.path), /Symbolic links/)
})

test('rejects files replaced while opening or reading and resolves containment defensively', (t) => {
    const f = fixture(t)
    const originalFstat = fs.fstatSync
    t.mock.method(fs, 'fstatSync', (fd) => ({ ...originalFstat(fd), ino: -1 }))
    syncBuiltinESMExports()
    assert.throws(() => loadResources(f.examination, f.path), /changed while opening/)
    t.mock.restoreAll()
    syncBuiltinESMExports()
    const originalLstat = fs.lstatSync
    let calls = 0
    t.mock.method(fs, 'lstatSync', (path) => {
        const result = originalLstat(path)
        calls += 1
        if (calls === 4) result.size += 1
        return result
    })
    syncBuiltinESMExports()
    assert.throws(() => loadResources(f.examination, f.path), /changed while reading/)
    t.mock.restoreAll()
    syncBuiltinESMExports()
    const originalRealpath = fs.realpathSync
    t.mock.method(fs, 'realpathSync', (path) =>
        path.endsWith('figure.png')
            ? join(f.directory, '..', 'outside.png')
            : originalRealpath(path)
    )
    syncBuiltinESMExports()
    assert.throws(() => loadResources(f.examination, f.path), /escapes/)
    t.after(() => {
        t.mock.restoreAll()
        syncBuiltinESMExports()
    })
})

test('text fingerprints are byte-for-byte compatible across every bundled text examination', () => {
    for (const name of ['smoke', 'eka-m', 'eka-r', 'eka-s', 'gata']) {
        const text = fs.readFileSync(new URL(`../tests/${name}.json`, import.meta.url), 'utf8')
        assert.deepEqual(prepareExamination(text).snapshot.fingerprint, {
            algorithm: 'sha256',
            encoding: 'utf8',
            value: createHash('sha256').update(text, 'utf8').digest('hex')
        })
    }
})

test('modalities filter questions without removing resources and retain full/subset semantics', () => {
    assert.deepEqual(questionModalities({}, {}), ['text'])
    assert.deepEqual(eligibleQuestionIds(definition, ['text']), ['plain', 'passage'])
    const future = {
        resources: { i: { type: 'image' }, a: { type: 'audio' } },
        questions: { q: { resources: ['i', 'a'] } }
    }
    assert.deepEqual(eligibleQuestionIds(future, ['image']), [])
    assert.deepEqual(eligibleQuestionIds(future, ['image', 'audio']), ['q'])
    const context = { examinationPath: smokePath }
    const all = prepareExamination(source, {}, context)
    assert.equal(all.plan.scope, 'full')
    const text = prepareExamination(source, { modalities: ['text'] }, context)
    assert.deepEqual(text.plan.questionSequence, ['plain', 'passage'])
    assert.equal(text.plan.scope, 'subset')
    assert.deepEqual(text.snapshot.fingerprint, all.snapshot.fingerprint)
    const images = prepareExamination(
        source,
        { modalities: ['image'], choiceOrder: 'shuffled' },
        context
    )
    assert.equal(images.plan.questions.length, 5)
    assert.equal(
        images.prompts.questions.every((question) => Array.isArray(question.content)),
        true
    )
    assert.equal(
        prepareExamination(
            source,
            { modalities: ['image'], selection: { mode: 'sample', sampleSize: 2 } },
            context
        ).plan.questions.length,
        2
    )
    assert.deepEqual(
        prepareExamination(
            source,
            { modalities: ['image'], selection: { mode: 'ids', requestedIds: ['plain', 'count'] } },
            context
        ).plan.questionSequence,
        ['count']
    )
    for (const modalities of [[], null, ['audio'], ['image', 'image'], 'image', [null]])
        assert.throws(() => prepareExamination(source, { modalities }, context))
    assert.throws(
        () =>
            prepareExamination(
                source,
                { modalities: ['image'], selection: { mode: 'ids', requestedIds: ['plain'] } },
                context
            ),
        /no questions/
    )
    assert.throws(() =>
        prepareExamination(
            source,
            { modalities: ['text'], selection: { mode: 'sample', sampleSize: 3 } },
            context
        )
    )
    assert.throws(() => prepareExamination(source), /location/)
    assert.deepEqual(
        prepareExamination(source, {}, { resources: all.snapshot.resources }).snapshot.fingerprint,
        all.snapshot.fingerprint
    )
})

test('historical resource evidence detects tampering, missing blobs and unexpected fields', () => {
    const resources = loadResources(definition, smokePath)
    const hash = resources.manifest.blue.sha256
    for (const value of [null, [], {}, { manifest: {}, blobs: null }, { manifest: [], blobs: {} }])
        assert.throws(() => validateResourceSnapshot(definition, value))
    const mutations = [
        (r) => {
            delete r.manifest.blue
        },
        (r) => {
            r.manifest.blue = null
        },
        (r) => {
            r.manifest.blue.extra = true
        },
        (r) => {
            r.manifest.blue.sha256 = 'bad'
        },
        (r) => {
            r.manifest.blue.mediaType = 'image/gif'
        },
        (r) => {
            delete r.blobs[hash]
        },
        (r) => {
            r.blobs[hash].extra = true
        },
        (r) => {
            r.blobs[hash].mediaType = 'image/jpeg'
        },
        (r) => {
            r.blobs[hash].byteLength += 1
        },
        (r) => {
            r.blobs[hash].base64 = null
        },
        (r) => {
            r.blobs[hash].base64 = 'a'.repeat(Math.ceil(RESOURCE_LIMITS.fileBytes / 3) * 4 + 1)
        },
        (r) => {
            r.blobs[hash].base64 += '\n'
        },
        (r) => {
            r.blobs[hash].base64 = 'AAAA'
        },
        (r) => {
            r.blobs[hash].base64 = Buffer.alloc(r.blobs[hash].byteLength).toString('base64')
        },
        (r) => {
            r.blobs.unused = {}
        }
    ]
    for (const mutate of mutations) {
        const copy = structuredClone(resources)
        mutate(copy)
        assert.throws(() => validateResourceSnapshot(definition, copy))
    }
    assert.deepEqual(validateResourceSnapshot({}, { manifest: {}, blobs: {} }), {
        manifest: {},
        blobs: {}
    })
})
