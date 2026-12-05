import { readdir } from 'node:fs/promises'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { join } from 'node:path'

// Load every module in the coverage scope, even if no behavioral test imports it yet.
// Otherwise V8 can omit an untested module entirely rather than report its uncovered functions.
const sourceDirectory = fileURLToPath(new URL('../src/', import.meta.url))
const entries = await readdir(sourceDirectory, { recursive: true, withFileTypes: true })
for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith('.js')) {
        const path = join(entry.parentPath, entry.name)
        const relative = path.slice(sourceDirectory.length).replaceAll('\\', '/')
        if (
            relative === 'examinations.js' ||
            relative === 'preparation.js' ||
            relative === 'resources.js' ||
            relative === 'runner.js' ||
            relative === 'run-summary.js' ||
            relative === 'comparison.js' ||
            relative === 'batches.js' ||
            relative.startsWith('history/') ||
            relative.startsWith('formats/') ||
            relative.startsWith('endpoints/')
        ) {
            await import(pathToFileURL(path).href)
        }
    }
}
