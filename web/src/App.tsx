import { useMemo, useState } from 'react'
import { MotionConfig } from 'motion/react'
import { SignIn } from './components/SignIn'
import { useSession } from './hooks/useSession'
import { useTheme } from './hooks/useTheme'
import { demoSource, gmailSource } from './lib/source'
import { Triage } from './Triage'

export default function App() {
  const { auth, startDemo, expire, signOut } = useSession()
  const { theme, toggle: toggleTheme } = useTheme()

  // Bumping this deals a brand new demo inbox (and a fresh triage session with it).
  const [demoRound, setDemoRound] = useState(0)

  const mode = auth.status === 'signed-in' ? 'gmail' : auth.status === 'demo' ? 'demo' : null
  const source = useMemo(
    () => (mode === 'gmail' ? gmailSource() : mode === 'demo' ? demoSource() : null),
    // demoRound is deliberate: a new round needs a new source.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, demoRound],
  )

  let screen = null
  if (auth.status === 'signed-out') {
    screen = (
      <SignIn
        theme={theme}
        message={auth.message}
        apiDown={auth.apiDown}
        onToggleTheme={toggleTheme}
        onDemo={startDemo}
      />
    )
  } else if (source) {
    screen = (
      <Triage
        key={`${source.kind}-${demoRound}`}
        source={source}
        user={auth.status === 'signed-in' ? auth.user : null}
        theme={theme}
        onToggleTheme={toggleTheme}
        onExit={signOut}
        onSignedOut={expire}
        onRestartDemo={() => setDemoRound((round) => round + 1)}
      />
    )
  }
  // While the session check is in flight, render nothing rather than flash the sign-in page.

  return <MotionConfig reducedMotion="user">{screen}</MotionConfig>
}
