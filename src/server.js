import { app } from './app.js'
import { initializeRunHistory } from './run-routes.js'

const host = process.env.HOST ?? '127.0.0.1'
const portText = process.env.PORT ?? '3636'
if (!/^\d+$/.test(portText) || Number(portText) < 1 || Number(portText) > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.')
}
const historyStore = await initializeRunHistory()
const server = app.listen(Number(portText), host, () => {
    process.stdout.write(`Open Yardstick is listening on port ${portText}.\n`)
})
server.on('error', async () => {
    await historyStore.close()
    process.stderr.write(
        'Unable to start Open Yardstick. Check HOST, PORT, and whether the port is already in use.\n'
    )
    process.exitCode = 1
})
