/**
 * The contract between the browser and the API. Both sides import these types,
 * so a change here shows up as a type error wherever it matters.
 */

export type SwipeAction = 'archive' | 'read' | 'star'

export const SWIPE_ACTIONS: readonly SwipeAction[] = ['archive', 'read', 'star']

export interface Attachment {
  name: string
  size: string
}

/** One card: a Gmail thread, shown through its newest unread message. */
export interface Email {
  /** Thread id. Archive and mark-read apply to the whole thread. */
  id: string
  /** The message the card shows. Starring applies to this one message. */
  messageId: string
  /** Messages that were unread when the card was dealt, so undo restores exactly those. */
  unreadIds: string[]
  from: { name: string; email: string }
  subject: string
  /** Plain-text paragraphs. The card shows the first few; the reader shows all. */
  body: string[]
  receivedAt: number
  label: string
  attachments: Attachment[]
  threadCount: number
}

export interface User {
  email: string
  name: string
  picture: string | null
}

export interface SessionResponse {
  user: User
}

export interface LabelInfo {
  /** Gmail label id; null is the whole unread inbox. */
  id: string | null
  name: string
  unread: number
  /** Counting stopped at `unread`; the real number is higher. Show it as "500+". */
  capped: boolean
}

export interface LabelsResponse {
  labels: LabelInfo[]
}

/**
 * The newest unread threads in a queue. There is no cursor on purpose: swiping
 * removes threads from the unread list, so "the next page" is always just the top
 * of the list again, minus whatever the client already has.
 */
export interface QueueResponse {
  emails: Email[]
  /** More unread threads exist beyond the ones returned here. */
  hasMore: boolean
  /** Unread threads in this queue, including ones not loaded yet. */
  total: number
  /** Counting stopped at `total`; the real number is higher. */
  totalCapped: boolean
}

/**
 * GET /api/messages/:id/html. The email exactly as its sender wrote it, which
 * makes it untrusted: the client must sanitize it and show it in a sandboxed frame.
 */
export interface MessageHtmlResponse {
  /** Null when the email has no HTML version (or an unreasonably large one). */
  html: string | null
}

/** Body of POST /api/threads/:id/:action and its /undo twin. */
export interface ActionRequest {
  messageId: string
  unreadIds: string[]
}

export type ApiErrorCode =
  | 'unauthenticated'
  | 'forbidden'
  | 'bad_request'
  | 'not_found'
  | 'rate_limited'
  | 'upstream'

export interface ApiErrorBody {
  error: string
  code: ApiErrorCode
}
