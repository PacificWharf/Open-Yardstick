export const validateRunCount = (count = 1) => {
    if (!Number.isInteger(count) || count < 1 || count > 20)
        throw new TypeError('Number of runs must be an integer from 1 to 20.')
    return count
}

// Batches are transient coordinators; all evidence and saving remain owned by history.
export const createRunBatches = (history) => {
    const entries = new Map()
    const members = new Map()
    const get = (id) => {
        const entry = entries.get(id)
        return entry ? structuredClone(entry.state) : null
    }
    const forRun = (id) => get(members.get(id))
    const requireEntry = (id) => {
        const entry = entries.get(id)
        if (!entry) throw new TypeError('Batch not found. Batches do not survive server restarts.')
        return entry
    }
    const create = async (options, policy, count) => {
        const requestedRuns = validateRunCount(count)
        const { prepared, ...connection } = options
        const retained = { prepared, ...structuredClone(connection) }
        const retainedPolicy = structuredClone(policy)
        const firstRunId = await history.create(retained, retainedPolicy)
        const state = {
            batchId: firstRunId,
            requestedRuns,
            questionsPerRun: prepared.plan.questions.length,
            totalRequests: requestedRuns * prepared.plan.questions.length,
            runIds: [firstRunId],
            currentRunId: firstRunId,
            completedRuns: 0,
            status: 'pending',
            stopping: false,
            error: null
        }
        entries.set(firstRunId, {
            state,
            options: retained,
            policy: retainedPolicy,
            completion: null
        })
        members.set(firstRunId, firstRunId)
        return firstRunId
    }
    const execute = async (entry) => {
        const { state } = entry
        try {
            for (let index = 0; index < state.requestedRuns; index += 1) {
                if (index > 0) {
                    state.currentRunId = await history.create(entry.options, entry.policy)
                    state.runIds.push(state.currentRunId)
                    members.set(state.currentRunId, state.batchId)
                }
                if (state.stopping) history.cancel(state.currentRunId)
                const { completion } = await history.start(state.currentRunId)
                await completion
                const result = history.get(state.currentRunId)
                if (result.history.error || !result.history.fullySaved) {
                    state.status = 'failed'
                    state.error =
                        'Batch stopped because a run could not be saved. Download its available evidence.'
                    return
                }
                if (result.run.status === 'completed') state.completedRuns += 1
                if (state.stopping || result.run.status === 'cancelled') {
                    state.status = 'cancelled'
                    return
                }
                if (result.run.status !== 'completed') {
                    state.status = 'failed'
                    state.error =
                        'Batch stopped because a run failed. Inspect that run for details.'
                    return
                }
            }
            state.status = 'completed'
        } catch {
            // Release any pending runner's credential without sending a model request.
            history.cancel(state.currentRunId)
            state.status = 'failed'
            state.error =
                'The batch could not create or start its next run. Inspect the latest run and local storage.'
        } finally {
            entry.options = null
            entry.policy = null
            state.stopping = false
        }
    }
    const start = (id) => {
        const entry = requireEntry(id)
        if (entry.completion === null) {
            entry.state.status = 'running'
            entry.completion = execute(entry)
        }
        return { completion: entry.completion }
    }
    const cancel = (id) => {
        const entry = requireEntry(id)
        if (!['pending', 'running'].includes(entry.state.status) || entry.state.stopping)
            return false
        entry.state.stopping = true
        history.cancel(entry.state.currentRunId)
        start(id)
        return true
    }
    return { create, get, forRun, start, cancel }
}
