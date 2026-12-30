import type { CardView, PermanentView } from '../net/types'
import { hiddenFaceDownName } from '../cards/cardImages'
import { isRoom } from '../game/rooms'

export type InspectableCard = CardView | PermanentView

/** Whether there is another face to turn to. A Room carries a second name, that of the whole card, and has one face (BRD-83). */
export function hasOtherFace(card: InspectableCard | null | undefined): boolean {
  if (!card || card.faceDown || isRoom(card)) return false
  return !!card.secondCardFace || !!card.transformable || !!card.alternateName
}

/** CRD-23: a transformed permanent is its back face, so turning it over shows the front. */
export function isBackFaceShown(card: InspectableCard, turned: boolean): boolean {
  return ((card as PermanentView).transformed === true) !== turned
}

/** The face the card shows, or with `showBackFace` the other one, which the server sends in `secondCardFace`. */
export function activeCardFace(card: InspectableCard, showBackFace: boolean): InspectableCard {
  const hiddenName = hiddenFaceDownName(card as CardView)
  if (hiddenName) {
    return {
      ...card,
      name: hiddenName,
      displayName: hiddenName,
      faceDown: false,
      isToken: false,
      expansionSetCode: '',
      cardNumber: '0',
      imageFileName: '',
      imageNumber: 0,
    } as unknown as InspectableCard
  }

  const face = isBackFaceShown(card, showBackFace)
    ? { isSecondCardFace: true }
    : { isFrontFace: true, isSecondCardFace: false }

  if (!showBackFace) return { ...card, ...face } as unknown as InspectableCard
  if (card.secondCardFace) {
    return {
      ...card.secondCardFace,
      ...face,
      expansionSetCode: card.secondCardFace.expansionSetCode || card.expansionSetCode,
      cardNumber: card.secondCardFace.cardNumber || card.cardNumber,
    } as unknown as InspectableCard
  }
  if (card.alternateName) {
    return {
      ...card,
      ...face,
      name: card.alternateName,
      displayName: card.alternateName,
    } as unknown as InspectableCard
  }
  return { ...card, ...face } as unknown as InspectableCard
}
