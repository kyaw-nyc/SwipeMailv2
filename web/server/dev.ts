import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { readEnv } from './env.ts'

const env = readEnv()
const app = createApp({ env })

serve({ fetch: app.fetch, port: env.port }, ({ port }) => {
  console.log(`SwipeMail API listening on http://localhost:${port}`)
  console.log(`Google sends sign-ins back to ${env.authBaseUrl}/api/auth/callback`)
})
