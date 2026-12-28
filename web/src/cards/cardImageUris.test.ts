import { describe, expect, it } from 'vitest'
import { artCropUrl, cardArtUrl, cardImageMeta, cardImageUrl, largeImageUrl } from './cardImageUris'

const jpg = (id: string) => ({
  small: `https://cards.scryfall.io/small/front/a/b/${id}.jpg?1`,
  normal: `https://cards.scryfall.io/normal/front/a/b/${id}.jpg?1`,
  art_crop: `https://cards.scryfall.io/art_crop/front/a/b/${id}.jpg?1`,
})
const both = (id: string) => ({
  ...jpg(id),
  grid: `https://cards.scryfall.io/grid/front/a/b/${id}.webp?1`,
  art: `https://cards.scryfall.io/art/front/a/b/${id}.webp?1`,
})

describe('card images in WEBP', () => {
  it('CRD-14: takes the WEBP address of the card and of its art', () => {
    expect(cardImageUrl(both('x'))).toBe('https://cards.scryfall.io/grid/front/a/b/x.webp?1')
    expect(cardArtUrl(both('x'))).toBe('https://cards.scryfall.io/art/front/a/b/x.webp?1')
  })

  it('CRD-14: falls back to the JPG address when there is no WEBP one', () => {
    expect(cardImageUrl(jpg('x'))).toBe('https://cards.scryfall.io/normal/front/a/b/x.jpg?1')
    expect(cardArtUrl(jpg('x'))).toBe('https://cards.scryfall.io/art_crop/front/a/b/x.jpg?1')
    expect(cardImageUrl({ small: 's' })).toBe('s')
    expect(cardImageUrl(undefined)).toBeNull()
    expect(cardArtUrl({})).toBeNull()
  })

  it('CRD-14: reads both faces of a double-faced card, each in its own format', () => {
    expect(cardImageMeta({ card_faces: [{ image_uris: both('front') }, { image_uris: jpg('back') }] })).toEqual({
      artCropUrl: 'https://cards.scryfall.io/art/front/a/b/front.webp?1',
      imageUrl: 'https://cards.scryfall.io/grid/front/a/b/front.webp?1',
      backImageUrl: 'https://cards.scryfall.io/normal/front/a/b/back.jpg?1',
    })
    expect(cardImageMeta({ image_uris: both('x') }).backImageUrl).toBeNull()
    expect(cardImageMeta({})).toEqual({ artCropUrl: null, imageUrl: null, backImageUrl: null })
  })

  it('CRD-14: derives the art crop in the format of the image it starts from', () => {
    expect(artCropUrl('https://cards.scryfall.io/grid/front/6/d/6da0.webp?1562')).toBe('https://cards.scryfall.io/art/front/6/d/6da0.webp?1562')
    expect(artCropUrl('https://cards.scryfall.io/normal/front/6/d/6da0.jpg?1562')).toBe('https://cards.scryfall.io/art_crop/front/6/d/6da0.jpg?1562')
    expect(artCropUrl('https://cards.scryfall.io/small/back/a/b/ab.jpg')).toBe('https://cards.scryfall.io/art_crop/back/a/b/ab.jpg')
  })

  it('CRD-14: returns no art crop for images it cannot crop', () => {
    expect(artCropUrl('https://img.test/art.jpg')).toBeNull()
    expect(artCropUrl('https://cards.scryfall.io/png/front/a/b/ab.png')).toBeNull()
    expect(artCropUrl(null)).toBeNull()
  })

  it('CRD-14: derives the large size in the format of the image it starts from', () => {
    expect(largeImageUrl('https://cards.scryfall.io/grid/front/a/b/c.webp?1')).toBe('https://cards.scryfall.io/display/front/a/b/c.webp?1')
    expect(largeImageUrl('https://cards.scryfall.io/normal/front/a/b/c.jpg?1')).toBe('https://cards.scryfall.io/large/front/a/b/c.jpg?1')
    expect(largeImageUrl('https://cards.scryfall.io/small/front/a/b/c.jpg')).toBe('https://cards.scryfall.io/large/front/a/b/c.jpg')
  })

  it('CRD-14: leaves the size of any other image alone', () => {
    expect(largeImageUrl('https://cards.scryfall.io/art_crop/front/a/b/c.jpg')).toBe('https://cards.scryfall.io/art_crop/front/a/b/c.jpg')
    expect(largeImageUrl('data:image/png;base64,AA/small/AA')).toBe('data:image/png;base64,AA/small/AA')
    expect(largeImageUrl(null)).toBeNull()
  })
})
