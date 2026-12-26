import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { getCookie } from 'hono/cookie'
import {
  SWIPE_ACTIONS,
  type ActionRequest,
  type Email,
  type LabelInfo,
  type LabelsResponse,
  type MessageHtmlResponse,
  type QueueResponse,
  type SwipeAction,
} from '../../shared/api.ts'
import type { Deps } from '../app.ts'
import { ApiError } from '../errors.ts'
import { Gmail, type GmailLabel } from '../google/gmail.ts'
import { refreshAccessToken } from '../google/oauth.ts'
import { htmlBody, mapThread } from '../mail/mapThread.ts'
import { SESSION_COOKIE, openSession } from '../session.ts'
import { clearSession, writeSession } from './auth.ts'

const PAGE_SIZE = 12
/** The most threads one Gmail list call returns, and so the most we count exactly. */
const COUNT_LIMIT = 500
const MAX_LABELS_WITH_COUNTS = 30
const REFRESH_MARGIN_MS = 60_000

const GMAIL_ID = /^[0-9a-f]{6,32}$/i
const LABEL_ID = /^[A-Za-z0-9_-]{1,64}$/

const CATEGORIES: [id: string, name: string][] = [
  ['CATEGORY_PERSONAL', 'Primary'],
  ['CATEGORY_UPDATES', 'Updates'],
  ['CATEGORY_PROMOTIONS', 'Promotions'],
  ['CATEGORY_SOCIAL', 'Social'],
  ['CATEGORY_FORUMS', 'Forums'],
]

/** Which labels Gmail threads carry to be in a queue. */
function queueLabels(label: string | null): string[] {
  if (label === null) return ['INBOX', 'UNREAD']
  // Categories only make sense inside the inbox; a user label is a queue of its own,
  // including mail a filter archived on arrival.
  return isCategory(label) ? ['INBOX', 'UNREAD', label] : ['UNREAD', label]
}

const isCategory = (label: string | null): label is string => label?.startsWith('CATEGORY_') ?? false

/**
 * How many unread threads a label's queue holds. Gmail's own count for a category
 * includes archived mail, which the queue leaves out, so categories are counted by
 * listing them: exact up to COUNT_LIMIT, "that many or more" beyond.
 */
async function countUnread(gmail: Gmail, label: string): Promise<{ unread: number; capped: boolean }> {
  if (!isCategory(label)) return { unread: (await gmail.getLabel(label)).threadsUnread ?? 0, capped: false }
  const list = await gmail.listThreads({ labelIds: queueLabels(label), maxResults: COUNT_LIMIT })
  return { unread: list.threads?.length ?? 0, capped: Boolean(list.nextPageToken) }
}

function parseAction(value: string): SwipeAction {
  if (!SWIPE_ACTIONS.includes(value as SwipeAction)) {
    throw new ApiError(400, 'bad_request', 'Unknown action.')
  }
  return value as SwipeAction
}

function parseActionBody(body: unknown): ActionRequest {
  const candidate = body as Partial<ActionRequest> | null
  const unreadIds = candidate?.unreadIds
  if (
    !candidate ||
    typeof candidate.messageId !== 'string' ||
    !GMAIL_ID.test(candidate.messageId) ||
    !Array.isArray(unreadIds) ||
    unreadIds.length > 200 ||
    !unreadIds.every((id) => typeof id === 'string' && GMAIL_ID.test(id))
  ) {
    throw new ApiError(400, 'bad_request', 'Malformed action request.')
  }
  return { messageId: candidate.messageId, unreadIds }
}

/**
 * What each swipe does in Gmail. Every action also marks the thread read, which
 * is what takes it out of the unread queue for good.
 */
async function apply(gmail: Gmail, threadId: string, action: SwipeAction, body: ActionRequest): Promise<void> {
  switch (action) {
    case 'archive':
      await gmail.modifyThread(threadId, { remove: ['INBOX', 'UNREAD'] })
      return
    case 'read':
      await gmail.modifyThread(threadId, { remove: ['UNREAD'] })
      return
    case 'star':
      await gmail.modifyThread(threadId, { remove: ['UNREAD'] })
      await gmail.modifyMessages([body.messageId], { add: ['STARRED'] })
      return
  }
}

async function revert(gmail: Gmail, threadId: string, action: SwipeAction, body: ActionRequest): Promise<void> {
  if (action === 'archive') await gmail.modifyThread(threadId, { add: ['INBOX'] })
  if (action === 'star') await gmail.modifyMessages([body.messageId], { remove: ['STARRED'] })
  // Only the messages that were unread before go back to unread.
  await gmail.modifyMessages(body.unreadIds, { add: ['UNREAD'] })
}

export function mailRoutes(deps: Deps) {
  const { env } = deps
  const app = new Hono<{ Variables: { gmail: Gmail } }>()

  // Every mail route needs a signed-in user with a live access token.
  const requireGmail = createMiddleware<{ Variables: { gmail: Gmail } }>(async (c, next) => {
    let session = openSession(getCookie(c, SESSION_COOKIE), env.sessionSecret)
    if (!session) throw new ApiError(401, 'unauthenticated', 'Not signed in.')

    if (deps.now() >= session.accessTokenExpiresAt - REFRESH_MARGIN_MS) {
      try {
        const tokens = await refreshAccessToken(env, deps.fetch, session.refreshToken)
        session = {
          ...session,
          accessToken: tokens.access_token,
          accessTokenExpiresAt: deps.now() + (Number(tokens.expires_in) || 3600) * 1000,
        }
        writeSession(c, deps, session)
      } catch (error) {
        console.warn('Token refresh failed:', error instanceof Error ? error.message : error)
        clearSession(c)
        throw new ApiError(401, 'unauthenticated', 'Your Google session expired. Sign in again.')
      }
    }

    c.set('gmail', new Gmail(session.accessToken, deps.fetch))
    await next()
  })
  app.use('/labels', requireGmail)
  app.use('/queue', requireGmail)
  app.use('/threads/*', requireGmail)
  app.use('/messages/*', requireGmail)

  app.get('/labels', async (c) => {
    const gmail = c.get('gmail')
    const all = await gmail.listLabels()
    const userLabels = all
      .filter((label) => label.type === 'user' && label.labelListVisibility !== 'labelHide')
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, MAX_LABELS_WITH_COUNTS)

    const candidates: [id: string, name: string][] = [
      ...CATEGORIES.filter(([id]) => all.some((label) => label.id === id)),
      ...userLabels.map((label): [string, string] => [label.id, label.name]),
    ]
    const [inbox, ...counted] = await Promise.all([
      gmail.getLabel('INBOX'),
      ...candidates.map(([id]) => countUnread(gmail, id)),
    ])

    const labels: LabelInfo[] = [
      { id: null, name: 'All unread', unread: inbox.threadsUnread ?? 0, capped: false },
      ...candidates
        .map(([id, name], index) => ({ id, name, ...counted[index] }))
        .filter((label) => label.unread > 0),
    ]
    return c.json<LabelsResponse>({ labels })
  })

  app.get('/queue', async (c) => {
    const gmail = c.get('gmail')
    const label = c.req.query('label') || null
    if (label !== null && !LABEL_ID.test(label)) throw new ApiError(400, 'bad_request', 'Malformed label.')

    // A category is counted by listing it (see countUnread), and that same list
    // is the queue, so one call does both.
    const countByListing = isCategory(label)
    const [list, counts, allLabels] = await Promise.all([
      gmail.listThreads({ labelIds: queueLabels(label), maxResults: countByListing ? COUNT_LIMIT : PAGE_SIZE }),
      countByListing ? null : gmail.getLabel(label ?? 'INBOX'),
      gmail.listLabels(),
    ])
    const labelsById = new Map<string, GmailLabel>(allLabels.map((item) => [item.id, item]))
    const listed = list.threads ?? []
    const page = listed.slice(0, PAGE_SIZE)

    // One thread failing (deleted a moment ago, say) should not sink the whole page.
    const threads = await Promise.allSettled(page.map((thread) => gmail.getThread(thread.id)))
    const emails: Email[] = []
    for (const result of threads) {
      if (result.status === 'rejected') continue
      const email = mapThread(result.value, labelsById)
      if (email) emails.push(email)
    }
    if (emails.length === 0 && threads.length > 0) {
      const failure = threads.find((result) => result.status === 'rejected')
      if (failure) throw failure.reason
    }

    return c.json<QueueResponse>({
      emails,
      hasMore: listed.length > page.length || Boolean(list.nextPageToken),
      total: Math.max(counts ? (counts.threadsUnread ?? 0) : listed.length, emails.length),
      totalCapped: counts === null && Boolean(list.nextPageToken),
    })
  })

  app.get('/messages/:id/html', async (c) => {
    const id = c.req.param('id')
    if (!GMAIL_ID.test(id)) throw new ApiError(400, 'bad_request', 'Malformed message id.')
    const message = await c.get('gmail').getMessage(id)
    // Private mail: keep it out of any shared or disk cache.
    c.header('Cache-Control', 'private, no-store')
    return c.json<MessageHtmlResponse>({ html: htmlBody(message) })
  })

  const actionContext = async (c: { req: { param: (name: string) => string | undefined; json: () => Promise<unknown> } }) => {
    const threadId = c.req.param('id') ?? ''
    if (!GMAIL_ID.test(threadId)) throw new ApiError(400, 'bad_request', 'Malformed thread id.')
    const action = parseAction(c.req.param('action') ?? '')
    const body = parseActionBody(await c.req.json().catch(() => null))
    return { threadId, action, body }
  }

  app.post('/threads/:id/:action', async (c) => {
    const { threadId, action, body } = await actionContext(c)
    await apply(c.get('gmail'), threadId, action, body)
    return c.body(null, 204)
  })

  app.post('/threads/:id/:action/undo', async (c) => {
    const { threadId, action, body } = await actionContext(c)
    await revert(c.get('gmail'), threadId, action, body)
    return c.body(null, 204)
  })

  return app
}
