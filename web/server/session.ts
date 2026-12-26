import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import type { User } from '../shared/api.ts'

/**
 * Everything the server knows about a signed-in user lives in one encrypted,
 * HTTP-only cookie. There is no database: losing the cookie means signing in again.
 */
export interface Session {
  v: 2
  user: User
  refreshToken: string
  accessToken: string
  accessTokenExpiresAt: number
}

export const SESSION_COOKIE = 'swipemail_session_v2'
export const STATE_COOKIE = 'swipemail_oauth_state'
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30
export const STATE_MAX_AGE = 60 * 10

const IV_BYTES = 12
const TAG_BYTES = 16

function keyFrom(secret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, 'swipemail', 'session-cookie-v2', 32))
}

export function sealSession(session: Session, secret: string): string {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', keyFrom(secret), iv)
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(session), 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url')
}

/** Returns null for anything that is missing, tampered with, or from another version. */
export function openSession(token: string | undefined, secret: string): Session | null {
  if (!token) return null
  try {
    const raw = Buffer.from(token, 'base64url')
    if (raw.length <= IV_BYTES + TAG_BYTES) return null
    const decipher = createDecipheriv('aes-256-gcm', keyFrom(secret), raw.subarray(0, IV_BYTES))
    decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES))
    const json = Buffer.concat([
      decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)),
      decipher.final(),
    ]).toString('utf8')
    const session = JSON.parse(json) as Partial<Session>
    if (session.v !== 2 || !session.refreshToken || !session.user?.email) return null
    return session as Session
  } catch {
    return null
  }
}
