import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, lstat, writeFile, link, unlink } from 'node:fs/promises'
import { isAbsolute, join, dirname } from 'node:path'
import { historyDirectory } from './history/store.js'
import { inspectExamination } from './examinations.js'
import { loadResources } from './resources.js'

export const customExaminationDirectory = () => {
    const directory =
        process.env.YARDSTICK_EXAMS_DIR ?? join(dirname(historyDirectory()), 'examinations')
    if (!isAbsolute(directory))
        throw new Error('Custom examinations require an absolute directory path.')
    return directory
}
const validKey = (key) => typeof key === 'string' && /^[a-f0-9]{64}$/.test(key)
export const deleteCustomExamination = async (key, directory = customExaminationDirectory()) => {
    if (!validKey(key)) return false
    const path = join(directory, `${key}.json`)
    try {
        if (!(await lstat(path)).isFile()) return false
        await unlink(path)
        return true
    } catch (error) {
        if (error.code === 'ENOENT') return false
        throw error
    }
}
export const loadCustomExamination = async (key, directory = customExaminationDirectory()) => {
    if (!validKey(key)) return null
    const path = join(directory, `${key}.json`)
    try {
        if (!(await lstat(path)).isFile()) return null
        const bytes = await readFile(path)
        let sourceText
        try {
            sourceText = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
        } catch {
            return {
                valid: false,
                errors: [{ path: '/', message: 'File must contain valid UTF-8 text.' }]
            }
        }
        const result = inspectExamination(sourceText)
        if (result.valid) {
            try {
                const resources = loadResources(result.examination, path)
                if (resources) result.resourceSnapshot = resources
            } catch (error) {
                return {
                    valid: false,
                    errors: [{ path: '/resources', message: error.message }],
                    sourceText
                }
            }
        }
        return { ...result, sourceText }
    } catch (error) {
        if (error.code === 'ENOENT') return null
        throw error
    }
}
export const listCustomExaminations = async (directory = customExaminationDirectory()) => {
    let files
    try {
        files = await readdir(directory, { withFileTypes: true })
    } catch (error) {
        if (error.code === 'ENOENT') return []
        throw error
    }
    const entries = []
    for (const file of files.filter(
        (entry) => entry.isFile() && /^[a-f0-9]{64}\.json$/.test(entry.name)
    )) {
        const key = file.name.slice(0, -5)
        try {
            const result = await loadCustomExamination(key, directory)
            if (result)
                entries.push({
                    key,
                    title: result.valid ? result.examination.metadata.title : 'Invalid custom exam',
                    description: result.valid
                        ? result.examination.metadata.description
                        : 'Open this exam to inspect its validation errors.',
                    level: result.valid ? result.examination.metadata.level : null,
                    questionCount: result.valid ? result.summary.questionCount : null,
                    addedAt: (await lstat(join(directory, file.name))).mtimeMs
                })
        } catch {
            entries.push({
                key,
                title: 'Unreadable custom exam',
                description: 'This saved examination could not be read.',
                level: null,
                questionCount: null,
                addedAt: 0
            })
        }
    }
    return entries.sort((a, b) => b.addedAt - a.addedAt || a.key.localeCompare(b.key))
}
export const saveCustomExamination = async (
    sourceText,
    directory = customExaminationDirectory()
) => {
    const result = inspectExamination(sourceText)
    if (!result.valid) return result
    const key = createHash('sha256').update(sourceText).digest('hex')
    await mkdir(directory, { recursive: true })
    try {
        loadResources(result.examination, join(directory, `${key}.json`))
    } catch (error) {
        return { valid: false, errors: [{ path: '/resources', message: error.message }] }
    }
    const temporary = join(directory, `.${randomUUID()}.tmp`)
    let added = true
    try {
        await writeFile(temporary, sourceText, { encoding: 'utf8', flag: 'wx' })
        try {
            // Publish only a complete file; existing entries are never overwritten.
            await link(temporary, join(directory, `${key}.json`))
        } catch (error) {
            if (error.code !== 'EEXIST') throw error
            added = false
        }
    } finally {
        await unlink(temporary).catch((error) => {
            if (error.code !== 'ENOENT') throw error
        })
    }
    return { ...result, key, added }
}
