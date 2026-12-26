import type { CSSProperties } from 'react'
import { hueFor, initials } from '../lib/format'

const SIZES = {
  sm: 'size-8 text-[11px]',
  md: 'size-11 text-sm',
}

export function Avatar({ name, size = 'md' }: { name: string; size?: keyof typeof SIZES }) {
  return (
    <div
      aria-hidden
      className={`avatar-tint grid shrink-0 place-items-center rounded-full font-semibold ${SIZES[size]}`}
      style={{ '--h': hueFor(name) } as CSSProperties}
    >
      {initials(name)}
    </div>
  )
}
