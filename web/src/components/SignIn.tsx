import { Moon, Sun } from 'lucide-react'
import type { Theme } from '../hooks/useTheme'
import { ACTIONS, ACTION_ORDER } from '../lib/actions'
import { api } from '../lib/api'
import { Logo } from './TopBar'

interface SignInProps {
  theme: Theme
  message: string | null
  /** The API did not answer, so Google sign-in cannot work right now. */
  apiDown: boolean
  onToggleTheme: () => void
  onDemo: () => void
}

const TILT = ['-rotate-6 -translate-x-[88px]', 'z-10 -translate-y-2.5', 'rotate-6 translate-x-[88px]']

export function SignIn({ theme, message, apiDown, onToggleTheme, onDemo }: SignInProps) {
  return (
    <div className="flex h-dvh flex-col overflow-y-auto">
      <header className="flex h-14 shrink-0 items-center gap-2 px-4 sm:px-6">
        <Logo />
        <span className="text-[17px] font-semibold tracking-tight">SwipeMail</span>
        <button
          type="button"
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={onToggleTheme}
          className="ml-auto grid size-10 place-items-center rounded-full text-ink-2 hover:bg-line hover:text-ink"
        >
          {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
        </button>
      </header>

      <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col items-center justify-center px-6 pb-10 text-center">
        {/* The three swipes, as a fanned hand of cards. */}
        <div aria-hidden className="relative mb-10 h-36 w-full">
          {ACTION_ORDER.map((action, index) => {
            const meta = ACTIONS[action]
            const Icon = meta.icon
            return (
              <div
                key={action}
                className={`absolute top-4 left-1/2 -ml-12 grid h-32 w-24 place-items-center rounded-2xl border border-line bg-surface shadow-card ${TILT[index]}`}
              >
                <div className="flex flex-col items-center gap-2" style={{ color: meta.color }}>
                  <Icon size={28} strokeWidth={2.1} />
                  <span className="text-[11px] font-semibold">{meta.label}</span>
                </div>
              </div>
            )
          })}
        </div>

        <h1 className="text-4xl leading-[1.1] font-semibold tracking-tight text-balance">
          Clear your inbox one swipe at a time
        </h1>
        <p className="mt-4 text-[17px] leading-relaxed text-ink-2">
          One unread email at a time. Archive it, mark it read or star it, and undo anything.
        </p>

        {message && (
          <p role="alert" className="mt-6 w-full rounded-2xl bg-surface px-4 py-3 text-sm text-ink ring-1 ring-line-strong">
            {message}
          </p>
        )}

        <div className="mt-8 flex w-full flex-col gap-2">
          <a
            href={api.loginUrl}
            className="grid h-12 place-items-center rounded-full bg-ink text-[15px] font-semibold text-bg hover:opacity-90"
          >
            Continue with Google
          </a>
          <button
            type="button"
            onClick={onDemo}
            className="h-12 rounded-full border border-line-strong text-[15px] font-semibold hover:bg-surface"
          >
            Try it with a demo inbox
          </button>
        </div>

        <p className="mt-6 text-[13px] leading-relaxed text-ink-3">
          {apiDown
            ? 'The SwipeMail server is not answering, so Google sign-in will not work until it is started. The demo works without it.'
            : 'SwipeMail can read and relabel your Gmail. It cannot send or permanently delete anything.'}
        </p>
      </main>
    </div>
  )
}
