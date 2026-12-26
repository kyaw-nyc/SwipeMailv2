import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { GmailLabel, GmailMessage, GmailPart, GmailThread } from '../google/gmail.ts'
import { mapThread, parseSender } from './mapThread.ts'
import { formatBytes, htmlToText, toParagraphs } from './text.ts'

const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64url')

const LABELS = new Map<string, GmailLabel>([
  ['Label_1', { id: 'Label_1', name: 'Clients/Northwind', type: 'user' }],
  ['INBOX', { id: 'INBOX', name: 'INBOX', type: 'system' }],
])

function message(id: string, overrides: Partial<GmailMessage> & { from?: string; subject?: string } = {}): GmailMessage {
  const { from = 'Maya Rodriguez <maya@northwind.example>', subject = 'Design review', ...rest } = overrides
  return {
    id,
    threadId: 't1',
    labelIds: ['INBOX', 'UNREAD'],
    internalDate: '1700000000000',
    snippet: 'snippet text',
    payload: {
      mimeType: 'text/plain',
      headers: [
        { name: 'From', value: from },
        { name: 'Subject', value: subject },
      ],
      body: { data: b64('Hello there.\n\nSecond paragraph.') },
    },
    ...rest,
  }
}

const thread = (...messages: GmailMessage[]): GmailThread => ({ id: 't1', messages })

test('parseSender handles the common From shapes', () => {
  assert.deepEqual(parseSender('"Maya R." <maya@x.example>'), { name: 'Maya R.', email: 'maya@x.example' })
  assert.deepEqual(parseSender('Stackyard CI <builds@x.example>'), { name: 'Stackyard CI', email: 'builds@x.example' })
  assert.deepEqual(parseSender('<solo@x.example>'), { name: 'solo', email: 'solo@x.example' })
  assert.deepEqual(parseSender('plain@x.example'), { name: 'plain', email: 'plain@x.example' })
  assert.deepEqual(parseSender(''), { name: 'Unknown sender', email: '' })
})

test('maps a plain-text thread', () => {
  const email = mapThread(thread(message('aaa111')), LABELS)
  assert.ok(email)
  assert.equal(email.id, 't1')
  assert.equal(email.messageId, 'aaa111')
  assert.deepEqual(email.unreadIds, ['aaa111'])
  assert.deepEqual(email.from, { name: 'Maya Rodriguez', email: 'maya@northwind.example' })
  assert.equal(email.subject, 'Design review')
  assert.deepEqual(email.body, ['Hello there.', 'Second paragraph.'])
  assert.equal(email.receivedAt, 1700000000000)
  assert.equal(email.label, 'Inbox')
  assert.equal(email.threadCount, 1)
})

test('shows the newest unread message and remembers every unread id', () => {
  const read = message('aaa111', { labelIds: ['INBOX'] })
  const older = message('bbb222', { subject: 'Re: Design review' })
  const newest = message('ccc333', { from: 'Jonas <jonas@northwind.example>', internalDate: '1700000005000' })
  const email = mapThread(thread(read, older, newest), LABELS)
  assert.ok(email)
  assert.equal(email.messageId, 'ccc333')
  assert.deepEqual(email.unreadIds, ['bbb222', 'ccc333'])
  assert.equal(email.from.name, 'Jonas')
  assert.equal(email.threadCount, 3)
})

test('falls back to the last message when nothing is unread', () => {
  const email = mapThread(thread(message('aaa111', { labelIds: [] }), message('bbb222', { labelIds: [] })), LABELS)
  assert.equal(email?.messageId, 'bbb222')
  assert.deepEqual(email?.unreadIds, [])
})

test('with nothing unread, shows the newest message from someone else rather than the user\'s reply', () => {
  const theirs = message('aaa111', { labelIds: ['INBOX'], from: 'Jonas <jonas@northwind.example>' })
  const mine = message('bbb222', { labelIds: ['SENT'], from: 'Me <me@example.com>' })
  const email = mapThread(thread(theirs, mine), LABELS)
  assert.equal(email?.messageId, 'aaa111')
  assert.equal(email?.from.name, 'Jonas')
  assert.equal(email?.threadCount, 2)
  // A thread of only sent mail still maps to something.
  assert.equal(mapThread(thread(mine), LABELS)?.messageId, 'bbb222')
})

test('prefers text/plain inside nested multipart and lists real attachments only', () => {
  const payload: GmailPart = {
    mimeType: 'multipart/mixed',
    headers: [
      { name: 'From', value: 'Dad <dad@family.example>' },
      { name: 'Subject', value: 'Flight details' },
    ],
    parts: [
      {
        mimeType: 'multipart/alternative',
        parts: [
          { mimeType: 'text/plain', body: { data: b64('Plain version.') } },
          { mimeType: 'text/html', body: { data: b64('<p>HTML version.</p>') } },
        ],
      },
      { mimeType: 'application/pdf', filename: 'itinerary.pdf', body: { attachmentId: 'att1', size: 217088 } },
      { mimeType: 'image/png', filename: 'logo.png', body: { data: b64('inline'), size: 10 } },
      { mimeType: 'text/plain', filename: 'notes.txt', body: { attachmentId: 'att2', size: 300 } },
    ],
  }
  const email = mapThread(thread(message('aaa111', { payload })), LABELS)
  assert.deepEqual(email?.body, ['Plain version.'])
  assert.deepEqual(email?.attachments, [
    { name: 'itinerary.pdf', size: '212 KB' },
    { name: 'notes.txt', size: '300 B' },
  ])
})

test('converts HTML-only mail to text and drops hidden preheaders, styles and scripts', () => {
  const html = `<html><head><style>p{color:red}</style></head><body>
    <div style="display:none;max-height:0">Preheader junk</div>
    <h1>Big&nbsp;sale</h1><p>Save 20% &amp; more.<br>Ends Friday.</p>
    <ul><li>One</li><li>Two</li></ul><script>alert(1)</script></body></html>`
  const payload: GmailPart = {
    mimeType: 'text/html',
    headers: [{ name: 'From', value: 'Shop <shop@x.example>' }, { name: 'Subject', value: 'Sale' }],
    body: { data: b64(html) },
  }
  const email = mapThread(thread(message('aaa111', { payload })), LABELS)
  assert.deepEqual(email?.body, ['Big sale', 'Save 20% & more.\nEnds Friday.', '• One\n• Two'])
})

test('uses the snippet when there is no readable body, and a placeholder subject', () => {
  const payload: GmailPart = { mimeType: 'multipart/mixed', headers: [{ name: 'From', value: 'a@x.example' }], parts: [] }
  const email = mapThread(thread(message('aaa111', { payload, snippet: 'It&#39;s only a snippet' })), LABELS)
  assert.deepEqual(email?.body, ["It's only a snippet"])
  assert.equal(email?.subject, '(no subject)')
})

test('label chip prefers a user label, then a category', () => {
  const user = mapThread(thread(message('aaa111', { labelIds: ['INBOX', 'UNREAD', 'CATEGORY_UPDATES', 'Label_1'] })), LABELS)
  assert.equal(user?.label, 'Northwind')
  const category = mapThread(thread(message('aaa111', { labelIds: ['INBOX', 'UNREAD', 'CATEGORY_PROMOTIONS'] })), LABELS)
  assert.equal(category?.label, 'Promotions')
})

test('an empty thread maps to null', () => {
  assert.equal(mapThread({ id: 't1' }, LABELS), null)
})

test('toParagraphs cuts quoted replies, ">" lines and long tracking links', () => {
  const text = [
    'Sounds good, see you then.',
    '',
    '> an inline quote',
    'Link: https://click.tracker.example/c/eJxVjkEOgiAQRU9DuoQBUXThwsTEY0wHqrQpJmD09iL1Eh7An_fy8/7/',
    '',
    'On Mon, Dec 21, 2026 at 9:14 AM Maya <maya@x.example> wrote:',
    '> The original message',
    'more of the original',
  ].join('\r\n')
  assert.deepEqual(toParagraphs(text), ['Sounds good, see you then.', 'Link: click.tracker.example'])
})

test('toParagraphs keeps a forwarded message when there is nothing above it', () => {
  const text = '---------- Forwarded message ----------\nFrom: someone\n\nThe forwarded content.'
  assert.equal(toParagraphs(text).at(-1), 'The forwarded content.')
})

test('toParagraphs caps very long bodies', () => {
  const long = Array.from({ length: 80 }, (_, index) => `Paragraph ${index} ${'x'.repeat(200)}`).join('\n\n')
  const result = toParagraphs(long)
  assert.ok(result.length <= 40)
  assert.ok(result.join('').length <= 6100)
})

test('htmlToText decodes numeric and named entities', () => {
  assert.equal(htmlToText('<p>&#8220;Hi&#x201D; &mdash; caf&eacute;</p>').trim(), '“Hi” — café')
})

test('decodes accented names and leaves unknown entities alone', () => {
  assert.equal(htmlToText('Col&oacute;n &amp; &Eacute;mile &euro;5 &frac12; &yuml;&nbsp;x &bogus;'), 'Colón & Émile €5 ½ ÿ x &bogus;')
})

test('toParagraphs drops bracketed links from plain-text mail but keeps addresses', () => {
  const text = 'Subscribe for $1 a week.\n<www.news.example>\n<https://news.example/offer>\nLearn more <https://news.example/more> today.\n\nSent by Maya <maya@northwind.example>'
  assert.deepEqual(toParagraphs(text), [
    'Subscribe for $1 a week.\nLearn more today.',
    'Sent by Maya <maya@northwind.example>',
  ])
})

test('formatBytes', () => {
  assert.equal(formatBytes(0), '')
  assert.equal(formatBytes(512), '512 B')
  assert.equal(formatBytes(90_112), '88 KB')
  assert.equal(formatBytes(4_404_019), '4.2 MB')
  assert.equal(formatBytes(52_428_800), '50 MB')
})
