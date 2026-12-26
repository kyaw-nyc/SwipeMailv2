import type { Email, LabelInfo, QueueResponse, SwipeAction } from '../../shared/api'
import { createFakeInbox } from '../data/fakeInbox'
import { api } from './api'

/** Where cards come from and where swipes go. The UI does not care which one it has. */
export interface MailSource {
  readonly kind: 'gmail' | 'demo'
  labels(): Promise<LabelInfo[]>
  /** The newest unread emails in a queue. Call it again to top up the deck. */
  queue(label: string | null): Promise<QueueResponse>
  /** The email's original HTML, or null if it only has text. Untrusted: see emailHtml.ts. */
  html(email: Email): Promise<string | null>
  act(email: Email, action: SwipeAction): Promise<void>
  undo(email: Email, action: SwipeAction): Promise<void>
}

export function gmailSource(): MailSource {
  // A swipe and its undo can be fired within milliseconds of each other. Gmail must
  // see them in order, so calls for the same thread wait for the previous one.
  const tails = new Map<string, Promise<unknown>>()
  const inOrder = (threadId: string, call: () => Promise<void>): Promise<void> => {
    const previous = tails.get(threadId) ?? Promise.resolve()
    const next = previous.catch(() => undefined).then(call)
    tails.set(threadId, next)
    void next
      .catch(() => undefined)
      .finally(() => {
        if (tails.get(threadId) === next) tails.delete(threadId)
      })
    return next
  }

  // Opening the reader should feel instant, and reopening it should cost nothing.
  const HTML_CACHE_SIZE = 24
  const htmlCache = new Map<string, Promise<string | null>>()
  const html = (email: Email): Promise<string | null> => {
    const cached = htmlCache.get(email.messageId)
    if (cached) return cached
    const fetched = api.html(email.messageId).then((response) => response.html)
    htmlCache.set(email.messageId, fetched)
    fetched.catch(() => htmlCache.delete(email.messageId))
    if (htmlCache.size > HTML_CACHE_SIZE) htmlCache.delete(htmlCache.keys().next().value!)
    return fetched
  }

  return {
    kind: 'gmail',
    html,
    labels: async () => (await api.labels()).labels,
    queue: (label) => api.queue(label),
    act: (email, action) => inOrder(email.id, () => api.act(email, action)),
    undo: (email, action) => inOrder(email.id, () => api.undo(email, action)),
  }
}

/** An in-memory inbox of invented emails, for trying the app without signing in. */
export function demoSource(): MailSource {
  const emails = createFakeInbox()
  const handled = new Set<string>()
  const unread = (label: string | null) =>
    emails.filter((email) => !handled.has(email.id) && (label === null || email.label === label))

  return {
    kind: 'demo',
    html: async () => null,
    async labels() {
      const names = [...new Set(emails.map((email) => email.label))].sort()
      return [
        { id: null, name: 'All unread', unread: unread(null).length, capped: false },
        ...names
          .map((name) => ({ id: name, name, unread: unread(name).length, capped: false }))
          .filter((label) => label.unread > 0),
      ]
    },
    async queue(label) {
      const remaining = unread(label)
      return { emails: remaining, hasMore: false, total: remaining.length, totalCapped: false }
    },
    async act(email) {
      handled.add(email.id)
    },
    async undo(email) {
      handled.delete(email.id)
    },
  }
}
