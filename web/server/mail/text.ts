/** Turning raw email bodies into the short, clean paragraphs a card can show. */

/** HTML's names for U+00A0 to U+00FF, in code point order. */
const LATIN_1 =
  'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest ' +
  'Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig ' +
  'agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'

const NAMED_ENTITIES: Record<string, string> = {
  ...Object.fromEntries(LATIN_1.split(' ').map((name, index) => [name, String.fromCodePoint(0xa0 + index)])),
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', sbquo: '‚', bdquo: '„', lsaquo: '‹', rsaquo: '›',
  mdash: '—', ndash: '–', minus: '−', hellip: '…', bull: '•', trade: '™', euro: '€',
  dagger: '†', Dagger: '‡', permil: '‰', prime: '′', Prime: '″', infin: '∞', ne: '≠', le: '≤', ge: '≥',
  larr: '←', rarr: '→', uarr: '↑', darr: '↓', hearts: '♥', check: '✓',
  OElig: 'Œ', oelig: 'œ', Scaron: 'Š', scaron: 'š', Yuml: 'Ÿ', circ: 'ˆ', tilde: '˜',
  // Spaces of every width become a plain space; invisible marks vanish.
  nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ',
  zwnj: '', zwj: '', shy: '', lrm: '', rlm: '',
}

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : ''
    }
    // Names are case-sensitive (&Eacute; is not &eacute;), but mail is sloppy about it.
    return NAMED_ENTITIES[code] ?? NAMED_ENTITIES[code.toLowerCase()] ?? match
  })
}

/** A deliberately small HTML-to-text pass: good enough for a preview, not a renderer. */
export function htmlToText(html: string): string {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(head|style|script|title|svg)\b[\s\S]*?<\/\1>/gi, '')
    // Hidden preheader text that marketing emails stuff in for inbox previews.
    .replace(/<([a-z0-9]+)\b[^>]*style\s*=\s*["'][^"']*display\s*:\s*none[^"']*["'][^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|table|h[1-6]|ul|ol|blockquote)>/gi, '\n\n')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' ')
    .replace(/<hr\b[^>]*>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
  return decodeEntities(text)
}

const QUOTE_MARKERS = [
  /^On .{6,200} wrote:\s*$/,
  /^-{2,}\s*Original Message\s*-{2,}\s*$/i,
  /^-{2,}\s*Forwarded message\s*-{2,}\s*$/i,
]

const MAX_PARAGRAPHS = 40
const MAX_CHARACTERS = 6000
const LONG_URL = /https?:\/\/[^\s<>()]{48,}/g
/** Plain-text mail writes links as "words <https://…>"; the words are enough on a card. */
const BRACKETED_URL = /<(?:https?:\/\/|www\.)[^\s<>]*>/gi

function shortenUrl(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

/** Strips quoted replies and tracking-link noise, then splits into paragraphs. */
export function toParagraphs(text: string): string[] {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u200b-\u200f\u2060\ufeff\u00ad\u034f]/g, '')
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())

  // Everything after "On … wrote:" is the previous email, quoted. Keep it only
  // if there is nothing above it to show instead.
  const quoteStart = lines.findIndex((line) => QUOTE_MARKERS.some((marker) => marker.test(line)))
  const own = quoteStart > 0 && lines.slice(0, quoteStart).some(Boolean) ? lines.slice(0, quoteStart) : lines

  const paragraphs: string[] = []
  let current: string[] = []
  const flush = () => {
    if (current.length > 0) paragraphs.push(current.join('\n'))
    current = []
  }
  for (const line of own) {
    if (line.startsWith('>')) continue
    if (line === '') {
      flush()
      continue
    }
    const cleaned = line.replace(BRACKETED_URL, '').replace(/ {2,}/g, ' ').trim()
    // A line that was nothing but a link disappears without breaking the paragraph.
    if (cleaned !== '') current.push(cleaned.replace(LONG_URL, shortenUrl))
  }
  flush()

  const kept: string[] = []
  let used = 0
  for (const paragraph of paragraphs.slice(0, MAX_PARAGRAPHS)) {
    if (used + paragraph.length > MAX_CHARACTERS) {
      const room = MAX_CHARACTERS - used
      if (room > 80) kept.push(`${paragraph.slice(0, room).trimEnd()}…`)
      break
    }
    kept.push(paragraph)
    used += paragraph.length
  }
  return kept
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  const megabytes = bytes / (1024 * 1024)
  return `${megabytes < 10 ? megabytes.toFixed(1) : Math.round(megabytes)} MB`
}
