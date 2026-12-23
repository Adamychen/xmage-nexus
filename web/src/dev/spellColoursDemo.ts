import { spawnProjectile } from '../board/projectileFx'
import type { ManaColor } from '../board/impactFx'

let chosen = 'R'

export function castSpellColour(identity: string): void {
  chosen = identity
  const from = document.querySelector<HTMLElement>('[data-fx-from]')
  const to = document.querySelector<HTMLElement>('[data-fx-to]')
  if (!from || !to) return
  const colors = identity === 'C' ? [] : ([...identity.toLowerCase()] as ManaColor[])
  spawnProjectile(from.getBoundingClientRect(), () => to.getBoundingClientRect(), colors)
}

export function replaySpellColours(): void {
  castSpellColour(chosen)
}
