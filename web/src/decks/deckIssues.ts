import { validateDeck, validateDeckFormat } from '../net/commands'
import { prepareDeckForXMage } from './deckNormalize'
import { noteUnimplemented } from './xmageCatalog'
import type { DeckFormatValidationResult, DeckMismatchCard, DeckMissingCard, DeckValidationResult } from '../net/types'
import type { DeckFormat } from './types'

/** Cualquier mazo {name, cards, sideboard} con entradas DeckCard. */
export interface DeckLike {
  name: string
  cards: { cardName: string; setCode: string; cardNumber: string; amount: number }[]
  sideboard: { cardName: string; setCode: string; cardNumber: string; amount: number }[]
  commanders?: { cardName: string; setCode: string; cardNumber: string; amount: number }[]
  commanderCard?: { cardName: string; setCode: string; cardNumber: string; amount: number }
  partnerCard?: { cardName: string; setCode: string; cardNumber: string; amount: number }
}

/** Fold card names for comparison: collapses straight/curly apostrophes and whitespace. */
export function foldCardName(name: string): string {
  return (name ?? '').replace(/[’']/g, "'").trim().toLowerCase()
}

/** Synchronizes commanders array with commanderCard and partnerCard for XMage validation. */
export function syncCommandersForValidation<D extends DeckLike>(deck: D): D {
  if (!deck.commanderCard) return deck
  const commanders: { cardName: string; setCode: string; cardNumber: string; amount: number }[] = [deck.commanderCard]
  if (
    deck.partnerCard &&
    (deck.partnerCard.cardName !== deck.commanderCard.cardName ||
      deck.partnerCard.setCode !== deck.commanderCard.setCode ||
      deck.partnerCard.cardNumber !== deck.commanderCard.cardNumber)
  ) {
    commanders.push(deck.partnerCard)
  }
  return {
    ...deck,
    commanders,
  }
}

/**
 * Valida un mazo contra la BD de cartas del proxy (misma release y semántica
 * que el servidor XMage objetivo). Devuelve null si el proxy no pudo validar
 * (sin conexión o BD de cartas no disponible) — la validación es advisory.
 */
export async function fetchDeckIssues(deck: DeckLike, format?: DeckFormat): Promise<DeckValidationResult | null> {
  try {
    const deckType = format ? xmageDeckTypeFor(format) ?? undefined : undefined
    const report = await validateDeck(prepareDeckForXMage(deck, deckType) as never)
    if (!report?.ready) return null
    const unknown = [
      ...report.missing.filter((c) => c.reason === 'UNIMPLEMENTED'),
      ...report.mismatches.filter((c) => c.suggestions?.length === 0),
    ]
    noteUnimplemented(unknown.map((c) => c.cardName))
    return report
  } catch (e) {
    console.warn('[deckIssues] validateDeck no disponible:', e instanceof Error ? e.message : e)
    return null
  }
}

/** Clave estable de una entrada de mazo (cardName|setCode|cardNumber). */
export function deckIssueKey(cardName: string, setCode: string, cardNumber: string): string {
  return `${(cardName ?? '').replace(/[’']/g, "'").trim()}|${(setCode ?? '').trim().toUpperCase()}|${(cardNumber ?? '').trim()}`
}

/** Formato web -> deckType de config.xml del servidor (null: sin validador en XMage). */
export function xmageDeckTypeFor(format: DeckFormat): string | null {
  switch (format) {
    case 'Standard': return 'Constructed - Standard'
    case 'Modern': return 'Constructed - Modern'
    case 'Pioneer': return 'Constructed - Pioneer'
    case 'Legacy': return 'Constructed - Legacy'
    case 'Vintage': return 'Constructed - Vintage'
    case 'Pauper': return 'Constructed - Pauper'
    case 'Historic': return 'Constructed - Historic'
    case 'Freeform': return 'Constructed - Freeform'
    case 'Commander': return 'Variant Magic - Commander'
    case 'FreeformCommander': return 'Variant Magic - Freeform Commander'
    case 'Brawl': return 'Variant Magic - Brawl'
    case 'Oathbreaker': return 'Variant Magic - Oathbreaker'
    case 'PennyDreadfulCommander': return 'Variant Magic - Penny Dreadful Commander'
    case 'EuropeanHighlander': return 'Constructed - European Highlander'
    case 'CanadianHighlander': return 'Constructed - Canadian Highlander'
    default: return null // Timeless y demás sin equivalente en XMage
  }
}

/**
 * Valida el mazo con el DeckValidator OFICIAL de XMage (misma release que el
 * servidor objetivo): tamaños, bans, comandante/partner, identidad de color.
 * El payload pasa por prepareDeckForXMage, así que el validador ve EXACTAMENTE
 * lo que se enviaría al crear/unirse a una mesa (comandantes en `commanders`,
 * no en el main). Devuelve null si el proxy no pudo validar (sin conexión, BD
 * no disponible o formato sin validador) — advisory, nunca bloqueante.
 */
export async function fetchFormatIssues(deck: DeckLike, format: DeckFormat): Promise<DeckFormatValidationResult | null> {
  try {
    const deckType = xmageDeckTypeFor(format)
    if (!deckType) return null
    const report = await validateDeckFormat(prepareDeckForXMage(deck, deckType), deckType)
    return report && report.ready && report.supported ? report : null
  } catch (e) {
    console.warn('[deckIssues] validateDeckFormat no disponible:', e instanceof Error ? e.message : e)
    return null
  }
}

/** Set de claves con problemas (rechazadas o cargadas como otra carta). */
export function issueKeysFromReport(report: DeckValidationResult): Set<string> {
  const keys = new Set<string>()
  for (const c of [...report.missing, ...report.mismatches]) {
    for (const p of issuePrintings(c)) keys.add(deckIssueKey(p.cardName, p.setCode, p.cardNumber))
  }
  return keys
}

export interface DeckPrinting {
  cardName: string
  setCode: string
  cardNumber: string
}

type DeckIssue = DeckMissingCard | DeckMismatchCard

/**
 * Every deck printing a report entry stands for: the (normalized) printing the
 * proxy validated plus the raw printings the client actually stored.
 */
export function issuePrintings(issue: DeckIssue): DeckPrinting[] {
  const out: DeckPrinting[] = [{ cardName: issue.cardName, setCode: issue.setCode, cardNumber: issue.cardNumber }]
  for (const s of issue.sources ?? []) {
    if (out.some((p) => p.setCode === s.setCode && p.cardNumber === s.cardNumber)) continue
    out.push({ cardName: issue.cardName, setCode: s.setCode, cardNumber: s.cardNumber })
  }
  return out
}

export interface DeckFix {
  from: DeckPrinting
  to: DeckPrinting
}

/** Fixes that move every deck printing behind `issue` to `to`. */
export function fixesForIssue(issue: DeckIssue, to: DeckPrinting): DeckFix[] {
  const target = { cardName: to.cardName, setCode: to.setCode, cardNumber: to.cardNumber }
  return issuePrintings(issue).map((from) => ({ from, to: target }))
}

/** Checks if two card printings refer to the same printing (case/apostrophe-insensitive). */
export function isSamePrinting(a: DeckPrinting, b: DeckPrinting): boolean {
  return (
    foldCardName(a.cardName) === foldCardName(b.cardName) &&
    a.setCode.trim().toUpperCase() === b.setCode.trim().toUpperCase() &&
    a.cardNumber.trim().toLowerCase() === b.cardNumber.trim().toLowerCase()
  )
}

/** Reemplaza la impresión `from` por `to` en main, sideboard, commanders y comandante designado. */
export function applySuggestion<D extends { cards: DeckPrinting[]; sideboard: DeckPrinting[] }>(
  deck: D,
  from: DeckPrinting,
  to: DeckPrinting,
): D {
  const samePrinting = (c: DeckPrinting) => isSamePrinting(c, from)
  const swap = (cards: DeckPrinting[]) =>
    cards.map((c) =>
      samePrinting(c)
        ? { ...c, cardName: to.cardName, setCode: to.setCode, cardNumber: to.cardNumber }
        : c,
    )
  const next: D = { ...deck, cards: swap(deck.cards), sideboard: swap(deck.sideboard) }
  if (Array.isArray((deck as Record<string, unknown>).commanders)) {
    ;(next as Record<string, unknown>).commanders = swap(
      (deck as Record<string, unknown>).commanders as DeckPrinting[],
    )
  }
  for (const field of ['commanderCard', 'partnerCard', 'coverCard'] as const) {
    const cur = (next as Record<string, unknown>)[field] as DeckPrinting | undefined | null
    if (cur && samePrinting(cur)) {
      ;(next as Record<string, unknown>)[field] = {
        ...cur,
        cardName: to.cardName,
        setCode: to.setCode,
        cardNumber: to.cardNumber,
      }
    }
  }
  return next
}

/** Applies every `from → to` replacement in order (one-click auto-resolve). */
export function applySuggestions<D extends { cards: DeckPrinting[]; sideboard: DeckPrinting[] }>(
  deck: D,
  fixes: DeckFix[],
): D {
  return fixes.reduce((acc, f) => applySuggestion(acc, f.from, f.to), deck)
}

/** First suggestion of every flagged card that has one (missing + mismatches). */
export function autoResolveFixes(report: DeckValidationResult): DeckFix[] {
  return [...report.missing, ...report.mismatches].flatMap((c) => {
    const s = c.suggestions?.[0]
    return s ? fixesForIssue(c, s) : []
  })
}

/** Whether the report may be about names XMage does not know, which can be alternate names (DCK-35). */
export function hasUnknownNames(report: DeckValidationResult): boolean {
  return report.mismatches.length > 0 || report.missing.some((c) => c.reason === 'UNIMPLEMENTED')
}

/** Índice de la entrada con ese nombre marcada como problemática por el servidor (-1 si no hay). */
export function findFlaggedSameName(
  cards: DeckPrinting[],
  flaggedKeys: Set<string>,
  cardName: string,
): number {
  return cards.findIndex(
    (c) =>
      foldCardName(c.cardName) === foldCardName(cardName) &&
      flaggedKeys.has(deckIssueKey(c.cardName, c.setCode, c.cardNumber)),
  )
}
