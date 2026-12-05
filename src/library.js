import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspectExamination } from './examinations.js'
import { loadResources } from './resources.js'

const directory = fileURLToPath(new URL('../tests/', import.meta.url))

// File names identify library entries, independently of authored examination IDs and versions.
const listFilenames = async () => {
    const entries = await readdir(directory, { withFileTypes: true })
    return entries
        .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.json'))
        .map((entry) => entry.name)
        .sort()
}

export const loadExamination = async (filename) => {
    // Resolve only exact names discovered in the directory, never client-supplied paths.
    if (!(await listFilenames()).includes(filename)) return null
    try {
        const bytes = await readFile(join(directory, filename))
        let source
        try {
            source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
        } catch {
            return {
                valid: false,
                errors: [{ path: '/', message: 'File must contain valid UTF-8 text.' }]
            }
        }
        const result = inspectExamination(source)
        if (result.valid) {
            try {
                const resources = loadResources(result.examination, join(directory, filename))
                if (resources) result.resourceSnapshot = resources
            } catch (error) {
                return {
                    valid: false,
                    errors: [{ path: '/resources', message: error.message }],
                    sourceText: source
                }
            }
        }
        return { ...result, sourceText: source }
    } catch (error) {
        if (error.code === 'ENOENT') return null
        throw error
    }
}

export const listExaminations = async () => {
    const entries = []
    for (const filename of await listFilenames()) {
        try {
            const result = await loadExamination(filename)
            if (result !== null)
                entries.push({
                    filename,
                    title: result.valid
                        ? result.examination.metadata.title
                        : `${filename} (invalid examination)`,
                    description: result.valid
                        ? result.examination.metadata.description
                        : 'Load this file to inspect its validation errors.',
                    level: result.valid ? result.examination.metadata.level : null,
                    questionCount: result.valid ? result.summary.questionCount : null
                })
        } catch {
            entries.push({
                filename,
                title: `${filename} (unreadable)`,
                description: 'This examination file could not be read.',
                level: null,
                questionCount: null
            })
        }
    }
    return entries
}
