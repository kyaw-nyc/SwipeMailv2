import type { ReactNode } from 'react'
import { History, LogOut, Moon, Sun } from 'lucide-react'
import type { Theme } from '../hooks/useTheme'
import type { User } from '../lib/types'
import { Avatar } from './Avatar'

interface TopBarProps {
  theme: Theme
  /** Null in the demo. */
  user: User | null
  historyCount: number
  onToggleTheme: () => void
  onOpenHistory: () => void
  onSignOut: () => void
}

export function TopBar({ theme, user, historyCount, onToggleTheme, onOpenHistory, onSignOut }: TopBarProps) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 px-4 sm:px-6">
      <Logo />
      <span className="text-[17px] font-semibold tracking-tight">SwipeMail</span>
      {!user && (
        <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink-2 ring-1 ring-line">
          Demo
        </span>
      )}

      <div className="ml-auto flex items-center gap-1">
        <IconButton label={`Swiped this session: ${historyCount}`} onClick={onOpenHistory}>
          <History size={19} />
          {historyCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-ink px-1 text-[10px] font-semibold text-bg tabular-nums">
              {historyCount}
            </span>
          )}
        </IconButton>
        <IconButton
          label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={onToggleTheme}
        >
          {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
        </IconButton>
        <IconButton label={user ? `Sign out ${user.email}` : 'Exit demo'} onClick={onSignOut}>
          <LogOut size={18} />
        </IconButton>
        {user && (
          <span className="ml-1" title={user.email}>
            {user.picture ? (
              <img
                src={user.picture}
                alt=""
                referrerPolicy="no-referrer"
                className="size-8 rounded-full object-cover ring-1 ring-line"
              />
            ) : (
              <Avatar name={user.name} size="sm" />
            )}
          </span>
        )}
      </div>
    </header>
  )
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="relative grid size-10 place-items-center rounded-full text-ink-2 hover:bg-line hover:text-ink"
    >
      {children}
    </button>
  )
}

export function Logo({ className = 'size-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="9" className="fill-ink" />
      <rect x="8" y="11" width="16" height="13" rx="3" className="fill-bg/35" transform="rotate(-10 16 18)" />
      <rect x="8" y="9" width="16" height="13" rx="3" className="fill-bg" />
    </svg>
  )
}
