import { useEffect, useState } from 'react'
import { FileText, ImageOff, X } from 'lucide-react'
import { useStoredChoice } from '../hooks/useStoredChoice'
import { ACTIONS, ACTION_ORDER } from '../lib/actions'
import { prepareEmail, type PreparedEmail } from '../lib/emailHtml'
import { fullDate } from '../lib/format'
import type { MailSource } from '../lib/source'
import type { Email, SwipeAction } from '../lib/types'
import { Avatar } from './Avatar'
import { EmailFrame } from './EmailFrame'
import { Sheet } from './Sheet'

interface ReaderProps {
  email: Email | null
  source: MailSource
  onClose: () => void
  onAction: (action: SwipeAction) => void
}

const VIEWS = ['original', 'text'] as const
const IMAGE_CHOICES = ['ask', 'show'] as const

/**
 * The full email. "Original" shows the sender's own formatting in a sandboxed
 * frame; "Text" shows the cleaned-up words, the same ones the card shows.
 */
export function Reader({ email, source, onClose, onAction }: ReaderProps) {
  const [view, setView] = useStoredChoice('swipemail-reader-view', VIEWS, 'original')
  const [images, setImages] = useStoredChoice('swipemail-reader-images', IMAGE_CHOICES, 'ask')
  const showImages = images === 'show'

  // What we know about the open email's HTML: still fetching, has none, or ready.
  const [original, setOriginal] = useState<{ for: string; prepared: PreparedEmail | null } | null>(null)
  useEffect(() => {
    if (!email) return
    let cancelled = false
    source
      .html(email)
      .then((html) => (html ? prepareEmail(html, showImages) : null))
      // If it cannot be fetched or cleaned, the text view is always there.
      .catch(() => null)
      .then((prepared) => {
        if (!cancelled) setOriginal({ for: email.messageId, prepared })
      })
    return () => {
      cancelled = true
    }
  }, [email, source, showImages])

  const known = email && original?.for === email.messageId ? original : null
  const prepared = known?.prepared ?? null
  const showFrame = view === 'original' && prepared !== null
  // Gmail mail nearly always has an HTML version, so keep the sheet tall while it loads.
  const fill = view === 'original' && (prepared !== null || (known === null && source.kind === 'gmail'))

  return (
    <Sheet open={email !== null} label={email?.subject ?? 'Email'} onClose={onClose} fill={fill}>
      {email && (
        <>
          <header className="flex items-start gap-3 border-b border-line px-5 pt-5 pb-4 sm:px-7">
            <h2 className="min-w-0 flex-1 text-xl leading-snug font-semibold tracking-tight text-balance">
              {email.subject}
            </h2>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="-mt-1 -mr-2 grid size-10 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-line hover:text-ink"
            >
              <X size={20} />
            </button>
          </header>

          <div className={`flex min-h-0 flex-1 flex-col ${showFrame ? '' : 'overflow-y-auto overscroll-contain'}`}>
            <div className="flex shrink-0 items-center gap-3 px-5 pt-4 sm:px-7">
              <Avatar name={email.from.name} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold">{email.from.name}</p>
                <p className="truncate text-[13px] text-ink-3">{email.from.email}</p>
              </div>
              <time className="shrink-0 text-[13px] text-ink-3">{fullDate(email.receivedAt)}</time>
            </div>

            {prepared && (
              <div className="flex shrink-0 flex-wrap items-center gap-2 px-5 pt-3 sm:px-7">
                <div role="group" aria-label="How to show this email" className="flex rounded-full bg-surface-2 p-0.5 ring-1 ring-line">
                  {VIEWS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={view === option}
                      onClick={() => setView(option)}
                      className={`h-7 rounded-full px-3 text-[13px] font-medium ${
                        view === option ? 'bg-surface text-ink shadow-card' : 'text-ink-2 hover:text-ink'
                      }`}
                    >
                      {option === 'original' ? 'Original' : 'Text'}
                    </button>
                  ))}
                </div>
                {showFrame && prepared.remoteImages > 0 && (
                  <button
                    type="button"
                    onClick={() => setImages(showImages ? 'ask' : 'show')}
                    title={
                      showImages
                        ? 'Stop loading pictures from the internet'
                        : 'Pictures are blocked because loading them tells the sender you opened the email'
                    }
                    className="ml-auto flex h-7 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-ink-2 ring-1 ring-line hover:bg-surface-2 hover:text-ink"
                  >
                    <ImageOff size={14} />
                    {showImages ? 'Hide images' : 'Show images'}
                  </button>
                )}
              </div>
            )}

            {showFrame ? (
              <div className="mx-3 mt-3 min-h-0 flex-1 overflow-hidden rounded-2xl ring-1 ring-line sm:mx-5">
                <EmailFrame srcDoc={prepared.srcDoc} title={`Email: ${email.subject}`} />
              </div>
            ) : (
              <div className="space-y-4 px-5 pt-5 text-[15px] leading-7 whitespace-pre-line sm:px-7">
                {email.body.map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
            )}

            {email.attachments.length > 0 && (
              <ul className="flex shrink-0 flex-wrap gap-2 px-5 pt-4 sm:px-7">
                {email.attachments.map((file) => (
                  <li
                    key={file.name}
                    className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-[13px] ring-1 ring-line"
                  >
                    <FileText size={15} className="text-ink-3" />
                    <span className="font-medium">{file.name}</span>
                    <span className="text-ink-3">{file.size}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="h-4 shrink-0" />
          </div>

          <footer className="pb-safe flex gap-2 border-t border-line px-3 pt-3 sm:px-7">
            {ACTION_ORDER.map((action) => {
              const meta = ACTIONS[action]
              const Icon = meta.icon
              return (
                <button
                  key={action}
                  type="button"
                  onClick={() => onAction(action)}
                  className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-line text-sm font-semibold hover:bg-surface-2"
                  style={{ color: meta.color }}
                >
                  <Icon size={17} strokeWidth={2.2} />
                  {meta.label}
                </button>
              )
            })}
          </footer>
        </>
      )}
    </Sheet>
  )
}
