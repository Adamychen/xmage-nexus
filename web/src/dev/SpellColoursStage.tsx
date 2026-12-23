import { useEffect, useState } from 'react'
import { ALL_IDENTITIES } from '../fx/spellIdentity'
import VfxCanvas from '../fx/VfxCanvas'
import ChipButton from '../ui/ChipButton'
import { castSpellColour } from './spellColoursDemo'

const NAMES: Record<string, string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' }
const PLAY_ALL_MS = 1500

function nameOf(identity: string): string {
  if (identity === 'C') return 'Colourless'
  return identity.length === 1 ? NAMES[identity]! : identity
}

export default function SpellColoursStage() {
  const [current, setCurrent] = useState('R')
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    if (!playing) return
    let next = 0
    const cast = () => {
      const identity = ALL_IDENTITIES[next++]
      if (!identity) {
        setPlaying(false)
        return
      }
      setCurrent(identity)
      castSpellColour(identity)
    }
    cast()
    const id = setInterval(cast, PLAY_ALL_MS)
    return () => clearInterval(id)
  }, [playing])

  const choose = (identity: string) => {
    setPlaying(false)
    setCurrent(identity)
    castSpellColour(identity)
  }

  return (
    <div className="spell-colours" data-spell-colours={current}>
      <div className="spell-colours-bar" role="group" aria-label="Colour identity">
        <ChipButton active={playing} onClick={() => setPlaying((on) => !on)}>
          Play all
        </ChipButton>
        {ALL_IDENTITIES.map((identity) => (
          <ChipButton key={identity} active={identity === current} onClick={() => choose(identity)} data-identity={identity}>
            {nameOf(identity)}
          </ChipButton>
        ))}
      </div>
      <img className="spell-colours-card spell-colours-card--source" src="/showcase/sol-ring.jpg" alt="Spell" data-fx-from="" />
      <img className="spell-colours-card spell-colours-card--target" src="/showcase/tarmogoyf.jpg" alt="Target" data-fx-to="" />
      <VfxCanvas />
    </div>
  )
}
