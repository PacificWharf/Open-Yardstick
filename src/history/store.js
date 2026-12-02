import * as fs from 'node:fs/promises'
import { constants } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:net'
import { isRunId, validateRecord } from './record.js'

export const historyDirectory = (
    env = process.env,
    platform = process.platform,
    home = homedir()
) => {
    let directory = env.YARDSTICK_RUNS_DIR
    if (directory === undefined) {
        if (platform === 'win32') {
            if (!env.LOCALAPPDATA) throw new Error('LOCALAPPDATA is required for run history.')
            directory = join(env.LOCALAPPDATA, 'Open Yardstick', 'runs')
        } else if (platform === 'darwin')
            directory = join(home, 'Library', 'Application Support', 'Open Yardstick', 'runs')
        else
            directory = join(
                env.XDG_DATA_HOME ?? join(home, '.local', 'share'),
                'open-yardstick',
                'runs'
            )
    }
    if (!isAbsolute(directory)) throw new Error('Run history requires an absolute directory path.')
    return directory
}

// An OS-owned loopback listener releases ownership even after a crash. It receives no data.
// A hash collision fails closed. History directories must be local to this machine.
const acquireOwnership = async (directory) => {
    const canonical = directory.toLowerCase()
    const port = 20000 + (createHash('sha256').update(canonical).digest().readUInt32BE(0) % 40000)
    const server = createServer((socket) => socket.destroy())
    await new Promise((resolve, reject) => {
        server.once('error', () =>
            reject(
                new Error(
                    'Run history is already owned by another process, or its ownership port is unavailable.'
                )
            )
        )
        server.listen({ host: '127.0.0.1', port, exclusive: true }, resolve)
    })
    server.unref()
    return () => new Promise((resolve) => server.close(resolve))
}

// Dependency injection is for controlled filesystem failure tests, never client input.
export const openHistoryStore = async (
    directory,
    { io = fs, ownership = acquireOwnership } = {}
) => {
    if (!isAbsolute(directory)) throw new Error('Run history requires an absolute directory path.')
    await io.mkdir(directory, { recursive: true })
    const resolved = await io.realpath(directory)
    const release = await ownership(resolved)
    const pathFor = (runId) => {
        if (!isRunId(runId)) throw new TypeError('Invalid run identifier.')
        return join(resolved, `${runId}.json`)
    }
    const preflight = async () => {
        const stat = await io.stat(resolved)
        if (!stat.isDirectory()) throw new Error('Run history is not a directory.')
        await io.access(resolved, constants.R_OK + constants.W_OK)
    }
    let queue = Promise.resolve()
    const serialized = (operation) => {
        const result = queue.then(operation)
        queue = result.catch(() => {})
        return result
    }
    const save = (record) =>
        serialized(async () => {
            validateRecord(record)
            const destination = pathFor(record.runId)
            const temporary = join(resolved, `.${record.runId}.${randomUUID()}.tmp`)
            let file
            try {
                file = await io.open(temporary, 'wx', 0o600)
                await file.writeFile(`${JSON.stringify(record)}\n`, 'utf8')
                await file.sync()
                await file.close()
                file = null
                await io.rename(temporary, destination)
            } finally {
                if (file) await file.close().catch(() => {})
                await io.rm(temporary, { force: true }).catch(() => {})
            }
        })
    const load = async () => {
        const records = []
        const unreadable = []
        const entries = await io.readdir(resolved, { withFileTypes: true })
        for (const entry of entries) {
            if (entry.name.endsWith('.json')) {
                const runId = entry.name.slice(0, -5)
                try {
                    if (!entry.isFile()) throw new Error('Not a regular file.')
                    const record = validateRecord(
                        JSON.parse(await io.readFile(pathFor(runId), 'utf8'))
                    )
                    if (record.runId !== runId) throw new Error('Run identifier mismatch.')
                    records.push(record)
                } catch {
                    unreadable.push({
                        filename: entry.name,
                        error: 'Unreadable or unsupported run record; file left unchanged.'
                    })
                }
            }
        }
        return { records, unreadable }
    }
    const remove = (runId) => serialized(() => io.rm(pathFor(runId), { force: true }))
    const close = async () => {
        await queue
        await release()
    }
    try {
        await preflight()
    } catch (error) {
        await close()
        throw error
    }
    return { directory: resolved, preflight, save, load, remove, close }
}
