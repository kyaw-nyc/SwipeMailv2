import { useCallback, useState } from 'react'

/** A small preference kept in localStorage, limited to a known set of values. */
export function useStoredChoice<T extends string>(key: string, options: readonly T[], fallback: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key) as T | null
      return stored && options.includes(stored) ? stored : fallback
    } catch {
      return fallback
    }
  })

  const choose = useCallback(
    (next: T) => {
      setValue(next)
      try {
        localStorage.setItem(key, next)
      } catch {
        // Private browsing: the choice just lasts for this visit.
      }
    },
    [key],
  )

  return [value, choose] as const
}
