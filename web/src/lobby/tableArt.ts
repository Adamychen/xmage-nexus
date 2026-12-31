import type { CardRef } from '../cards/scryfallCards'

/**
 * Decorative card art per format. The table view does not carry the creator's
 * deck, so the art is a fixed representative card for the XMage deck type
 * (`TableView.deckType`), not anything about the table itself. The printing is
 * fixed too, so the art of a format does not change with a new reprint.
 *
 * Order matters: the first matching rule wins, so commander variants (which also
 * contain "Freeform" or "Constructed") are checked before the generic formats.
 */
const FORMAT_ART: Array<{ match: RegExp; card: string; setCode?: string; cardNumber?: string }> = [
  { match: /commander|brawl|oathbreaker|tiny leaders|centurion|penny dreadful/i, card: 'Command Tower', setCode: 'CMR', cardNumber: '350' },
  { match: /momir/i, card: 'Momir Vig, Simic Visionary' },
  { match: /limited|draft|sealed|booster/i, card: 'Serra Angel', setCode: 'DOM', cardNumber: '33' },
  { match: /vintage|legacy|canadian highlander/i, card: 'Black Lotus', setCode: 'VMA', cardNumber: '4' },
  { match: /pauper/i, card: 'Lightning Bolt', setCode: 'M10', cardNumber: '146' },
  { match: /modern/i, card: 'Snapcaster Mage', setCode: 'ISD', cardNumber: '78' },
  { match: /pioneer|standard|historic/i, card: 'Sheoldred, the Apocalypse', setCode: 'DMU', cardNumber: '107' },
]

export function tableArtCard(deckType?: string | null): CardRef | null {
  if (!deckType) return null
  const rule = FORMAT_ART.find((r) => r.match.test(deckType))
  return rule ? { cardName: rule.card, setCode: rule.setCode, cardNumber: rule.cardNumber } : null
}
