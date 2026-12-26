import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ApiErrorBody, QueueResponse, LabelsResponse } from '../shared/api.ts'
import { createApp } from './app.ts'
import type { Env } from './env.ts'
import { readEnv } from './env.ts'
import { SESSION_COOKIE, STATE_COOKIE, openSession, sealSession, type Session } from './session.ts'

const env: Env = {
  googleClientId: 'client-id.apps.googleusercontent.com',
  googleClientSecret: 'test-client-secret',
  sessionSecret: 'test-secret-test-secret-test-secret-0123',
  appBaseUrl: 'http://localhost:5173',
  authBaseUrl: 'http://localhost:8787',
  port: 8787,
  isProduction: false,
}

const NOW = 1_800_000_000_000

const session = (overrides: Partial<Session> = {}): Session => ({
  v: 2,
  user: { email: 'me@example.com', name: 'Me', picture: null },
  refreshToken: 'refresh-token',
  accessToken: 'access-token',
  accessTokenExpiresAt: NOW + 30 * 60_000,
  ...overrides,
})

const cookie = (value: Session = session()) => `${SESSION_COOKIE}=${sealSession(value, env.sessionSecret)}`

interface Call {
  method: string
  url: URL
  body: unknown
  auth: string | null
}

type Reply = { status?: number; json?: unknown; text?: string }

/** A stand-in for Google: records every call and answers from the given handler. */
function fakeGoogle(handler: (call: Call) => Reply | undefined) {
  const calls: Call[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input.toString() : input.url)
    const raw = typeof init?.body === 'string' ? init.body : ''
    const headers = new Headers(init?.headers)
    const isForm = headers.get('content-type')?.includes('form-urlencoded')
    const call: Call = {
      method: init?.method ?? 'GET',
      url,
      body: raw ? (isForm ? Object.fromEntries(new URLSearchParams(raw)) : JSON.parse(raw)) : null,
      auth: headers.get('authorization'),
    }
    calls.push(call)
    const reply = handler(call) ?? { status: 404, text: 'unhandled in test' }
    const status = reply.status ?? 200
    if (status === 204) return new Response(null, { status })
    return reply.json !== undefined
      ? Response.json(reply.json, { status })
      : new Response(reply.text ?? '', { status })
  }) as typeof fetch
  return { calls, fetchImpl }
}

const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64url')

const setCookies = (response: Response) => response.headers.getSetCookie()

test('readEnv reports every missing variable and rejects a short secret', () => {
  assert.throws(() => readEnv({}), /GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SESSION_SECRET, APP_BASE_URL/)
  const base = { GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b', APP_BASE_URL: 'http://localhost:5173/' }
  assert.throws(() => readEnv({ ...base, SESSION_SECRET: 'short' }), /at least 32/)
  const parsed = readEnv({ ...base, SESSION_SECRET: 'x'.repeat(32) })
  assert.equal(parsed.appBaseUrl, 'http://localhost:5173')
  assert.equal(parsed.authBaseUrl, 'http://localhost:5173')
  assert.equal(parsed.port, 8787)
})

test('session cookies round-trip and reject tampering or the wrong secret', () => {
  const sealed = sealSession(session(), env.sessionSecret)
  assert.deepEqual(openSession(sealed, env.sessionSecret), session())
  assert.equal(openSession(sealed, 'another-secret-another-secret-another'), null)
  const flipped = sealed.slice(0, -2) + (sealed.endsWith('A') ? 'B' : 'A') + sealed.slice(-1)
  assert.equal(openSession(flipped, env.sessionSecret), null)
  assert.equal(openSession('garbage', env.sessionSecret), null)
  assert.equal(openSession(undefined, env.sessionSecret), null)
})

test('GET /api/session is 401 without a cookie and returns only the user with one', async () => {
  const app = createApp({ env })
  const anonymous = await app.request('/api/session')
  assert.equal(anonymous.status, 401)
  assert.equal(((await anonymous.json()) as ApiErrorBody).code, 'unauthenticated')

  const signedIn = await app.request('/api/session', { headers: { cookie: cookie() } })
  assert.equal(signedIn.status, 200)
  assert.deepEqual(await signedIn.json(), { user: { email: 'me@example.com', name: 'Me', picture: null } })
})

test('GET /api/auth/login redirects to Google with a state cookie', async () => {
  const app = createApp({ env })
  const response = await app.request('/api/auth/login')
  assert.equal(response.status, 302)
  const target = new URL(response.headers.get('location')!)
  assert.equal(target.origin + target.pathname, 'https://accounts.google.com/o/oauth2/v2/auth')
  assert.equal(target.searchParams.get('client_id'), env.googleClientId)
  assert.equal(target.searchParams.get('redirect_uri'), 'http://localhost:8787/api/auth/callback')
  assert.equal(target.searchParams.get('access_type'), 'offline')
  assert.match(target.searchParams.get('scope')!, /gmail\.modify/)
  assert.doesNotMatch(target.toString(), /test-client-secret/)

  const stateCookie = setCookies(response).find((item) => item.startsWith(`${STATE_COOKIE}=`))
  assert.ok(stateCookie)
  assert.match(stateCookie, /HttpOnly/)
  assert.match(stateCookie, /SameSite=Lax/)
  assert.equal(stateCookie.split(';')[0].split('=')[1], target.searchParams.get('state'))
})

test('callback rejects a missing code, a state mismatch and a denied consent', async () => {
  const { calls, fetchImpl } = fakeGoogle(() => undefined)
  const app = createApp({ env, fetch: fetchImpl })
  const cases: [string, string][] = [
    ['/api/auth/callback?state=abc', 'missing_code'],
    ['/api/auth/callback?code=c&state=abc', 'state_mismatch'],
    ['/api/auth/callback?error=access_denied', 'denied'],
  ]
  for (const [path, reason] of cases) {
    const response = await app.request(path, { headers: { cookie: `${STATE_COOKIE}=different` } })
    assert.equal(response.status, 302)
    assert.equal(response.headers.get('location'), `http://localhost:5173/?authError=${reason}`)
  }
  assert.equal(calls.length, 0, 'Google must not be called for a rejected callback')
})

test('callback exchanges the code and sets an encrypted session', async () => {
  const { calls, fetchImpl } = fakeGoogle((call) => {
    if (call.url.hostname === 'oauth2.googleapis.com') {
      return { json: { access_token: 'new-access', refresh_token: 'new-refresh', expires_in: 3600 } }
    }
    if (call.url.pathname.endsWith('/userinfo')) {
      return { json: { sub: '1', email: 'me@example.com', name: 'Me', picture: 'https://img.example/me.png' } }
    }
  })
  const app = createApp({ env, fetch: fetchImpl, now: () => NOW })
  const response = await app.request('/api/auth/callback?code=the-code&state=s3cret', {
    headers: { cookie: `${STATE_COOKIE}=s3cret` },
  })
  assert.equal(response.status, 302)
  assert.equal(response.headers.get('location'), 'http://localhost:5173/')
  assert.deepEqual(calls[0].body, {
    code: 'the-code',
    client_id: env.googleClientId,
    client_secret: env.googleClientSecret,
    redirect_uri: 'http://localhost:8787/api/auth/callback',
    grant_type: 'authorization_code',
  })

  const sessionCookie = setCookies(response).find((item) => item.startsWith(`${SESSION_COOKIE}=`))
  assert.ok(sessionCookie)
  assert.match(sessionCookie, /HttpOnly/)
  assert.doesNotMatch(sessionCookie, /new-refresh|new-access/, 'tokens must not be readable in the cookie')
  const stored = openSession(sessionCookie.split(';')[0].split('=')[1], env.sessionSecret)
  assert.equal(stored?.refreshToken, 'new-refresh')
  assert.equal(stored?.accessTokenExpiresAt, NOW + 3600_000)
  assert.equal(stored?.user.picture, 'https://img.example/me.png')
})

test('mail routes need a session', async () => {
  const app = createApp({ env })
  for (const path of ['/api/queue', '/api/labels']) {
    assert.equal((await app.request(path)).status, 401)
  }
  const post = await app.request('/api/threads/abc123def/archive', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messageId: 'abc123def', unreadIds: [] }),
  })
  assert.equal(post.status, 401)
})

const gmailThread = (id: string) => ({
  id,
  messages: [
    {
      id: `${id}01`,
      threadId: id,
      labelIds: ['INBOX', 'UNREAD', 'CATEGORY_UPDATES'],
      internalDate: '1700000000000',
      payload: {
        mimeType: 'text/plain',
        headers: [
          { name: 'From', value: 'Stackyard CI <builds@stackyard.example>' },
          { name: 'Subject', value: `Build ${id}` },
        ],
        body: { data: b64('The build failed.') },
      },
    },
  ],
})

test('GET /api/queue lists unread inbox threads and maps them to cards', async () => {
  const { calls, fetchImpl } = fakeGoogle((call) => {
    const path = call.url.pathname
    if (path.endsWith('/threads')) return { json: { threads: [{ id: 'aaa111' }, { id: 'bbb222' }, { id: 'ccc333' }], nextPageToken: 'page2' } }
    if (path.endsWith('/threads/bbb222')) return { status: 404, text: 'gone' }
    if (path.includes('/threads/')) return { json: gmailThread(path.split('/').pop()!) }
    if (path.endsWith('/labels/INBOX')) return { json: { id: 'INBOX', name: 'INBOX', threadsUnread: 42 } }
    if (path.endsWith('/labels')) return { json: { labels: [{ id: 'INBOX', name: 'INBOX', type: 'system' }] } }
  })
  const app = createApp({ env, fetch: fetchImpl, now: () => NOW })
  const response = await app.request('/api/queue', { headers: { cookie: cookie() } })
  assert.equal(response.status, 200)
  const data = (await response.json()) as QueueResponse

  assert.deepEqual(data.emails.map((email) => email.id), ['aaa111', 'ccc333'], 'a vanished thread is skipped')
  assert.equal(data.emails[0].subject, 'Build aaa111')
  assert.equal(data.emails[0].label, 'Updates')
  assert.deepEqual(data.emails[0].unreadIds, ['aaa11101'])
  assert.equal(data.hasMore, true)
  assert.equal(data.total, 42)
  assert.equal(data.totalCapped, false)

  const list = calls.find((call) => call.url.pathname.endsWith('/threads'))!
  assert.deepEqual(list.url.searchParams.getAll('labelIds'), ['INBOX', 'UNREAD'])
  assert.ok(calls.every((call) => call.auth === 'Bearer access-token'))
})

test('GET /api/queue scopes to a label and validates it', async () => {
  const { calls, fetchImpl } = fakeGoogle((call) => {
    const path = call.url.pathname
    if (path.endsWith('/threads')) return { json: {} }
    if (path.endsWith('/labels/Label_7')) return { json: { id: 'Label_7', name: 'Work', threadsUnread: 0 } }
    if (path.endsWith('/labels')) return { json: { labels: [] } }
  })
  const app = createApp({ env, fetch: fetchImpl, now: () => NOW })
  const response = await app.request('/api/queue?label=Label_7', { headers: { cookie: cookie() } })
  assert.deepEqual(await response.json(), { emails: [], hasMore: false, total: 0, totalCapped: false })
  const list = calls.find((call) => call.url.pathname.endsWith('/threads'))!
  assert.deepEqual(list.url.searchParams.getAll('labelIds'), ['UNREAD', 'Label_7'])
  assert.equal(list.url.searchParams.get('pageToken'), null, 'always the top of the unread list')

  const bad = await app.request('/api/queue?label=../../x', { headers: { cookie: cookie() } })
  assert.equal(bad.status, 400)
})

test('GET /api/labels returns the inbox first and hides labels with nothing unread', async () => {
  const { calls, fetchImpl } = fakeGoogle((call) => {
    const path = call.url.pathname
    if (path.endsWith('/labels')) {
      return {
        json: {
          labels: [
            { id: 'INBOX', name: 'INBOX', type: 'system' },
            { id: 'CATEGORY_UPDATES', name: 'CATEGORY_UPDATES', type: 'system' },
            { id: 'Label_2', name: 'Work', type: 'user' },
            { id: 'Label_3', name: 'Empty', type: 'user' },
            { id: 'Label_4', name: 'Hidden', type: 'user', labelListVisibility: 'labelHide' },
          ],
        },
      }
    }
    // Gmail's own count for a category includes archived mail; the listing is what counts.
    if (path.endsWith('/threads')) return { json: { threads: Array.from({ length: 5 }, (_, i) => ({ id: `aaa11${i}` })) } }
    const unread: Record<string, number> = { INBOX: 12, CATEGORY_UPDATES: 900, Label_2: 3, Label_3: 0 }
    const id = path.split('/').pop()!
    if (id in unread) return { json: { id, name: id, threadsUnread: unread[id] } }
  })
  const app = createApp({ env, fetch: fetchImpl, now: () => NOW })
  const response = await app.request('/api/labels', { headers: { cookie: cookie() } })
  assert.deepEqual(((await response.json()) as LabelsResponse).labels, [
    { id: null, name: 'All unread', unread: 12, capped: false },
    { id: 'CATEGORY_UPDATES', name: 'Updates', unread: 5, capped: false },
    { id: 'Label_2', name: 'Work', unread: 3, capped: false },
  ])
  const list = calls.find((call) => call.url.pathname.endsWith('/threads'))!
  assert.deepEqual(list.url.searchParams.getAll('labelIds'), ['INBOX', 'UNREAD', 'CATEGORY_UPDATES'])
})

test('a category queue is counted by listing it, and says so when there are too many to count', async () => {
  const { calls, fetchImpl } = fakeGoogle((call) => {
    const path = call.url.pathname
    if (path.endsWith('/threads')) {
      return { json: { threads: Array.from({ length: 500 }, (_, i) => ({ id: `abc${String(i).padStart(4, '0')}` })), nextPageToken: 'more' } }
    }
    if (path.includes('/threads/')) return { json: gmailThread(path.split('/').pop()!) }
    if (path.endsWith('/labels')) return { json: { labels: [] } }
  })
  const app = createApp({ env, fetch: fetchImpl, now: () => NOW })
  const response = await app.request('/api/queue?label=CATEGORY_UPDATES', { headers: { cookie: cookie() } })
  const data = (await response.json()) as QueueResponse
  assert.equal(data.emails.length, 12, 'only the first page of threads is fetched in full')
  assert.equal(data.total, 500)
  assert.equal(data.totalCapped, true)
  assert.equal(data.hasMore, true)
  assert.equal(calls.filter((call) => call.url.pathname.includes('/threads/')).length, 12)
  assert.ok(!calls.some((call) => call.url.pathname.includes('/labels/')), 'no per-label count call')
})

test('GET /api/messages/:id/html returns the raw HTML part, or null without one', async () => {
  const html = '<html><body><script>alert(1)</script><p>Hi</p></body></html>'
  const { fetchImpl } = fakeGoogle((call) => {
    const path = call.url.pathname
    if (path.endsWith('/messages/aaa111')) {
      return {
        json: {
          id: 'aaa111',
          threadId: 't1',
          payload: {
            mimeType: 'multipart/alternative',
            parts: [
              { mimeType: 'text/plain', body: { data: b64('Hi') } },
              { mimeType: 'text/html', body: { data: b64(html) } },
              { mimeType: 'text/html', filename: 'page.html', body: { attachmentId: 'x', size: 10 } },
            ],
          },
        },
      }
    }
    if (path.endsWith('/messages/bbb222')) {
      return { json: { id: 'bbb222', threadId: 't1', payload: { mimeType: 'text/plain', body: { data: b64('Hi') } } } }
    }
  })
  const app = createApp({ env, fetch: fetchImpl, now: () => NOW })
  const response = await app.request('/api/messages/aaa111/html', { headers: { cookie: cookie() } })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  // Passed through untouched: making it safe is the sandboxed reader's job.
  assert.deepEqual(await response.json(), { html })

  const plain = await app.request('/api/messages/bbb222/html', { headers: { cookie: cookie() } })
  assert.deepEqual(await plain.json(), { html: null })

  assert.equal((await app.request('/api/messages/..%2Fx/html', { headers: { cookie: cookie() } })).status, 400)
  assert.equal((await app.request('/api/messages/aaa111/html')).status, 401)
})

const act = (app: ReturnType<typeof createApp>, path: string, body: unknown = { messageId: 'aaa11101', unreadIds: ['aaa11100', 'aaa11101'] }) =>
  app.request(path, {
    method: 'POST',
    headers: { cookie: cookie(), 'content-type': 'application/json', origin: env.appBaseUrl },
    body: JSON.stringify(body),
  })

const gmailWrites = (calls: Call[]) =>
  calls.map((call) => [call.url.pathname.replace('/gmail/v1/users/me', ''), call.body])

test('each swipe makes the right Gmail changes, and undo reverses them', async () => {
  const cases: [path: string, expected: unknown[]][] = [
    ['/api/threads/aaa111/archive', [['/threads/aaa111/modify', { addLabelIds: [], removeLabelIds: ['INBOX', 'UNREAD'] }]]],
    ['/api/threads/aaa111/read', [['/threads/aaa111/modify', { addLabelIds: [], removeLabelIds: ['UNREAD'] }]]],
    [
      '/api/threads/aaa111/star',
      [
        ['/threads/aaa111/modify', { addLabelIds: [], removeLabelIds: ['UNREAD'] }],
        ['/messages/batchModify', { ids: ['aaa11101'], addLabelIds: ['STARRED'], removeLabelIds: [] }],
      ],
    ],
    [
      '/api/threads/aaa111/archive/undo',
      [
        ['/threads/aaa111/modify', { addLabelIds: ['INBOX'], removeLabelIds: [] }],
        ['/messages/batchModify', { ids: ['aaa11100', 'aaa11101'], addLabelIds: ['UNREAD'], removeLabelIds: [] }],
      ],
    ],
    [
      '/api/threads/aaa111/read/undo',
      [['/messages/batchModify', { ids: ['aaa11100', 'aaa11101'], addLabelIds: ['UNREAD'], removeLabelIds: [] }]],
    ],
    [
      '/api/threads/aaa111/star/undo',
      [
        ['/messages/batchModify', { ids: ['aaa11101'], addLabelIds: [], removeLabelIds: ['STARRED'] }],
        ['/messages/batchModify', { ids: ['aaa11100', 'aaa11101'], addLabelIds: ['UNREAD'], removeLabelIds: [] }],
      ],
    ],
  ]
  for (const [path, expected] of cases) {
    const { calls, fetchImpl } = fakeGoogle((call) =>
      call.url.pathname.endsWith('batchModify') ? { status: 204 } : { json: {} },
    )
    const app = createApp({ env, fetch: fetchImpl, now: () => NOW })
    const response = await act(app, path)
    assert.equal(response.status, 204, path)
    assert.deepEqual(gmailWrites(calls), expected, path)
  }
})

test('action routes reject bad input before touching Gmail', async () => {
  const { calls, fetchImpl } = fakeGoogle(() => ({ json: {} }))
  const app = createApp({ env, fetch: fetchImpl, now: () => NOW })
  assert.equal((await act(app, '/api/threads/aaa111/delete')).status, 400)
  assert.equal((await act(app, '/api/threads/not-an-id!/archive')).status, 400)
  assert.equal((await act(app, '/api/threads/aaa111/archive', { messageId: 'aaa11101' })).status, 400)
  assert.equal((await act(app, '/api/threads/aaa111/archive', { messageId: '../x', unreadIds: [] })).status, 400)
  assert.equal((await act(app, '/api/threads/aaa111/archive', { messageId: 'aaa11101', unreadIds: ['bad id'] })).status, 400)
  assert.equal(calls.length, 0)
})

test('a cross-site form post is refused', async () => {
  const { calls, fetchImpl } = fakeGoogle(() => ({ json: {} }))
  const app = createApp({ env, fetch: fetchImpl, now: () => NOW })
  const response = await app.request('/api/auth/logout', {
    method: 'POST',
    headers: { cookie: cookie(), origin: 'https://evil.example', 'content-type': 'application/x-www-form-urlencoded' },
    body: 'x=1',
  })
  assert.equal(response.status, 403)
  assert.equal(calls.length, 0)
})

test('an expiring access token is refreshed and the new one is saved in the cookie', async () => {
  const { calls, fetchImpl } = fakeGoogle((call) => {
    if (call.url.hostname === 'oauth2.googleapis.com') return { json: { access_token: 'fresh-access', expires_in: 3600 } }
    if (call.url.pathname.endsWith('/threads')) return { json: {} }
    if (call.url.pathname.endsWith('/labels/INBOX')) return { json: { id: 'INBOX', name: 'INBOX', threadsUnread: 0 } }
    if (call.url.pathname.endsWith('/labels')) return { json: { labels: [] } }
  })
  const app = createApp({ env, fetch: fetchImpl, now: () => NOW })
  const response = await app.request('/api/queue', {
    headers: { cookie: cookie(session({ accessTokenExpiresAt: NOW + 10_000 })) },
  })
  assert.equal(response.status, 200)
  assert.deepEqual(calls[0].body, {
    refresh_token: 'refresh-token',
    client_id: env.googleClientId,
    client_secret: env.googleClientSecret,
    grant_type: 'refresh_token',
  })
  assert.ok(calls.slice(1).every((call) => call.auth === 'Bearer fresh-access'))
  const saved = setCookies(response).find((item) => item.startsWith(`${SESSION_COOKIE}=`))!
  const stored = openSession(saved.split(';')[0].split('=')[1], env.sessionSecret)
  assert.equal(stored?.accessToken, 'fresh-access')
  assert.equal(stored?.refreshToken, 'refresh-token')
})

test('a revoked refresh token signs the user out', async () => {
  const { fetchImpl } = fakeGoogle(() => ({ status: 400, json: { error: 'invalid_grant' } }))
  const app = createApp({ env, fetch: fetchImpl, now: () => NOW })
  const response = await app.request('/api/queue', {
    headers: { cookie: cookie(session({ accessTokenExpiresAt: NOW - 1 })) },
  })
  assert.equal(response.status, 401)
  assert.ok(setCookies(response).some((item) => item.startsWith(`${SESSION_COOKIE}=;`)), 'session cookie is cleared')
})

test('Gmail failures map to safe errors without leaking the upstream body', async () => {
  const cases: [number, number, string][] = [
    [401, 401, 'unauthenticated'],
    [403, 403, 'forbidden'],
    [429, 429, 'rate_limited'],
    [500, 502, 'upstream'],
  ]
  for (const [upstream, status, code] of cases) {
    const { fetchImpl } = fakeGoogle(() => ({ status: upstream, text: 'SECRET upstream detail' }))
    const app = createApp({ env, fetch: fetchImpl, now: () => NOW })
    const response = await app.request('/api/queue', { headers: { cookie: cookie() } })
    assert.equal(response.status, status)
    const body = (await response.json()) as ApiErrorBody
    assert.equal(body.code, code)
    assert.doesNotMatch(body.error, /SECRET/)
  }
})

test('logout clears the cookie and revokes the refresh token', async () => {
  const { calls, fetchImpl } = fakeGoogle(() => ({ json: {} }))
  const app = createApp({ env, fetch: fetchImpl })
  const response = await app.request('/api/auth/logout', {
    method: 'POST',
    headers: { cookie: cookie(), origin: env.appBaseUrl },
  })
  assert.equal(response.status, 204)
  assert.ok(setCookies(response).some((item) => item.startsWith(`${SESSION_COOKIE}=;`)))
  assert.equal(calls[0].url.pathname, '/revoke')
  assert.deepEqual(calls[0].body, { token: 'refresh-token' })
})

test('unknown endpoints answer with JSON', async () => {
  const response = await createApp({ env }).request('/api/nope')
  assert.equal(response.status, 404)
  assert.equal(((await response.json()) as ApiErrorBody).code, 'not_found')
})
