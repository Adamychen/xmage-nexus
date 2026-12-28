import type { Deck, DeckCard } from '../lobby/decks'
import { t } from '../i18n'
import { normalizeBasicLandName } from './deckUtils'
import { normalizeDeckCard } from './deckNormalize'
import { deckCardKey } from './deckCardOps'
import { normalizeStackPiles, reconcileCopies, type DeckPile, type DeckStackPiles, type PileCopies, type StoredStackPiles } from './stackPiles'

const DCK_LINE = /^(SB:\s*)?(\d+)\s*\[([^:\]]+):([^\]]+)\]\s*(.+?)\s*$/
const NAME_RE = /^NAME:\s*(.*)\s*$/
const AUTHOR_RE = /^AUTHOR:\s*(.*)\s*$/
const LAYOUT_RE = /^LAYOUT\s+(MAIN|SIDEBOARD):/
const LAYOUT_LINE_RE = /^LAYOUT\s+(\w+):\((\d+),(\d+)\)([^|]+)\|(.*)$/
const LAYOUT_STACK_RE = /\(([^)]*)\)/g
const LAYOUT_ENTRY_RE = /\[(\w+[^:]*\w*):(\w+[\w*+]*)]/g
const MAX_COPIES = 100

/** Copies on a line: unreadable is 1, 0 or less drops the line (0), above MAX_COPIES is capped. */
function copiesOf(n: number): number {
  if (Number.isNaN(n)) return 1
  return Math.min(MAX_COPIES, Math.max(0, Math.trunc(n)))
}

export function parseDck(text: string, fallbackName = t('decks', 'import_placeholder')): Deck | null {
  const lines = text.split(/\r?\n/)
  let name: string | null = null
  const cards: DeckCard[] = []
  const sideboard: DeckCard[] = []
  const commanders: DeckCard[] = []
  let inCommander = false
  let mainStacks: string | null = null

  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    if (line.startsWith('#')) continue
    if (LAYOUT_RE.test(line)) {
      inCommander = false
      const layout = line.match(LAYOUT_LINE_RE)
      if (layout && layout[1] === 'MAIN' && layout[4].trim().startsWith('(NONE') && mainStacks === null) mainStacks = layout[5]
      continue
    }
    const nameMatch = line.match(NAME_RE)
    if (nameMatch) {
      name = nameMatch[1].trim() || null
      continue
    }
    if (AUTHOR_RE.test(line)) continue
    const sectionMatch = line.match(/^\[(COMMANDER|COMPANION|MAIN|SIDEBOARD)\]/i)
    if (sectionMatch) {
      inCommander = sectionMatch[1].toUpperCase() === 'COMMANDER'
      continue
    }
    if (/^\[.*\]$/.test(line)) { inCommander = false; continue }

    const m = line.match(DCK_LINE)
    if (m) {
      const isSideboard = !!m[1]
      const amount = copiesOf(parseInt(m[2], 10))
      const setCode = m[3].trim()
      const cardNumber = m[4].trim()
      const rawName = m[5].trim()
      if (!rawName || !amount) continue
      const cardName = normalizeBasicLandName(rawName) || rawName
      const entry = normalizeDeckCard({ cardName, setCode, cardNumber, amount })
      if (isSideboard) { sideboard.push(entry); continue }
      cards.push(entry)
      if (inCommander) commanders.push(entry)
      continue
    }
  }

  if (cards.length === 0 && sideboard.length === 0) return null
  const deck: Deck = {
    name: name || fallbackName,
    cards,
    sideboard,
  }
  if (commanders.length > 0) deck.commanders = commanders
  const piles = mainStacks === null ? null : pilesFromLayout(mainStacks, cards)
  if (piles) deck.stackPiles = piles
  return deck
}

function pilesFromLayout(stacks: string, cards: DeckCard[]): DeckStackPiles | null {
  const piles: DeckPile[] = []
  const assign: Record<string, PileCopies> = {}
  for (const stack of stacks.matchAll(LAYOUT_STACK_RE)) {
    const id = `p${piles.length + 1}`
    let holdsCard = false
    for (const entry of stack[1].matchAll(LAYOUT_ENTRY_RE)) {
      const setCode = entry[1].toUpperCase()
      const cardNumber = entry[2].toUpperCase()
      const match = cards.find((c) => c.setCode.toUpperCase() === setCode && c.cardNumber.toUpperCase() === cardNumber)
      if (!match) continue
      const key = deckCardKey(match)
      assign[key] = { ...assign[key], [id]: (assign[key]?.[id] ?? 0) + 1 }
      holdsCard = true
    }
    if (holdsCard) piles.push({ id, label: t('decks', 'pile_default_name', { n: String(piles.length + 1) }) })
  }
  return piles.length > 0 ? { piles, assign } : null
}

export function parseAnyDeck(text: string, fallbackName = t('decks', 'import_placeholder')): Deck | null {
  if (/(^|\n)\s*------\s*\S+\s*------/.test(text) && /-->\s*.+/.test(text)) {
    const draft = parseDraftLog(text, fallbackName)
    if (draft) return draft
  }
  if (/^\s*\{/.test(text) && /"mainBoard"/.test(text)) {
    const json = parseMtgjson(text, fallbackName)
    if (json) return json
  }
  if (/<Cards\s[^>]*Name="/i.test(text)) {
    const dek = parseDekXml(text, fallbackName)
    if (dek) return dek
  }
  if (/<cockatrice_deck[\s>]/i.test(text)) {
    const cod = parseCodXml(text, fallbackName)
    if (cod) return cod
  }
  if (/<deck[\s>]/i.test(text) && /<section[^>]*name="/i.test(text)) {
    const o8d = parseO8dXml(text, fallbackName)
    if (o8d) return o8d
  }
  if (/^\s*NAME:/m.test(text) || /\[.*:.*\].*\n/.test(text) && /SB:/.test(text)) {
    const dck = parseDck(text, fallbackName)
    if (dck) return dck
  }
  if (/\[.*:.*\]/.test(text)) {
    const dck = parseDck(text, fallbackName)
    if (dck) return dck
  }
  return parseArenaLike(text, fallbackName)
}

/**
 * Import MTGO .dek (XML de una línea por carta, paridad con DekDeckImporter):
 * `<Cards CatID="..." Quantity="N" Sideboard="true|false" Name="..." />`.
 * Sin impresión conocida: setCode/vacío y el meta se resuelve por nombre.
 */
export function parseDekXml(text: string, fallbackName = t('decks', 'import_placeholder')): Deck | null {
  const cards: DeckCard[] = []
  const sideboard: DeckCard[] = []
  const attr = (line: string, name: string): string | null => {
    const m = line.match(new RegExp(`${name}="([^"]*)"`, 'i'))
    return m ? m[1] : null
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line.includes('<Cards ')) continue
    const amount = copiesOf(parseInt(attr(line, 'Quantity') ?? '1', 10))
    let name = attr(line, 'Name') ?? ''
    if (!name || !amount) continue
    if (!name.includes('//') && name.includes('/')) name = name.replace('/', ' // ')
    const cardName = normalizeBasicLandName(name) || name
    const entry = normalizeDeckCard({ cardName, setCode: '', cardNumber: '', amount })
    if ((attr(line, 'Sideboard') ?? '').toLowerCase() === 'true') sideboard.push(entry)
    else cards.push(entry)
  }
  if (cards.length === 0 && sideboard.length === 0) return null
  return { name: fallbackName, cards, sideboard }
}

function parseXmlDoc(text: string): Document | null {
  try {
    const doc = new DOMParser().parseFromString(text, 'text/xml')
    if (doc.getElementsByTagName('parsererror').length > 0) return null
    return doc
  } catch {
    return null
  }
}

/**
 * Import Cockatrice .cod (paridad con CodDeckImporter): zonas main/side con
 * `<card number="N" name="..." />` + `<deckname>`.
 */
export function parseCodXml(text: string, fallbackName = t('decks', 'import_placeholder')): Deck | null {
  const doc = parseXmlDoc(text)
  if (!doc) return null
  const readZone = (zoneName: string): DeckCard[] => {
    const out: DeckCard[] = []
    doc.querySelectorAll('cockatrice_deck > zone').forEach((zone) => {
      if ((zone.getAttribute('name') ?? '').toLowerCase() !== zoneName) return
      zone.querySelectorAll(':scope > card').forEach((node) => {
        const name = node.getAttribute('name')?.trim() ?? ''
        if (!name) return
        const qty = copiesOf(parseInt(node.getAttribute('number') ?? '1', 10))
        if (!qty) return
        const cardName = normalizeBasicLandName(name) || name
        out.push(normalizeDeckCard({ cardName, setCode: '', cardNumber: '', amount: qty }))
      })
    })
    return out
  }
  const cards = readZone('main')
  const sideboard = readZone('side')
  const commanders = readZone('commander')
  if (cards.length === 0 && sideboard.length === 0 && commanders.length === 0) return null
  const deckName = doc.querySelector('cockatrice_deck > deckname')?.textContent?.trim()
  const deck: Deck = { name: deckName || fallbackName, cards: [...commanders, ...cards], sideboard }
  if (commanders.length > 0) deck.commanders = commanders
  return deck
}

/**
 * Import OCTGN .o8d (paridad con O8dDeckImporter): secciones Main/Sideboard
 * con `<card qty="N">Nombre</card>`.
 */
export function parseO8dXml(text: string, fallbackName = t('decks', 'import_placeholder')): Deck | null {
  const doc = parseXmlDoc(text)
  if (!doc) return null
  const readSection = (sectionName: string): DeckCard[] => {
    const out: DeckCard[] = []
    doc.querySelectorAll('deck > section').forEach((section) => {
      if ((section.getAttribute('name') ?? '').toLowerCase() !== sectionName) return
      section.querySelectorAll(':scope > card').forEach((node) => {
        const name = node.textContent?.trim() ?? ''
        if (!name) return
        const qty = copiesOf(parseInt(node.getAttribute('qty') ?? '1', 10))
        if (!qty) return
        const cardName = normalizeBasicLandName(name) || name
        out.push(normalizeDeckCard({ cardName, setCode: '', cardNumber: '', amount: qty }))
      })
    })
    return out
  }
  const cards = readSection('main')
  const sideboard = readSection('sideboard')
  if (cards.length === 0 && sideboard.length === 0) return null
  return { name: fallbackName, cards, sideboard }
}

/**
 * Marcas explícitas de banquillo (paridad con DeckImporter.haveSideboardSection:
 * `SB:` y `//sideboard`). Si no hay ninguna, la primera línea vacía tras cartas
 * divide principal/banquillo (paridad con TxtDeckImporter.switchSideboardByEmptyLine,
 * formato MTGO). Se pre-escanea todo el texto, como el desktop.
 */
function hasExplicitSideboardMark(text: string): boolean {
  return /^SB:|^\/\/\s*sideboard|^\s*sideboard(\s*\(\d+\))?\s*$/im.test(text)
}

const BRACKET_SET_LINE = /^(\d+)x?\s+\[([^\]]+)\]\s*(.+?)\s*$/

/**
 * Import log de draft XMage (.draft, paridad con DraftLogImporter):
 * secciones `------ SET ------` + picks `--> Nombre` → principal.
 * Sin nombre en el log: se usa el fallback.
 */
export function parseDraftLog(text: string, fallbackName = t('decks', 'import_placeholder')): Deck | null {
  const SET_RE = /^------\s*(\S+)\s*------$/
  const PICK_RE = /^-->\s*(.+?)\s*$/
  let currentSet = ''
  const grouped = new Map<string, DeckCard>()
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const setMatch = line.match(SET_RE)
    if (setMatch) {
      currentSet = setMatch[1]
      continue
    }
    const pickMatch = line.match(PICK_RE)
    if (!pickMatch) continue
    const name = pickMatch[1]
    if (!name) continue
    const cardName = normalizeBasicLandName(name) || name
    const key = `${cardName}@@${currentSet}`
    const prev = grouped.get(key)
    if (prev) prev.amount += 1
    else grouped.set(key, normalizeDeckCard({ cardName, setCode: currentSet, cardNumber: '', amount: 1 }))
  }
  const cards = [...grouped.values()]
  if (cards.length === 0) return null
  return { name: fallbackName, cards, sideboard: [] }
}

interface MtgjsonBoardEntry {
  name?: string
  setCode?: string
  count?: number
}

/**
 * Import mtgjson (.json, paridad con MtgjsonDeckImporter):
 * `{data:{name,code,mainBoard,sideBoard,commander}}` con entradas
 * `{name,setCode,count}`. Commander → principal en cabeza (U7-6).
 */
export function parseMtgjson(text: string, fallbackName = t('decks', 'import_placeholder')): Deck | null {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return null
  }
  const raw = (json as { data?: unknown } | null)?.data
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  const defaultSet = typeof data.code === 'string' ? data.code : ''
  const readBoard = (board: unknown): DeckCard[] => {
    if (!Array.isArray(board)) return []
    const out: DeckCard[] = []
    for (const entry of board as MtgjsonBoardEntry[]) {
      if (!entry || typeof entry.name !== 'string' || !entry.name.trim()) continue
      const cardName = normalizeBasicLandName(entry.name.trim()) || entry.name.trim()
      const amount = copiesOf(Math.floor(entry.count ?? 1))
      if (!amount) continue
      out.push(normalizeDeckCard({ cardName, setCode: entry.setCode || defaultSet, cardNumber: '', amount }))
    }
    return out
  }
  const commander = readBoard(data.commander)
  const cards = [...commander, ...readBoard(data.mainBoard)]
  const sideboard = readBoard(data.sideBoard)
  if (cards.length === 0 && sideboard.length === 0) return null
  const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim() : fallbackName
  const deck: Deck = { name, cards, sideboard }
  if (commander.length > 0) deck.commanders = commander
  return deck
}

function parseArenaLike(text: string, fallbackName: string): Deck | null {
  const rawLines = text.split('\n')
  const cards: DeckCard[] = []
  const commanders: DeckCard[] = []
  const sideboard: DeckCard[] = []
  let isSideboard = false
  let inCommander = false
  let blankSwitchArmed = !hasExplicitSideboardMark(text)
  let cardsSeen = false

  const pushCard = (target: DeckCard[], amount: number, rawName: string, setCode: string, cardNumber: string) => {
    const cleaned = rawName
      .trim()
      .replace(/\s+#.*$/, '')
      .trim()
    const copies = copiesOf(amount)
    if (!copies || !cleaned || /^(creatures?|instants?|sorcer|enchant|artifacts?|lands?|planeswalkers?)$/i.test(cleaned)) return
    const cardName = normalizeBasicLandName(cleaned) || cleaned
    target.push(normalizeDeckCard({ cardName, setCode, cardNumber, amount: copies }))
    cardsSeen = true
  }

  const pushBracketOrArena = (target: DeckCard[], rest: string, defaultSet: string, defaultNumber: string) => {
    const b = rest.match(BRACKET_SET_LINE)
    if (b) {
      pushCard(target, parseInt(b[1], 10), b[3], b[2].trim() || defaultSet, defaultNumber)
      return
    }
    const m = rest.match(/^(\d+)x?\s+(.+?)(?:\s+\(([A-Za-z0-9_]+)\)\s+(\S+))?(?:\s+\*[A-Za-z]+\*)?\s*$/)
    if (m) {
      pushCard(target, parseInt(m[1], 10), m[2], m[3] || defaultSet, m[4] || defaultNumber)
      return
    }
    const dck = rest.match(/^(\d+)\s*\[([^:]+):([^\]]+)\]\s*(.+)$/)
    if (dck) {
      pushCard(target, parseInt(dck[1], 10), dck[4], dck[2].trim(), dck[3].trim())
    }
  }

  for (const raw of rawLines) {
    const line = raw.replace(/\t/g, ' ').trim()
    if (!line) {
      if (blankSwitchArmed && cardsSeen && !isSideboard) {
        isSideboard = true
        inCommander = false
      }
      continue
    }
    const low = line.toLowerCase()
    const headerWithCount = low.match(/^(deck|main|mainboard|sideboard|commander|maybeboard|companion)\s*\(\d+\)$/)
    const header = headerWithCount ? headerWithCount[1] : low
    if (/^[a-z ]+\(\d+\)$/.test(low) && !headerWithCount) continue
    if (
      header === 'deck' || header === 'main' || header === 'mainboard' || header === '[main]' || header === 'maindeck' ||
      low === '[main]' ||
      low === 'mazo' || low === 'mazzo' || low === 'колода' || low === 'デッキ' || low === '套牌'
    ) {
      isSideboard = false
      inCommander = false
      continue
    }
    if (
      header === 'sideboard' || low === '[sideboard]' || header === 'companion' || low === '[companion]' ||
      header === 'maybeboard' || low === '[maybeboard]' ||
      low === 'banquillo' || low === 'réserve' || low === 'reserve' || low === 'reserva' ||
      low === 'compagnon' || low === 'compagno' || low === 'companheiro' || low === 'compañero' ||
      low === 'сайдборд' || low === 'спутник' || low === 'サイドボード' || low === '相棒' ||
      low === '备牌' || low === '行侣' || low === 'gefährte'
    ) {
      isSideboard = true
      inCommander = false
      continue
    }
    if (
      header === 'commander' || low === 'commandant' || low === 'kommandeur' || low === 'comandante' ||
      low === 'командир' || low === '統率者' || low === '指挥官'
    ) {
      isSideboard = false
      inCommander = true
      continue
    }
    if (low.startsWith('//')) {
      if (low.includes('sideboard') || low.includes('banquillo') || low.includes('reserva') || low.includes('réserve')) {
        isSideboard = true
      }
      continue
    }
    if (line.startsWith('SB:')) {
      const before = sideboard.length
      pushBracketOrArena(sideboard, line.slice(3).trim(), '', '')
      if (sideboard.length === before) {
        const m2 = line.slice(3).trim().match(/^(.+)$/)
        if (m2) pushCard(sideboard, 1, m2[1], '', '')
      }
      continue
    }

    const target = inCommander ? commanders : isSideboard ? sideboard : cards
    pushBracketOrArena(target, line, '', '')
  }

  const allCards = [...commanders, ...cards]
  if (allCards.length === 0 && sideboard.length === 0) return null
  const deck: Deck = { name: fallbackName, cards: allCards, sideboard }
  if (commanders.length > 0) deck.commanders = [...commanders]
  return deck
}

function hasPrinting(c: DeckCard): boolean {
  return !!c.setCode && !!c.cardNumber && c.cardNumber !== '0'
}

export function exportDck(deck: ExportDeck): string {
  const out: string[] = []
  out.push(`NAME:${deck.name}`)
  const printEntry = (prefix: string, c: DeckCard) => {
    const printing = c.setCode && c.cardNumber ? ` [${c.setCode}:${c.cardNumber}]` : ''
    out.push(`${prefix}${c.amount}${printing} ${c.cardName}`)
  }
  const { main, commanders } = withoutDesignatedCommanders(deck)
  const grouped = new Map<string, DeckCard>()
  for (const c of main) {
    const k = `M@${c.setCode}:${c.cardNumber}:${c.cardName}`
    const prev = grouped.get(k)
    if (prev) prev.amount += c.amount
    else grouped.set(k, { ...c })
  }
  const groupedMain = [...grouped.values()]
  for (const c of groupedMain) {
    printEntry('', c)
  }
  const groupedSb = new Map<string, DeckCard>()
  for (const c of deck.sideboard) {
    const k = `S@${c.setCode}:${c.cardNumber}:${c.cardName}`
    const prev = groupedSb.get(k)
    if (prev) prev.amount += c.amount
    else groupedSb.set(k, { ...c })
  }
  for (const c of groupedSb.values()) {
    printEntry('SB: ', c)
  }
  if (commanders.length > 0) {
    out.push('[COMMANDER]')
    for (const c of commanders) printEntry('', c)
  }
  const groupedSideboard = [...groupedSb.values()]
  const everyPrinted = [...groupedMain, ...groupedSideboard].every(hasPrinting)
  const piles = normalizeStackPiles(deck.stackPiles, deck.cards)
  if (piles && piles.piles.length > 0 && everyPrinted) {
    out.push(...layoutLines(groupedMain, groupedSideboard, piles))
  }
  return out.join('\n') + '\n'
}

function copiesText(cards: DeckCard[]): string {
  return `(${cards.map((c) => `[${c.setCode}:${c.cardNumber}]`).join(',')})`
}

function repeated(c: DeckCard, copies: number): DeckCard[] {
  return Array.from({ length: copies }, () => c)
}

function layoutLines(main: DeckCard[], sideboard: DeckCard[], piles: DeckStackPiles): string[] {
  const order = piles.piles.map((p) => p.id)
  const split = main.map((card) => ({ card, ...reconcileCopies(piles.assign[deckCardKey(card)] ?? {}, card.amount, order) }))
  const stacks = order.map((id) => split.flatMap(({ card, piles: counts }) => repeated(card, counts[id] ?? 0)))
  const loose = split.flatMap(({ card, unsorted }) => repeated(card, unsorted))
  if (loose.length > 0) stacks.push(loose)
  const side = sideboard.flatMap((c) => repeated(c, c.amount))
  return [
    `LAYOUT MAIN:(1,${stacks.length})(NONE,false,50)|${stacks.map(copiesText).join('')}`,
    `LAYOUT SIDEBOARD:(1,1)(NONE,false,50)|${copiesText(side)}`,
  ]
}

export interface ExportDeck extends Omit<Deck, 'stackPiles'> {
  stackPiles?: StoredStackPiles
  commanderCard?: DeckCard
  partnerCard?: DeckCard
}

function isDesignated(deck: ExportDeck, c: DeckCard): boolean {
  return [deck.commanderCard, deck.partnerCard].some(
    (d) => !!d && d.cardName === c.cardName && d.setCode === c.setCode && d.cardNumber === c.cardNumber,
  )
}

/** Separa los comandantes designados del main para no exportarlos duplicados. */
function withoutDesignatedCommanders(deck: ExportDeck): { main: DeckCard[]; commanders: DeckCard[] } {
  const commanders = [deck.commanderCard, deck.partnerCard].filter((c): c is DeckCard => !!c).map((c) => ({ ...c, amount: c.amount || 1 }))
  if (commanders.length === 0) return { main: deck.cards, commanders: [] }
  return { main: deck.cards.filter((c) => !isDesignated(deck, c)), commanders }
}

/** Sección `Commander` al final (el parser la reconoce en cualquier orden). */
function appendCommanderSection(out: string[], commanders: DeckCard[], print: (c: DeckCard) => string): void {
  if (commanders.length === 0) return
  out.push('')
  out.push('Commander')
  for (const c of commanders) out.push(print(c))
}

function arenaLine(c: DeckCard): string {
  const printing = c.setCode && c.cardNumber ? ` (${c.setCode}) ${c.cardNumber}` : ''
  return `${c.amount} ${c.cardName}${printing}`
}

export function exportArena(deck: ExportDeck): string {
  const { main, commanders } = withoutDesignatedCommanders(deck)
  const out: string[] = []
  out.push('Deck')
  for (const c of main) {
    out.push(arenaLine(c))
  }
  if (deck.sideboard.length > 0) {
    out.push('')
    out.push('Sideboard')
    for (const c of deck.sideboard) {
      out.push(arenaLine(c))
    }
  }
  appendCommanderSection(out, commanders, arenaLine)
  return out.join('\n') + '\n'
}

export function exportTxt(deck: ExportDeck): string {
  const { main, commanders } = withoutDesignatedCommanders(deck)
  const out: string[] = []
  for (const c of main) out.push(`${c.amount} ${c.cardName}`)
  if (deck.sideboard.length > 0) {
    out.push('')
    for (const c of deck.sideboard) out.push(`SB: ${c.amount} ${c.cardName}`)
  }
  appendCommanderSection(out, commanders, (c) => `${c.amount} ${c.cardName}`)
  return out.join('\n') + '\n'
}

/**
 * Export MTGO .dek (paridad con MtgOnlineDeckExporter): `N Nombre` por línea,
 * banquillo tras línea en blanco SIN prefijo SB:.
 */
export function exportDek(deck: ExportDeck): string {
  const out: string[] = []
  for (const c of deck.cards) out.push(`${c.amount} ${c.cardName}`)
  if (deck.sideboard.length > 0) {
    out.push('')
    for (const c of deck.sideboard) out.push(`${c.amount} ${c.cardName}`)
  }
  return out.join('\n') + '\n'
}
