import { randomBytes, timingSafeEqual } from 'node:crypto'
import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { Context } from 'hono'
import type { SessionResponse } from '../../shared/api.ts'
import type { Deps } from '../app.ts'
import { ApiError } from '../errors.ts'
import { buildAuthUrl, exchangeCode, fetchProfile, revokeToken } from '../google/oauth.ts'
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  STATE_COOKIE,
  STATE_MAX_AGE,
  openSession,
  sealSession,
  type Session,
} from '../session.ts'

export function cookieOptions(deps: Deps, maxAge: number) {
  return {
    httpOnly: true,
    secure: deps.env.isProduction,
    sameSite: 'Lax',
    path: '/',
    maxAge,
  } as const
}

export function writeSession(c: Context, deps: Deps, session: Session): void {
  setCookie(c, SESSION_COOKIE, sealSession(session, deps.env.sessionSecret), cookieOptions(deps, SESSION_MAX_AGE))
}

export function clearSession(c: Context): void {
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
}

function sameState(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false
  return timingSafeEqual(Buffer.from(a), Buffer.from(b))
}

export function authRoutes(deps: Deps) {
  const { env } = deps
  const app = new Hono()

  const backToApp = (c: Context, authError?: string) => {
    deleteCookie(c, STATE_COOKIE, { path: '/' })
    const url = new URL(env.appBaseUrl)
    if (authError) url.searchParams.set('authError', authError)
    return c.redirect(url.toString(), 302)
  }

  app.get('/session', (c) => {
    const session = openSession(getCookie(c, SESSION_COOKIE), env.sessionSecret)
    if (!session) throw new ApiError(401, 'unauthenticated', 'Not signed in.')
    return c.json<SessionResponse>({ user: session.user })
  })

  app.get('/auth/login', (c) => {
    const state = randomBytes(24).toString('base64url')
    setCookie(c, STATE_COOKIE, state, cookieOptions(deps, STATE_MAX_AGE))
    return c.redirect(buildAuthUrl(env, state), 302)
  })

  app.get('/auth/callback', async (c) => {
    if (c.req.query('error')) return backToApp(c, 'denied')
    const code = c.req.query('code')
    if (!code) return backToApp(c, 'missing_code')
    if (!sameState(c.req.query('state'), getCookie(c, STATE_COOKIE))) return backToApp(c, 'state_mismatch')

    try {
      const tokens = await exchangeCode(env, deps.fetch, code)
      if (!tokens.refresh_token) return backToApp(c, 'no_refresh_token')
      const profile = await fetchProfile(deps.fetch, tokens.access_token)
      writeSession(c, deps, {
        v: 2,
        user: {
          email: profile.email,
          name: profile.name?.trim() || profile.email,
          picture: profile.picture ?? null,
        },
        refreshToken: tokens.refresh_token,
        accessToken: tokens.access_token,
        accessTokenExpiresAt: deps.now() + (Number(tokens.expires_in) || 3600) * 1000,
      })
      return backToApp(c)
    } catch (error) {
      console.error('OAuth callback failed:', error instanceof Error ? error.message : error)
      return backToApp(c, 'callback_failed')
    }
  })

  app.post('/auth/logout', async (c) => {
    const session = openSession(getCookie(c, SESSION_COOKIE), env.sessionSecret)
    clearSession(c)
    if (session) await revokeToken(deps.fetch, session.refreshToken)
    return c.body(null, 204)
  })

  return app
}
