import { useCallback, useEffect, useState } from 'react'
import { api, isSignedOut } from '../lib/api'
import type { User } from '../lib/types'

export type Auth =
  | { status: 'loading' }
  | { status: 'signed-out'; message: string | null; apiDown: boolean }
  | { status: 'signed-in'; user: User }
  | { status: 'demo' }

const AUTH_ERRORS: Record<string, string> = {
  denied: 'Google sign-in was cancelled.',
  state_mismatch: 'That sign-in attempt expired. Try again.',
  missing_code: 'Google did not finish the sign-in. Try again.',
  no_refresh_token:
    'Google did not grant ongoing access. Remove SwipeMail from your Google account’s connected apps, then sign in again.',
  callback_failed: 'Google sign-in is not working right now. Try again in a moment.',
}

/** Reads ?authError= left by the OAuth callback, then removes it from the address bar. */
function takeAuthError(): string | null {
  const url = new URL(window.location.href)
  const reason = url.searchParams.get('authError')
  if (!reason) return null
  url.searchParams.delete('authError')
  window.history.replaceState({}, '', url)
  return AUTH_ERRORS[reason] ?? AUTH_ERRORS.callback_failed
}

export function useSession() {
  const [auth, setAuth] = useState<Auth>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    const authError = takeAuthError()
    api.session().then(
      ({ user }) => {
        if (!cancelled) setAuth({ status: 'signed-in', user })
      },
      (error: unknown) => {
        if (cancelled) return
        setAuth({ status: 'signed-out', message: authError, apiDown: !isSignedOut(error) })
      },
    )
    return () => {
      cancelled = true
    }
  }, [])

  const startDemo = useCallback(() => setAuth({ status: 'demo' }), [])

  const expire = useCallback(
    () => setAuth({ status: 'signed-out', message: 'Your Google session expired. Sign in again.', apiDown: false }),
    [],
  )

  const signOut = useCallback(() => {
    setAuth((current) => {
      if (current.status === 'signed-in') void api.logout().catch(() => undefined)
      return { status: 'signed-out', message: null, apiDown: false }
    })
  }, [])

  return { auth, startDemo, expire, signOut }
}
