import type { Attachment, Email } from '../../shared/api.ts'
import type { GmailLabel, GmailMessage, GmailPart, GmailThread } from '../google/gmail.ts'
import { decodeEntities, formatBytes, htmlToText, toParagraphs } from './text.ts'

const CATEGORY_NAMES: Record<string, string> = {
  CATEGORY_PERSONAL: 'Primary',
  CATEGORY_SOCIAL: 'Social',
  CATEGORY_PROMOTIONS: 'Promotions',
  CATEGORY_UPDATES: 'Updates',
  CATEGORY_FORUMS: 'Forums',
}

function header(message: GmailMessage, name: string): string {
  const wanted = name.toLowerCase()
  return message.payload?.headers?.find((item) => item.name.toLowerCase() === wanted)?.value ?? ''
}

/** "Maya R." <maya@example.com>  →  { name: 'Maya R.', email: 'maya@example.com' } */
export function parseSender(raw: string): { name: string; email: string } {
  const value = raw.trim()
  const angled = value.match(/^(.*?)<([^<>]+)>\s*$/)
  const email = (angled ? angled[2] : value).trim()
  const name = (angled ? angled[1] : '').trim().replace(/^["']+|["']+$/g, '').trim()
  if (name) return { name, email }
  const local = email.includes('@') ? email.slice(0, email.indexOf('@')) : email
  return { name: local || 'Unknown sender', email }
}

function decodeBody(data: string | undefined): string {
  return data ? Buffer.from(data, 'base64url').toString('utf8') : ''
}

function walk(part: GmailPart | undefined, visit: (part: GmailPart) => void): void {
  if (!part) return
  visit(part)
  for (const child of part.parts ?? []) walk(child, visit)
}

function bodyText(message: GmailMessage): string {
  let plain = ''
  let html = ''
  walk(message.payload, (part) => {
    if (part.filename) return // an attachment, not the message body
    if (part.mimeType === 'text/plain' && !plain) plain = decodeBody(part.body?.data)
    if (part.mimeType === 'text/html' && !html) html = decodeBody(part.body?.data)
  })
  if (plain.trim()) return plain
  if (html.trim()) return htmlToText(html)
  return ''
}

/** Emails past this size are shown as text instead; nobody reads 2 MB of markup. */
const MAX_HTML_BYTES = 2_000_000

/** The email's own HTML, untouched. Untrusted: never put it in the page unsandboxed. */
export function htmlBody(message: GmailMessage): string | null {
  let html = ''
  walk(message.payload, (part) => {
    if (part.filename) return
    if (part.mimeType === 'text/html' && !html) html = decodeBody(part.body?.data)
  })
  if (!html.trim() || Buffer.byteLength(html) > MAX_HTML_BYTES) return null
  return html
}

function attachmentsOf(message: GmailMessage): Attachment[] {
  const files: Attachment[] = []
  walk(message.payload, (part) => {
    // Inline images have filenames too; only count parts Gmail stores as attachments.
    if (part.filename && part.body?.attachmentId) {
      files.push({ name: part.filename, size: formatBytes(part.body.size ?? 0) })
    }
  })
  return files
}

function labelName(message: GmailMessage, labels: Map<string, GmailLabel>): string {
  const ids = message.labelIds ?? []
  const userLabels = ids
    .map((id) => labels.get(id))
    .filter((label): label is GmailLabel => label?.type === 'user')
    .map((label) => label.name.split('/').pop()!.trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b))
  if (userLabels.length > 0) return userLabels[0]
  const category = ids.find((id) => id in CATEGORY_NAMES)
  return category ? CATEGORY_NAMES[category] : 'Inbox'
}

/** Returns null for a thread with no messages (deleted between list and get). */
export function mapThread(thread: GmailThread, labels: Map<string, GmailLabel>): Email | null {
  const messages = thread.messages ?? []
  if (messages.length === 0) return null

  const unread = messages.filter((message) => message.labelIds?.includes('UNREAD'))
  // The card shows the newest unread message; that is the one the user has not seen.
  // Gmail sometimes lists a thread as unread with no unread message in it. Then show
  // the newest message someone else sent, not the user's own last reply.
  const received = messages.filter((message) => !message.labelIds?.includes('SENT'))
  const shown = unread.at(-1) ?? received.at(-1) ?? messages[messages.length - 1]

  let body = toParagraphs(bodyText(shown))
  if (body.length === 0) body = toParagraphs(decodeEntities(shown.snippet ?? thread.snippet ?? ''))

  return {
    id: thread.id,
    messageId: shown.id,
    unreadIds: unread.map((message) => message.id),
    from: parseSender(header(shown, 'From')),
    subject: header(shown, 'Subject').trim() || header(messages[0], 'Subject').trim() || '(no subject)',
    body,
    receivedAt: Number(shown.internalDate) || 0,
    label: labelName(shown, labels),
    attachments: attachmentsOf(shown),
    threadCount: messages.length,
  }
}
