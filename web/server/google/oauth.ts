import type { Env } from '../env.ts'
import { GoogleError } from '../errors.ts'

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/userinfo'
const REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke'

/** gmail.modify covers reading and relabelling; it cannot send or permanently delete. */
const SCOPES = ['https://www.googleapis.com/auth/gmail.modify', 'openid', 'email', 'profile']

export interface TokenResponse {
  access_token: string
  expires_in: number
  refresh_token?: string
  scope?: string
}

export interface GoogleProfile {
  sub: string
  email: string
  name?: string
  picture?: string
}

export const redirectUri = (env: Env) => `${env.authBaseUrl}/api/auth/callback`

export function buildAuthUrl(env: Env, state: string): string {
  const params = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: redirectUri(env),
    response_type: 'code',
    // offline + consent makes Google return a refresh token every time, which the
    // cookie-only session depends on.
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    scope: SCOPES.join(' '),
    state,
  })
  return `${AUTH_ENDPOINT}?${params}`
}

async function postForm(fetchImpl: typeof fetch, url: string, form: Record<string, string>): Promise<Response> {
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  })
  if (!response.ok) throw new GoogleError(response.status, await response.text())
  return response
}

export async function exchangeCode(env: Env, fetchImpl: typeof fetch, code: string): Promise<TokenResponse> {
  const response = await postForm(fetchImpl, TOKEN_ENDPOINT, {
    code,
    client_id: env.googleClientId,
    client_secret: env.googleClientSecret,
    redirect_uri: redirectUri(env),
    grant_type: 'authorization_code',
  })
  return (await response.json()) as TokenResponse
}

export async function refreshAccessToken(
  env: Env,
  fetchImpl: typeof fetch,
  refreshToken: string,
): Promise<TokenResponse> {
  const response = await postForm(fetchImpl, TOKEN_ENDPOINT, {
    refresh_token: refreshToken,
    client_id: env.googleClientId,
    client_secret: env.googleClientSecret,
    grant_type: 'refresh_token',
  })
  return (await response.json()) as TokenResponse
}

export async function fetchProfile(fetchImpl: typeof fetch, accessToken: string): Promise<GoogleProfile> {
  const response = await fetchImpl(USERINFO_ENDPOINT, {
    headers: { authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) throw new GoogleError(response.status, await response.text())
  return (await response.json()) as GoogleProfile
}

/** Best effort: signing out should work even if Google is unreachable. */
export async function revokeToken(fetchImpl: typeof fetch, token: string): Promise<void> {
  try {
    await postForm(fetchImpl, REVOKE_ENDPOINT, { token })
  } catch (error) {
    console.warn('Could not revoke Google token', error instanceof Error ? error.message : error)
  }
}
