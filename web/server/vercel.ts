/**
 * Production entry. Vercel runs the whole API as one function: `npm run build`
 * bundles this file to server-dist/vercel.js, api/index.js re-exports it, and
 * vercel.json sends every /api/* request there. Local development uses dev.ts.
 */
import { createApp } from './app.ts'
import { readEnv } from './env.ts'

const app = createApp({ env: readEnv() })

export default {
  fetch: (request: Request) => app.fetch(request),
}
