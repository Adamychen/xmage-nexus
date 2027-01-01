/** Scryfall's image addresses of one face: `grid` and `art` are the WEBP twins of `normal` and `art_crop`. */
export interface ScryfallImageUris {
  grid?: string
  art?: string
  small?: string
  normal?: string
  art_crop?: string
}

interface CardWithImages {
  image_uris?: ScryfallImageUris
  card_faces?: { image_uris?: ScryfallImageUris }[]
}

/**
 * CRD-25: Scryfall knows the card in this language but has no picture of it, and sends the English one
 * with a "Localized Image Not Available" band across it, or a blank.
 */
export function lacksOwnPicture(card: { lang?: string; image_status?: string } | null | undefined): boolean {
  return !!card?.lang && card.lang !== 'en' && (card.image_status === 'placeholder' || card.image_status === 'missing')
}

/** CRD-14: the whole card at 488×680, in WEBP when Scryfall has it. */
export function cardImageUrl(uris: ScryfallImageUris | undefined): string | null {
  return uris?.grid ?? uris?.normal ?? uris?.small ?? null
}

/** CRD-14: the illustration alone, in WEBP when Scryfall has it. */
export function cardArtUrl(uris: ScryfallImageUris | undefined): string | null {
  return uris?.art ?? uris?.art_crop ?? null
}

/** The three images a deck list keeps of a card. */
export function cardImageMeta(card: CardWithImages): { artCropUrl: string | null; imageUrl: string | null; backImageUrl: string | null } {
  const [front, back] = card.card_faces ?? []
  return {
    artCropUrl: cardArtUrl(card.image_uris) ?? cardArtUrl(front?.image_uris),
    imageUrl: cardImageUrl(card.image_uris) ?? cardImageUrl(front?.image_uris),
    backImageUrl: cardImageUrl(back?.image_uris),
  }
}

const SCRYFALL_IMAGE = /^(https:\/\/cards\.scryfall\.io\/)(small|normal|large|thumb|grid|display)\/(.+)$/

/** Another size of a Scryfall image in the format it already has: each format has its own folders. */
function resized(url: string | null | undefined, jpg: string, webp: string): string | null {
  const m = SCRYFALL_IMAGE.exec(url ?? '')
  if (!m) return null
  return `${m[1]}${/^(?:thumb|grid|display)$/.test(m[2]) ? webp : jpg}/${m[3]}`
}

/** Scryfall CDN art-crop URL for a card image URL, or null when it is not a Scryfall CDN image. */
export function artCropUrl(imageUrl: string | null | undefined): string | null {
  return resized(imageUrl, 'art_crop', 'art')
}

/** The 672×936 version of a Scryfall image, for full-size inspection; any other URL is returned as it is. */
export function largeImageUrl(url: string | null): string | null {
  return resized(url, 'large', 'display') ?? url
}
