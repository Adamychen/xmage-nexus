import type { CardView, PermanentView } from '../net/types'
import { hiddenFaceDownName } from '../cards/cardImages'
import { isRoom } from '../game/rooms'

export type InspectableCard = CardView | PermanentView

/** CRD-24: a flip card (Kamigawa) has one face with two halves on it, the flipped one printed upside down. */
export function isFlipCard(card: InspectableCard): boolean {
  return card.flipCard === true || (card as PermanentView).flipped === true
}

/**
 * CRD-26: the card a copy was before copying, which the server sends in `original` to its controller only.
 * On a token that was made as a copy, `original` is that same token on its front, so one with faces of its
 * own is no other card.
 */
export function cardBeforeCopy(card: InspectableCard | null | undefined): CardView | null {
  const { copy, original } = (card ?? {}) as PermanentView
  if (!card || !copy || !original || card.faceDown || original.name === card.name) return null
  if (card.isToken && (card.secondCardFace || isRoom(card) || isFlipCard(card))) return null
  return original as unknown as CardView
}

/** Whether there is another face to turn to. A Room carries a second name, that of the whole card, and has one face (BRD-83). */
export function hasOtherFace(card: InspectableCard | null | undefined): boolean {
  if (cardBeforeCopy(card)) return true
  if (!card || card.faceDown || isRoom(card)) return false
  // CRD-26: the second face of a card that is a copy is its own back, which the copy never shows.
  if ((card as PermanentView).copy && !card.isToken && !isFlipCard(card)) return false
  // A rival's flipped card carries its own name as the other one: the server keeps the unflipped half from you.
  if (isFlipCard(card) && card.alternateName === card.name) return false
  return !!card.secondCardFace || !!card.transformable || !!card.alternateName
}

/** The words of the engine for a card that turns over in play, printed on one of its two faces. */
const TURNS_OVER = /\b(?:transform(?:s|ed)?|convert|daybound|nightbound|craft with)\b/i

/**
 * BRD-86: whether the card says that it has another face. In play only the one that can turn over does: a
 * modal card stays on the face it was cast with, and a lone `alternateName` is the card a copy was before.
 */
export function showsFaceMark(card: InspectableCard): boolean {
  if (!card.secondCardFace || card.faceDown || isFlipCard(card)) return false
  const inPlay = (card as PermanentView).phasedIn !== undefined
  return !inPlay || [...(card.rules ?? []), ...(card.secondCardFace.rules ?? [])].some((rule) => TURNS_OVER.test(rule))
}

/** CRD-23: a transformed permanent is its back face, so turning it over shows the front. CRD-24: so is a flipped one its second half. */
export function isBackFaceShown(card: InspectableCard, turned: boolean): boolean {
  if (cardBeforeCopy(card)) return turned
  const { transformed, flipped } = card as PermanentView
  return (transformed === true || flipped === true) !== turned
}

/** CRD-24: whether the picture has to be turned for the half it shows to read straight. */
export function isUpsideDown(card: InspectableCard, turned: boolean): boolean {
  if (cardBeforeCopy(card)) return !turned && (card as PermanentView).flipped === true
  return isFlipCard(card) && isBackFaceShown(card, turned)
}

/** The other half of a flip card: whole when the server sends the printed card, or else only its name. */
function otherHalf(card: InspectableCard): InspectableCard {
  const { original, flipped } = card as PermanentView
  const front = { isFrontFace: true, isSecondCardFace: false }
  if (flipped && original?.flipCard === true) return { ...original, ...front } as unknown as InspectableCard
  return {
    ...card,
    ...front,
    name: card.alternateName ?? card.name,
    displayName: card.alternateName ?? card.name,
    power: undefined,
    toughness: undefined,
    rules: [],
  } as unknown as InspectableCard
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

  const before = showBackFace ? cardBeforeCopy(card) : null
  if (before) return { ...before, isFrontFace: true, isSecondCardFace: false } as unknown as InspectableCard

  if (showBackFace && isFlipCard(card)) return otherHalf(card)

  const face = isBackFaceShown(card, showBackFace) && !isFlipCard(card)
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
