import { useCallback, useEffect, useState } from 'react'
import { ActionBar } from './components/ActionBar'
import { CardStack } from './components/CardStack'
import { DoneScreen } from './components/DoneScreen'
import { HistorySheet } from './components/HistorySheet'
import { QueueBar } from './components/QueueBar'
import { Reader } from './components/Reader'
import { LoadError, LoadingCard, Notice } from './components/StageMessage'
import { TopBar } from './components/TopBar'
import type { Theme } from './hooks/useTheme'
import { useTriage } from './hooks/useTriage'
import { ACTIONS, ACTION_ORDER } from './lib/actions'
import type { MailSource } from './lib/source'
import type { SwipeAction, User } from './lib/types'

interface TriageProps {
  source: MailSource
  /** Null in the demo. */
  user: User | null
  theme: Theme
  onToggleTheme: () => void
  /** Sign out, or leave the demo. */
  onExit: () => void
  /** The server said the session is gone. */
  onSignedOut: () => void
  /** Demo only: deal a fresh fake inbox. */
  onRestartDemo: () => void
}

export function Triage({ source, user, theme, onToggleTheme, onExit, onSignedOut, onRestartDemo }: TriageProps) {
  const triage = useTriage(source, onSignedOut)

  const [intent, setIntent] = useState<SwipeAction | null>(null)
  const [readerOpen, setReaderOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)

  const { phase, queue, history, swipe: commitSwipe, undo: commitUndo } = triage
  const top = queue[0] ?? null
  const hasCards = phase === 'cards'
  const overlayOpen = readerOpen || historyOpen

  const swipe = useCallback(
    (action: SwipeAction) => {
      setIntent(null)
      setReaderOpen(false)
      navigator.vibrate?.(8)
      commitSwipe(action)
    },
    [commitSwipe],
  )

  const undo = useCallback(
    (id?: string) => {
      setIntent(null)
      commitUndo(id)
    },
    [commitUndo],
  )

  // Fetch the top card's formatted version ahead of time so opening it is instant.
  const topCard = hasCards ? top : null
  useEffect(() => {
    if (topCard) source.html(topCard).catch(() => undefined)
  }, [topCard, source])

  const closeReader = useCallback(() => setReaderOpen(false), [])
  const closeHistory = useCallback(() => setHistoryOpen(false), [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (overlayOpen || event.altKey) return
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return

      if (event.key.toLowerCase() === 'z' && !event.shiftKey) {
        event.preventDefault()
        undo()
        return
      }
      if (event.metaKey || event.ctrlKey || !hasCards) return

      const action = ACTION_ORDER.find((name) => ACTIONS[name].key === event.key)
      if (action) {
        event.preventDefault()
        swipe(action)
        return
      }
      // Space and Enter open the card, unless they are activating a focused control.
      if ((event.key === ' ' || event.key === 'Enter') && !target?.closest('button, a, [role="menu"]')) {
        event.preventDefault()
        setReaderOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [overlayOpen, hasCards, swipe, undo])

  const lastEntry = history[history.length - 1]
  const inLabel = triage.label !== null

  const continueAfterDone = () => {
    if (inLabel) triage.setLabel({ id: null, name: 'All unread' })
    else if (source.kind === 'demo') onRestartDemo()
    else triage.reload()
  }

  return (
    <div className="flex h-dvh flex-col">
      <TopBar
        theme={theme}
        user={user}
        historyCount={history.length}
        onToggleTheme={onToggleTheme}
        onOpenHistory={() => setHistoryOpen(true)}
        onSignOut={onExit}
      />

      <main className="flex min-h-0 flex-1 flex-col px-4 pt-2">
        <QueueBar
          labels={triage.labels}
          label={triage.label}
          done={triage.done}
          total={triage.total}
          totalCapped={triage.totalCapped}
          onLabel={triage.setLabel}
          onOpenMenu={triage.refreshLabels}
        />

        <div className="relative min-h-0 flex-1 py-4">
          {/* Always mounted so the last card can finish flying out before the done screen settles. */}
          <CardStack
            queue={queue}
            lastAction={triage.lastAction}
            restored={triage.restored}
            onSwipe={swipe}
            onIntent={setIntent}
            onOpen={() => setReaderOpen(true)}
          />
          {phase !== 'cards' && (
            <div className="absolute inset-0 overflow-y-auto py-4">
              {phase === 'loading' && <LoadingCard />}
              {phase === 'error' && <LoadError message={triage.error} onRetry={triage.reload} />}
              {phase === 'done' && (
                <DoneScreen
                  history={history}
                  startedAt={triage.startedAt}
                  labelName={inLabel ? triage.labelName : null}
                  isDemo={source.kind === 'demo'}
                  onContinue={continueAfterDone}
                  onReview={() => setHistoryOpen(true)}
                  onUndo={() => undo()}
                />
              )}
            </div>
          )}
        </div>
      </main>

      {hasCards && (
        <ActionBar
          intent={intent}
          canUndo={history.length > 0}
          onAction={swipe}
          onUndo={() => undo()}
          onOpen={() => setReaderOpen(true)}
        />
      )}

      <Reader email={readerOpen && hasCards ? top : null} source={source} onClose={closeReader} onAction={swipe} />
      <HistorySheet open={historyOpen} history={history} onClose={closeHistory} onUndo={(id) => undo(id)} />
      <Notice notice={triage.notice} onDismiss={triage.dismissNotice} />

      <p className="sr-only" aria-live="polite">
        {lastEntry ? `${ACTIONS[lastEntry.action].done}: ${lastEntry.email.subject}` : ''}
      </p>
    </div>
  )
}
