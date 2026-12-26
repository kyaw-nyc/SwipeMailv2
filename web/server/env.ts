export interface Env {
  googleClientId: string
  googleClientSecret: string
  sessionSecret: string
  /** Where the browser lives, e.g. http://localhost:5173. */
  appBaseUrl: string
  /** Where Google sends the user back to. Differs from appBaseUrl only in local dev. */
  authBaseUrl: string
  port: number
  isProduction: boolean
}

const stripSlash = (value: string) => value.replace(/\/+$/, '')

export function readEnv(source: Record<string, string | undefined> = process.env): Env {
  const required = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'SESSION_SECRET', 'APP_BASE_URL'] as const
  const missing = required.filter((name) => !source[name]?.trim())
  if (missing.length > 0) {
    throw new Error(`Missing environment variables: ${missing.join(', ')}. See the README for the list.`)
  }

  const sessionSecret = source.SESSION_SECRET!.trim()
  if (sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET must be at least 32 characters.')
  }

  const appBaseUrl = stripSlash(source.APP_BASE_URL!.trim())
  return {
    googleClientId: source.GOOGLE_CLIENT_ID!.trim(),
    googleClientSecret: source.GOOGLE_CLIENT_SECRET!.trim(),
    sessionSecret,
    appBaseUrl,
    authBaseUrl: stripSlash(source.AUTH_BASE_URL?.trim() || appBaseUrl),
    port: Number(source.API_PORT) || 8787,
    // Cookies are marked Secure whenever the app itself is served over HTTPS.
    isProduction: source.NODE_ENV === 'production' || appBaseUrl.startsWith('https://'),
  }
}
