import { createExaminationRun } from '../runner.js'
import { createRecord, validateSavePolicy } from './record.js'

export const createRunHistory = async (store, application, dependencies = {}) => {
    const entries = new Map()
    const { records, unreadable } = await store.load()
    for (const saved of records) {
        const record = structuredClone(saved)
        let error = null
        if (record.evidence.run.status === 'running' && record.recovery === null) {
            record.recovery = {
                kind: 'interrupted',
                detectedAt: new Date().toISOString(),
                checkpointSequence: record.checkpointSequence
            }
            record.checkpointSequence += 1
            record.recordedAt = record.recovery.detectedAt
            try {
                await store.save(record)
            } catch {
                error = 'The interruption label has not been saved.'
            }
        }
        entries.set(record.runId, {
            record,
            handle: null,
            error,
            saving: false,
            settling: false,
            saved: saved.recordedAt,
            savedQuestions:
                saved.evidence.run.summary.counts.planned -
                saved.evidence.run.summary.counts.unanswered
        })
    }
    const get = (id) => {
        const entry = entries.get(id)
        if (!entry) return null
        const evidence =
            entry.handle === null
                ? structuredClone(entry.record.evidence)
                : entry.handle.getSnapshot()
        const terminal = !['pending', 'running'].includes(evidence.run.status)
        return {
            ...evidence,
            history: {
                readOnly: entry.handle === null,
                status: entry.record?.recovery ? 'interrupted' : evidence.run.status,
                recovery: entry.record?.recovery ?? null,
                savePolicy: entry.policy ?? entry.record.savePolicy,
                savedAt: entry.saved,
                savedQuestions: entry.savedQuestions,
                error: entry.error,
                saving: entry.saving,
                settling: entry.settling,
                fullySaved: entry.saved !== null && terminal && !entry.settling && !entry.error,
                deletable: (entry.handle === null || terminal) && !entry.settling && !entry.saving
            }
        }
    }
    const create = async (options, policy = { checkpointEveryQuestions: null }) => {
        let checkedPolicy
        try {
            checkedPolicy = validateSavePolicy(policy)
        } catch {
            throw new TypeError(
                'Save interval must be a positive safe integer, or null for save at end.'
            )
        }
        await store.preflight()
        const entry = {
            handle: null,
            policy: checkedPolicy,
            sequence: 0,
            saved: null,
            savedQuestions: 0,
            error: null,
            saving: false,
            settling: false,
            completion: null
        }
        const persist = async (evidence) => {
            entry.saving = true
            const record = createRecord(evidence, entry.policy, entry.sequence, application)
            entry.sequence += 1
            try {
                await store.save(record)
                entry.saved = record.recordedAt
                entry.savedQuestions = evidence.run.questions.filter(
                    ({ outcome }) => outcome !== null
                ).length
            } catch {
                entry.error =
                    'Saving failed. Newer evidence is only in memory; download it before closing the server.'
                throw new Error('Run save failed.')
            } finally {
                entry.saving = false
            }
        }
        entry.handle = createExaminationRun(options, {
            ...dependencies,
            checkpoint: async (evidence) => {
                const interval = entry.policy.checkpointEveryQuestions
                if (
                    interval !== null &&
                    evidence.run.questions.filter(({ outcome }) => outcome !== null).length %
                        interval ===
                        0
                )
                    await persist(evidence)
            }
        })
        entry.start = () => {
            if (entry.completion !== null) return entry.completion
            entry.settling = true
            entry.completion = entry.handle
                .start()
                .then(async (evidence) => {
                    // A checkpoint failure already stopped the run. Never retry that failed save.
                    if (!entry.error) await persist(evidence)
                })
                .catch(() => {
                    entry.error =
                        'Run finalization or saving failed. Download available evidence before closing the server.'
                })
                .finally(() => {
                    entry.settling = false
                })
            return entry.completion
        }
        const { runId } = entry.handle.getSnapshot().run
        entries.set(runId, entry)
        return runId
    }
    const start = async (id) => {
        const entry = entries.get(id)
        if (entry.handle === null) throw new TypeError('Historical runs cannot be started.')
        await store.preflight()
        return { completion: entry.start() }
    }
    const cancel = (id) => {
        const entry = entries.get(id)
        if (entry.handle === null) throw new TypeError('Historical runs cannot be cancelled.')
        const changed = entry.handle.cancel()
        void entry.start()
        return changed
    }
    const download = (id) => {
        const entry = entries.get(id)
        if (entry.handle === null) return structuredClone(entry.record)
        const record = createRecord(
            entry.handle.getSnapshot(),
            entry.policy,
            entry.sequence,
            application
        )
        entry.sequence += 1
        return record
    }
    const remove = async (id) => {
        if (!get(id).history.deletable)
            throw new TypeError('Cancel the run and wait for it to finish saving before deletion.')
        await store.remove(id)
        entries.delete(id)
    }
    const list = () => ({
        directory: store.directory,
        unreadable: structuredClone(unreadable),
        runs: [...entries.keys()].map(get).reverse()
    })
    return { create, get, start, cancel, download, remove, list }
}
