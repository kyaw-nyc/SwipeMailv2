/**
 * Getting an email's own HTML ready to show.
 *
 * Email HTML is written by strangers, so three separate things keep it harmless:
 *  1. it is sanitized here (no scripts, forms, embeds, or self-navigating tags);
 *  2. the document it goes into carries a Content-Security-Policy that allows no
 *     network access at all, unless the reader chooses to load images;
 *  3. EmailFrame shows it in a sandboxed iframe with scripts off and no access
 *     to this app's origin.
 * Any one of them failing still leaves the other two.
 */

export interface PreparedEmail {
  /** A complete document for an iframe's `srcdoc`. */
  srcDoc: string
  /** Pictures the email wants to fetch from the internet. */
  remoteImages: number
}

const FORBIDDEN_TAGS = [
  // Could navigate the frame, change how links resolve, or pull in outside files.
  'meta', 'base', 'link',
  // Nothing in an email should collect input.
  'form', 'input', 'button', 'select', 'textarea', 'option', 'dialog',
  // Embedded content.
  'iframe', 'frame', 'frameset', 'object', 'embed', 'audio', 'video', 'source', 'track', 'picture', 'noscript',
]

const SAFE_LINK = /^(https?:|mailto:|tel:)/i
const REMOTE = /^(https?:)?\/\//i

/** Before the email's own styles, so the email can override any of it. */
const BASE_STYLE = `
  html { color-scheme: light; }
  body { margin: 0; padding: 18px 20px; background: #fff; color: #1d1d1f;
         font: 15px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
         overflow-wrap: anywhere; }
  img { max-width: 100%; height: auto; }
  .swipemail-blocked-image { color: #6b7280; font-size: 13px; }
  a { color: #1a56db; }
  pre { white-space: pre-wrap; }
  blockquote { margin: 0 0 0 0.8ex; padding-left: 1ex; border-left: 1px solid #ccc; }
`

function policy(showImages: boolean): string {
  const images = showImages ? 'data: https:' : 'data:'
  return [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    `img-src ${images}`,
    'font-src data:',
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ')
}

export async function prepareEmail(html: string, showImages: boolean): Promise<PreparedEmail> {
  // Loaded on demand: most cards are swiped without ever being opened.
  const { default: createDOMPurify } = await import('dompurify')
  const purify = createDOMPurify(window)
  let remoteImages = 0

  purify.addHook('afterSanitizeAttributes', (node) => {
    if (!(node instanceof Element)) return
    const tag = node.tagName.toLowerCase()

    if (tag === 'a' || tag === 'area') {
      const href = node.getAttribute('href')?.trim() ?? ''
      if (href && !SAFE_LINK.test(href)) node.removeAttribute('href')
      // Every link opens in a new tab. Without this a click would load the site
      // inside the reader, where it could pass for part of SwipeMail.
      node.setAttribute('target', '_blank')
      node.setAttribute('rel', 'noopener noreferrer')
    }

    if (tag === 'img') {
      node.removeAttribute('srcset')
      const src = node.getAttribute('src')?.trim() ?? ''
      if (REMOTE.test(src)) {
        remoteImages += 1
        if (!showImages) node.removeAttribute('src')
      } else if (src && !src.startsWith('data:')) {
        // cid: and other schemes point at things the browser cannot load from here.
        node.removeAttribute('src')
      }
    }

    if (node.hasAttribute('background')) {
      remoteImages += 1
      if (!showImages) node.removeAttribute('background')
    }
  })

  const cleaned = purify.sanitize(html, {
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
    USE_PROFILES: { html: true },
    FORBID_TAGS: FORBIDDEN_TAGS,
    FORBID_ATTR: ['ping', 'action', 'formaction', 'autofocus'],
    ADD_ATTR: ['target'],
  })
  // With WHOLE_DOCUMENT this is the <html> element. Anything else means the
  // sanitizer changed under us; refuse rather than guess (the reader falls back to text).
  if (!(cleaned instanceof Element)) throw new Error('Unexpected sanitizer output')
  const root = cleaned

  // A picture that will not load shows as its description, not as a broken-image box.
  for (const image of root.querySelectorAll('img:not([src])')) {
    const description = image.getAttribute('alt')?.trim()
    if (!description) {
      image.remove()
      continue
    }
    const placeholder = root.ownerDocument.createElement('span')
    placeholder.className = 'swipemail-blocked-image'
    placeholder.textContent = description
    image.replaceWith(placeholder)
  }

  const styles = [...root.querySelectorAll('style')]
  // Pictures set from CSS are blocked by the policy; this only counts them.
  remoteImages += styles.filter((style) => /url\(\s*['"]?(https?:)?\/\//i.test(style.textContent ?? '')).length
  remoteImages += [...root.querySelectorAll('[style*="url("]')].length

  const body = root.querySelector('body')
  const srcDoc =
    '<!doctype html><html><head><meta charset="utf-8">' +
    `<meta http-equiv="Content-Security-Policy" content="${policy(showImages)}">` +
    `<style>${BASE_STYLE}</style>` +
    styles.map((style) => style.outerHTML).join('') +
    '</head>' +
    (body ? body.outerHTML : '<body></body>') +
    '</html>'

  return { srcDoc, remoteImages }
}
