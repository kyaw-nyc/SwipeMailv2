import { Hono } from 'hono'
import { csrf } from 'hono/csrf'
import { HTTPException } from 'hono/http-exception'
import type { ApiErrorBody } from '../shared/api.ts'
import type { Env } from './env.ts'
import { ApiError, GoogleError, toApiError } from './errors.ts'
import { authRoutes, clearSession } from './routes/auth.ts'
import { mailRoutes } from './routes/mail.ts'

export interface Deps {
  env: Env
  /** Injected so tests can stand in for Google. */
  fetch: typeof fetch
  now: () => number
}

export function createApp(overrides: Pick<Deps, 'env'> & Partial<Deps>) {
  const deps: Deps = { fetch: globalThis.fetch, now: Date.now, ...overrides }
  const app = new Hono().basePath('/api')

  // The session cookie is SameSite=Lax; this also rejects cross-site form posts outright.
  app.use(csrf({ origin: deps.env.appBaseUrl }))

  app.route('/', authRoutes(deps))
  app.route('/', mailRoutes(deps))

  app.notFound((c) => c.json<ApiErrorBody>({ error: 'No such endpoint.', code: 'not_found' }, 404))

  app.onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse()
    if (error instanceof GoogleError) {
      console.warn(`Gmail ${c.req.method} ${c.req.path} failed: ${error.status} ${error.body.slice(0, 300)}`)
    } else if (!(error instanceof ApiError)) {
      console.error(`${c.req.method} ${c.req.path} crashed:`, error)
    }
    const apiError = toApiError(error)
    if (apiError.status === 401) clearSession(c)
    return c.json<ApiErrorBody>({ error: apiError.message, code: apiError.code }, apiError.status)
  })

  return app
}
