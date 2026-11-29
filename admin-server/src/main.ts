import 'dotenv/config'
import { createServer } from 'node:http'
import { handleRequest } from './router.ts'

const host = process.env.ADMIN_ENGINE_HOST || '127.0.0.1'
const port = Number(process.env.ADMIN_ENGINE_PORT || 8787)

const server = createServer((request, response) => {
  void handleRequest(request, response)
})

server.listen(port, host, () => {
  console.log(`RestNest admin content engine listening on http://${host}:${port}`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
  })
}
