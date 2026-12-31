import type { CardView } from '../net/types'
import { useCardImageUrl } from '../cards/useCardImageUrl'
import { useLocalizedCardName } from '../cards/cardLocalization'
import RenderedCard from '../cards/rendered/RenderedCard'
import PlayedBack from './PlayedBack'
import { usePlayedFace } from './usePlayedFace'
import { artDebugOn, printedAs } from '../cards/artDebug'
import { cardKey } from '../cards/cardImages'

/** STK-1: the face of one object on the stack, drawn as the card it is; without a picture, FX-21. */
export function StackCardFace({ id, card, rendered }: { id: string; card: CardView; rendered: boolean }) {
  const imgUrl = useCardImageUrl(card)
  const { face, from, comingIn } = usePlayedFace(id, imgUrl !== null, !rendered)
  const owner = card.controllerId ?? card.sourceCard?.controllerId
  if (rendered) return <RenderedCard card={card} className="stack-thumb-img" />
  return (
    <div className="stack-thumb">
      {artDebugOn() && <span className="art-debug" data-art-where="stack">{cardKey(card) ?? 'none'} · {printedAs(card)}</span>}
      {from === 'text' && <RenderedCard card={card} className="stack-thumb-img played-under" />}
      {face === 'text' && <RenderedCard key="text" card={card} className={`stack-thumb-img${comingIn}`} />}
      {face === 'picture' && imgUrl && (
        /* The whole card, not a crop of its art: the one in front is the one you read, and its
           own printed title is the name, so nothing above it repeats that name. */
        <img src={imgUrl} alt="" className={`stack-thumb-img${comingIn}`} draggable={false} />
      )}
      {(face === 'back' || from === 'back') && <PlayedBack playerId={owner} leaving={face !== 'back'} />}
    </div>
  )
}

export function StackEntryCardName({ card }: { card: CardView }) {
  const { displayName, originalName } = useLocalizedCardName(card)
  const isTranslated = displayName !== originalName

  return (
    <span
      className="stack-tl-name"
      title={isTranslated ? `${originalName} (${displayName})` : undefined}
    >
      {displayName}
    </span>
  )
}
