import type { CardView } from '../net/types'
import { getCardLanguage } from '../i18n'
import { extractOwnedKeywords } from '../data/keywordExtractor'
import { ScryfallUnavailableError, scryfallCachedJson, scryfallJson } from './scryfallClient'
import { isTokenSet, primeCardsByPrinting, printingUrl, type PrintingRef } from './scryfallCards'
import { cardArtPreference } from './artPreferences'
import { cardImageUrl, lacksOwnPicture, type ScryfallImageUris } from './cardImageUris'
import { isForeignCard, isInMyHand } from './foreignCards'
import { seenPrintOf } from './seenPrints'
import { MECHANIC_ART } from '../data/mechanicArt'

const memory = new Map<string, string | null>()
const inflight = new Map<string, Promise<string | null>>()
const MAX_MEMORY_ENTRIES = 2000
/** Lookups answer in well under a second: past the first limit the request is lost, not slow. */
const FIRST_TIMEOUT_MS = 4000
const REQUEST_TIMEOUT_MS = 10_000
/** Waits between the attempts for a card on screen, the last one repeated until the time runs out. */
const RETRY_DELAYS_MS = [100, 500, 1000, 2000, 4000]
const RETRY_FOR_MS = 90_000
let nextTurn = 0
/** Turns of the player's hand and of emblems come before any other card's, whenever they were asked for. */
const GOES_FIRST = -1_000_000_000
/** From this many unknown cards at once, one batch request is sooner than one lookup per card. */
const BATCH_FROM = 6
const BATCH_TIMEOUT_MS = 3000
/** Batches that fail for longer than a rate-limit block give way to single lookups for a while. */
const BATCH_FAILS_FOR_MS = 40_000
const BATCH_OFF_MS = 5 * 60_000
let batchFailingSince = 0
let batchOffUntil = 0
interface Gathered {
  ref: PrintingRef
  turn: number
  answered: () => void
}
let gathering: { cards: Gathered[]; done: Promise<void> } | null = null

/** What one card asks with: its place on screen (none for a preload), how long to wait, its batch. */
interface Ask {
  turn?: number
  timeoutMs: number
  batch?: Promise<void>
}

/** Cards on screen being looked up or downloaded right now, not the ones waiting for a retry. */
let screenWork = 0
const idleWaiters: (() => void)[] = []

async function onScreenWork<T>(work: () => Promise<T>): Promise<T> {
  screenWork++
  try {
    return await work()
  } finally {
    screenWork--
    if (screenWork === 0) for (const resume of idleWaiters.splice(0)) resume()
  }
}

/** Resolves once no card on screen is looking for its art. */
export async function screenArtIdle(): Promise<void> {
  while (screenWork > 0) await new Promise<void>((resolve) => idleWaiters.push(resolve))
}

/** Card metadata resolved from Scryfall (name, type, mana cost, etc.). */
export interface ScryfallCardInfo {
  name: string
  typeLine: string
  manaCost: string
  power?: string
  toughness?: string
  imageUrl: string | null
}

/** CRD-21: empty until the chunk of the game fills it (`tokenTable.ts`), before any card is drawn. */
let TOKEN_TABLE: Record<string, string> = {}

export function setTokenTable(table: Record<string, string>) {
  TOKEN_TABLE = table
}

const tokenPins = new Map<string, string>()

const metaMemory = new Map<string, ScryfallCardInfo>()
const metaInflight = new Map<string, Promise<ScryfallCardInfo | null>>()

export function isAbilityCard(card: Pick<CardView, 'mageObjectType'>): boolean {
  const t = card.mageObjectType ?? ''
  return t.includes('Ability') || t.includes('ABILITY')
}

/**
 * `copy` says nothing here: the engine sets it on a token made from a card as well as on a Clone, which
 * is a card (BRD-64). The type is for a view made from a bare object, where the engine leaves `isToken` unset.
 */
export function isTokenCard(card: CardView): boolean {
  return card.isToken === true || card.mageObjectType === 'TOKEN'
}

/** Returns true if the permanent/card has Vigilance (does not tap when attacking). */
export function hasVigilance(card: CardView | unknown): boolean {
  if (!card || typeof card !== 'object') return false
  const icons = (card as { cardIcons?: Array<{ cardIconType?: string } | null> }).cardIcons
  if (Array.isArray(icons) && icons.some((i) => i?.cardIconType === 'ABILITY_VIGILANCE')) return true
  return extractOwnedKeywords(card as CardView).some((k) => k.id === 'vigilance')
}

export function getSourceCardName(card: CardView): string {
  const src = card.sourceCard || card.ability
  if (src && src.name && !/^ability$/i.test(src.name)) {
    return src.displayName || src.name
  }
  if (card.displayName && !/^ability$/i.test(card.displayName)) {
    return card.displayName
  }
  if (card.name && !/^ability$/i.test(card.name)) {
    return card.name
  }
  const rules = card.rules ?? []
  for (const rule of rules) {
    if (!rule) continue
    const emDash = /^([A-Z0-9][A-Za-z0-9,'.\s/-]+?)\s+[—–-]\s+/.exec(rule)
    if (emDash && emDash[1].length < 40 && !/^(?:Target|Choose|Each|You|Tap|Sacrifice)/i.test(emDash[1])) {
      return emDash[1].trim()
    }
    const trigger = /^(?:When|Whenever|At the beginning of [^,]+,|As|If)\s+(.+?)\s+(?:enters(?: the battlefield)?|attacks|blocks|deals|dies|leaves(?: the battlefield)?|becomes|transforms|is put into|is dealt)/i.exec(rule)
    if (trigger && trigger[1].length < 45 && !/^(?:a|an|the|target|another|each|all|any)\s+/i.test(trigger[1])) {
      return trigger[1].trim()
    }
    const action = /^([A-Z][A-Za-z0-9,'.\s/-]+?)\s+(?:deals|gets|has|can't|enters|fights)\s+/i.exec(rule)
    if (action && action[1].length < 45 && !/^(?:This spell|This creature|Target|Each|You)\b/i.test(action[1])) {
      return action[1].trim()
    }
  }
  return 'Habilidad'
}

/** Face flags set on the client (split/flip renders, the inspector); the server view has none of them. */
type FaceFlags = { isSecondCardFace?: boolean; isBackFace?: boolean; isFrontFace?: boolean }

export function isCardBackFace(card: CardView & FaceFlags): boolean {
  if (card.isSecondCardFace === true || card.isBackFace === true) return true
  if (card.transformed === true && !card.isFrontFace) return true
  return false
}

function tokenImageName(card: CardView): string {
  const raw = card.imageFileName || card.displayName || card.name || ''
  return raw.replace(/\s+Token$/i, '').trim()
}

/**
 * Carta de Scryfall exacta de un token según la tabla del cliente de escritorio
 * de XMage (`SET/Nombre[/imageNumber]`): el motor manda set + `imageFileName` +
 * `imageNumber` y esa terna identifica la variante. Devuelve `set/coleccionista`
 * (con `#back` si es la cara trasera) o null si la tabla no la conoce.
 */
export function tokenTableKey(card: CardView, isBack: boolean): string | null {
  const set = (card.expansionSetCode ?? '').toUpperCase()
  if (!set) return null
  const name = tokenImageName(card)
  if (!name) return null
  const base = `${set}/${name}`
  const n = card.imageNumber ?? 0
  const lookups = (suffix: string) =>
    (n > 0 ? TOKEN_TABLE[`${base}/${n}${suffix}`] : undefined) ??
    TOKEN_TABLE[`${base}${suffix}`] ??
    (n > 0 ? undefined : TOKEN_TABLE[`${base}/1${suffix}`])
  const front = lookups('')
  const back = isBack || front === undefined ? lookups('#back') : undefined
  const hit = back ?? front
  if (!hit) return null
  return back !== undefined || isBack ? `${hit}#back` : hit
}

/**
 * BRD-69: the engine labels a face-down card with how it got there and, for its owner or
 * controller, puts the real name after it ("Morph: Den Protector"). These are the labels that come
 * with a permission to look at the card: a face-down permanent you control, and a card you
 * foretold. The engine's generic label, `Face Down`, carries no such permission and is left out on
 * purpose (`TokenRepository.XMAGE_IMAGE_NAME_FACE_DOWN_*`).
 */
const HIDDEN_FACE_DOWN = /^(?:Morph|Manifest|Disguise|Cloak|Foretell)\b[^:]*:\s*(.+)$/i

/**
 * The real name of a face-down card the player is allowed to look at ("Morph: Den Protector");
 * null for anybody else's, and for one the game keeps hidden from its owner too.
 */
export function hiddenFaceDownName(card: CardView): string | null {
  if (card.faceDown !== true) return null
  const match = HIDDEN_FACE_DOWN.exec(card.displayName || card.name || '')
  const name = match?.[1]?.trim()
  return name || null
}

function faceDownArtKey(card: CardView): string | null {
  if ((card.expansionSetCode ?? '').toUpperCase() !== 'XMAGE' || !card.imageFileName) return null
  const exact = tokenTableKey(card, isCardBackFace(card))
  return exact ? pinTokenKey(card, exact) : null
}

/**
 * El motor puede elegir una variante distinta por cada token (p. ej. 15
 * Treasures con 4 artes distintos): la primera que se ve de cada jugador + set +
 * nombre + P/T se mantiene para todos los demás, así el mazo se ve unificado y
 * sigue respetando el set de la carta que el usuario eligió en su mazo.
 */
function pinTokenKey(card: CardView, key: string): string {
  const controller = card.controllerId
  if (!controller) return key
  const pin = [
    controller,
    (card.expansionSetCode ?? '').toUpperCase(),
    tokenImageName(card).toLowerCase(),
    card.power ?? '',
    card.toughness ?? '',
    key.endsWith('#back') ? 'back' : 'front',
  ].join('|')
  const pinned = tokenPins.get(pin)
  if (pinned) return pinned
  tokenPins.set(pin, key)
  return key
}

/**
 * CRD-16: emblems, planes, dungeons and the engine's own cards (The Ring) have no collector number,
 * only the set, name and image number the token table is keyed by. The number is what tells them
 * apart, not `mageObjectType`: the command zone sends none, and the source of an ability on the
 * stack says it is an ability. An emblem made from a card has that card's number and is left out.
 */
function numberlessObjectKey(card: CardView, isBack: boolean): string | null {
  if (isTokenCard(card) || (card.cardNumber && card.cardNumber !== '0')) return null
  return tokenTableKey(card, isBack)
}

export function cardKey(card: CardView): string | null {
  if (card.faceDown === true) return faceDownArtKey(card)
  const isBack = isCardBackFace(card)
  const backSuffix = isBack ? '#back' : ''

  const numberless = numberlessObjectKey(card, isBack)
  if (numberless) return numberless

  const isAbility = isAbilityCard(card)
  if (isAbility) {
    const src = (card.sourceCard || card.ability) as CardView | undefined
    if (src) {
      // CRD-17: on the stack the engine overwrites the type of the source, but not `isToken`.
      const srcKey = cardKey(isTokenCard(src) ? { ...src, mageObjectType: 'TOKEN' } : src)
      // CRD-10: `named:` means the view carried no printing. The source is on the table, where it
      // was seen with one, and that is the card the player is looking at.
      if (srcKey && !srcKey.startsWith('named:')) return srcKey
      const seen = seenPrintOf(src)
      if (seen) return `${seen}${backSuffix}`
      if (srcKey) return srcKey
    }
    const sourceName = getSourceCardName(card)
    if (sourceName && !/^habilidad$/i.test(sourceName) && !/^ability$/i.test(sourceName)) {
      const seen = seenPrintOf({ name: sourceName } as CardView)
      return seen ? `${seen}${backSuffix}` : `named:${sourceName}${backSuffix}`
    }
    return null
  }

  const set = card.expansionSetCode
  const num = card.cardNumber
  const isToken = isTokenCard(card)

  if (isToken) {
    const exact = tokenTableKey(card, isBack)
    if (exact) return pinTokenKey(card, exact)
  }

  if (!isToken && !isForeignCard(card)) {
    const preferred = cardArtPreference(card.name)
    if (preferred) return `${preferred.setCode}/${preferred.cardNumber}${backSuffix}`
  }

  // Cards with a real card number (including copy tokens that inherited the original's number)
  if (set && num && num !== '0') {
    return `${set}/${num}${backSuffix}`
  }

  // Token with cardNumber=0 — resolve via Scryfall token sets (t-prefixed)
  if (isToken) {
    if (!set || set === 'XMAGE') return null
    const name = card.displayName || card.name || ''
    if (!name) return null
    const tokenSet = 't' + set.toLowerCase()
    // Strip " Token" suffix for Scryfall lookup (e.g. "Goblin Token" → "goblin")
    const stripped = name.replace(/\s+Token$/i, '')
    const slug = stripped.replace(/\s+/g, '-').toLowerCase()
    return `${tokenSet}/${slug}`
  }

  // Card with only a name (e.g. from game log feed or action history or reminder tokens)
  const name = card.displayName || card.name
  if (name && name.trim()) {
    // CRD-10: if this card has been seen on the table, it is drawn as it is there.
    const seen = seenPrintOf(card)
    return seen ? `${seen}${backSuffix}` : `named:${name.trim()}${backSuffix}`
  }

  return null
}

/** Imagen ya resuelta y en memoria (sin red), o null. */
export function peekImageUrl(key: string | null): string | null {
  if (!key) return null
  return memory.get(key) ?? MECHANIC_ART[key] ?? null
}

function scryfallKey(setCode: string, cardNumber: string): string | null {
  if (!setCode || !cardNumber || cardNumber === '0') return null
  return `${setCode}/${cardNumber}`
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Set and number of a key that names a printing; null for a name or for a token's name slug. */
export function printingOfKey(cleanKey: string): PrintingRef | null {
  const match = /^([a-z0-9_]+)\/(.*\d.*)$/i.exec(cleanKey)
  return match ? { setCode: match[1], cardNumber: match[2] } : null
}

/**
 * CRD-12: cards that ask for their art at the same time (a hand, the boards of a table, a game
 * rejoined) are looked up together, the hand in the first request. The promise settles when the
 * answer for this card is in the cache, without waiting for the requests that carry the others. The
 * timer, and not a microtask, is what lets cards that retry together meet again: each one wakes in
 * a timer of its own.
 */
function joinBatch(key: string, turn: number): Promise<void> | undefined {
  const printing = Date.now() < batchOffUntil ? null : printingOfKey(key.replace(/#back$/, ''))
  if (!printing) return undefined
  if (!gathering) {
    const cards: Gathered[] = []
    const done = sleep(0).then(() => {
      gathering = null
      cards.sort((a, b) => a.turn - b.turn)
      return primeCardsByPrinting(cards.map((card) => card.ref), {
        lang: getCardLanguage(),
        atLeast: BATCH_FROM,
        onScreen: true,
        turn: cards[0].turn,
        timeoutMs: BATCH_TIMEOUT_MS,
        onBatchEnd: (urls) => {
          for (const card of cards) if (urls.has(printingUrl(card.ref))) card.answered()
        },
      })
    })
    done.then(
      () => { batchFailingSince = 0 },
      () => {
        batchFailingSince ||= Date.now()
        if (Date.now() - batchFailingSince > BATCH_FAILS_FOR_MS) batchOffUntil = Date.now() + BATCH_OFF_MS
      },
    )
    gathering = { cards, done }
  }
  const { cards, done } = gathering
  const own = new Promise<void>((answered) => cards.push({ ref: printing, turn, answered }))
  const first = Promise.race([own, done])
  first.catch(() => {})
  return first
}

function candidateUrls(key: string): string[] {
  const cleanKey = key.replace(/#back$/, '')
  if (cleanKey.startsWith('named:')) {
    const name = cleanKey.slice(6)
    const walker = /^Emblem (.+)$/.exec(name)?.[1]
    return [
      `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(name)}`,
      `https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(name)}`,
      `https://api.scryfall.com/cards/search?q=${encodeURIComponent(name)}+include:extras`,
      `https://api.scryfall.com/cards/search?q=t:token+name:%22${encodeURIComponent(name)}%22+include:extras`,
      ...(walker ? [`https://api.scryfall.com/cards/search?q=t:planeswalker+name:%22${encodeURIComponent(walker)}%22`] : []),
    ]
  }

  if (cleanKey.startsWith('token:')) {
    const rawName = cleanKey.slice(6)
    const clean = rawName.replace(/\s+Token$/i, '')
    return [
      `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(clean + ' Token')}`,
      `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(clean)}`,
      `https://api.scryfall.com/cards/search?q=t:token+name:%22${encodeURIComponent(clean)}%22+include:extras`,
      `https://api.scryfall.com/cards/search?q=${encodeURIComponent(clean)}+include:extras`,
    ]
  }

  // Token key format like "tgrn/goblin" or "txln/treasure"
  const printing = printingOfKey(cleanKey)
  const tokenMatch = printing ? null : /^t([a-z0-9]+)\/([a-z0-9-]+)$/.exec(cleanKey)
  if (tokenMatch) {
    const [, tokenSet, slug] = tokenMatch
    const cleanName = slug.replace(/-/g, ' ')
    return [
      `https://api.scryfall.com/cards/${cleanKey}?format=json`,
      `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(cleanName + ' Token')}&set=t${tokenSet.toLowerCase()}`,
      `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(cleanName)}&set=t${tokenSet.toLowerCase()}`,
      `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(cleanName + ' Token')}`,
      `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(cleanName)}`,
    ]
  }

  // Standard set/number like "LEA/299"
  if (!printing) return [`https://api.scryfall.com/cards/${cleanKey}?format=json`]
  const cardLang = getCardLanguage()
  if (cardLang && cardLang !== 'en' && !isTokenSet(printing.setCode)) {
    return [printingUrl(printing, cardLang), printingUrl(printing)]
  }
  return [printingUrl(printing)]
}

interface ScryfallImagePayload {
  data?: {
    image_uris?: ScryfallImageUris
    card_faces?: { image_uris?: ScryfallImageUris }[]
  }[]
  image_uris?: ScryfallImageUris
  card_faces?: { image_uris?: ScryfallImageUris }[]
  name?: string
  lang?: string
  image_status?: string
  type_line?: string
  mana_cost?: string
  power?: string
  toughness?: string
}

/** Las búsquedas devuelven listas grandes y son solo el último recurso: se
 *  deduplican en memoria pero no se guardan en IndexedDB. */
function isSearchUrl(url: string): boolean {
  return url.includes('/cards/search?')
}

/**
 * Art URL of a key, or null when Scryfall answered that it has none. Rejects with
 * ScryfallUnavailableError when it did not answer, so the caller can tell a card without art from
 * one to ask for again.
 */
async function lookUp(key: string, ask: Ask): Promise<string | null> {
  const isBack = key.endsWith('#back')
  const cleanKey = key.replace(/#back$/, '')
  const printing = printingOfKey(cleanKey)

  const urls = candidateUrls(key)
  for (const url of urls) {
    if (printing && (await scryfallCachedJson(url, { persist: true })) === undefined) await ask.batch
    const data = await scryfallJson<ScryfallImagePayload>(url, {
      persist: !isSearchUrl(url),
      onScreen: ask.turn !== undefined,
      turn: ask.turn,
      timeoutMs: ask.timeoutMs,
      rejectOnFailure: true,
    })
    if (!data || (lacksOwnPicture(data) && url !== urls.at(-1))) continue

    // Cache double-faced cards in memory for both front and back
    const faces = data.card_faces || data.data?.[0]?.card_faces
    if (faces && faces.length > 1) {
      const frontUrl = cardImageUrl(faces[0]?.image_uris)
      const backUrl = cardImageUrl(faces[1]?.image_uris)
      // Not the face asked for: it counts as known once its image has been downloaded.
      if (frontUrl && cleanKey !== key) memory.set(cleanKey, frontUrl)
      if (backUrl && !isBack) memory.set(`${cleanKey}#back`, backUrl)
    }

    const searchFirst = data.data?.[0]
    const targetFace = isBack && faces && faces.length > 1 ? faces[1] : faces?.[0]

    const imageUrl =
      (isBack ? cardImageUrl(targetFace?.image_uris) : null) ??
      cardImageUrl(data.image_uris) ??
      cardImageUrl(targetFace?.image_uris) ??
      cardImageUrl(searchFirst?.image_uris)

    const info: ScryfallCardInfo = {
      name: data.name ?? key,
      typeLine: data.type_line ?? '',
      manaCost: data.mana_cost ?? '',
      power: data.power,
      toughness: data.toughness,
      imageUrl,
    }
    metaMemory.set(key, info)
    return imageUrl
  }
  return null
}

/** The art of a key, or of the card's name when Scryfall has no such printing. */
async function lookUpWithName(key: string, name: string | null, ask: Ask): Promise<string | null> {
  const url = await lookUp(key, ask)
  if (url || !name || key.startsWith('named:')) return url
  return lookUp(`named:${name}${key.endsWith('#back') ? '#back' : ''}`, ask)
}

async function downloadForScreen(url: string): Promise<void> {
  try {
    const img = new Image()
    img.fetchPriority = 'high'
    img.src = url
    await img.decode()
  } catch {}
}

/**
 * CRD-11: art of a card the player is looking at. A lookup Scryfall did not answer is asked again
 * for 90 s, which outlasts a rate-limit block; null means there is no art, or that the time ran
 * out, and is not remembered.
 */
export async function awaitImageUrl(card: CardView): Promise<string | null> {
  const key = cardKey(card)
  if (!key) return null
  const cached = memory.get(key) ?? MECHANIC_ART[key]
  if (cached) return cached
  if (memory.has(key)) return null
  const current = inflight.get(key)
  if (current) return current

  const name = card.displayName || card.name
  const cleanName = name && !/^ability$/i.test(name) && !/^habilidad$/i.test(name) ? name.trim() : null

  const p = (async () => {
    const turn = nextTurn++ + (isInMyHand(card) || numberlessObjectKey(card, isCardBackFace(card)) ? GOES_FIRST : 0)
    const giveUpAt = Date.now() + RETRY_FOR_MS
    let url: string | null = null
    for (let attempt = 0; ; attempt++) {
      try {
        url = await onScreenWork(async () => {
          const found = await lookUpWithName(key, cleanName, {
            turn,
            timeoutMs: attempt === 0 ? FIRST_TIMEOUT_MS : REQUEST_TIMEOUT_MS,
            batch: joinBatch(key, turn),
          })
          if (found) await downloadForScreen(found)
          return found
        })
        break
      } catch (err) {
        if (!(err instanceof ScryfallUnavailableError) || Date.now() >= giveUpAt) break
        await sleep(RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)])
      }
    }
    remember(key, url)
    return url
  })().finally(() => {
    if (inflight.get(key) === p) inflight.delete(key)
  })

  inflight.set(key, p)
  return p
}

/**
 * CRD-13: brings the art of a card that is not on screen yet, behind everything that is: its lookup
 * waits in the background lane and its image is not started while a card on screen has work going.
 * One try and no error: a card that could not be brought is looked up when it is drawn.
 */
export async function preloadArt(key: string, signal?: AbortSignal): Promise<void> {
  if (memory.has(key) || inflight.has(key)) return
  const url = await lookUp(key, { timeoutMs: REQUEST_TIMEOUT_MS }).catch(() => null)
  if (!url) return
  await screenArtIdle()
  if (signal?.aborted) return
  const loaded = await new Promise<boolean>((resolve) => {
    const img = new Image()
    img.onload = () => resolve(true)
    img.onerror = () => resolve(false)
    signal?.addEventListener('abort', () => {
      img.src = ''
      resolve(false)
    }, { once: true })
    img.fetchPriority = 'low'
    img.decoding = 'async'
    img.src = url
  })
  if (loaded) remember(key, url)
}

/**
 * Metadata already in memory, no network and no wait. For read-only surfaces that
 * must paint on the same frame they receive a view (the top-card peek): a hit gives
 * the name instantly, a miss means "paint without a name", never "paint `undefined`".
 */
export function peekCardMeta(setCode: string | undefined, cardNumber: string | undefined): ScryfallCardInfo | null {
  const key = scryfallKey(setCode ?? '', cardNumber ?? '')
  if (!key) return null
  return metaMemory.get(key) ?? null
}

/**
 * Async version: waits for the metadata to be resolved.
 */
export async function awaitCardMeta(setCode: string, cardNumber: string): Promise<ScryfallCardInfo | null> {
  const key = scryfallKey(setCode, cardNumber)
  if (!key) return null
  const cached = metaMemory.get(key)
  if (cached) return cached
  if (metaInflight.has(key)) return metaInflight.get(key)!
  const turn = nextTurn++
  for (const timeoutMs of [FIRST_TIMEOUT_MS, REQUEST_TIMEOUT_MS]) {
    try {
      await lookUp(key, { turn, timeoutMs, batch: joinBatch(key, turn) })
      break
    } catch {}
  }
  return metaMemory.get(key) ?? null
}

function remember(key: string, url: string | null) {
  if (url === null) {
    memory.delete(key)
    return
  }
  memory.delete(key)
  memory.set(key, url)
  while (memory.size > MAX_MEMORY_ENTRIES) {
    const oldest = memory.keys().next().value as string | undefined
    if (!oldest) break
    memory.delete(oldest)
  }
}

/** Solo para tests y para limpiar el estado al desmontar una sesión local. */
export function resetCardImageCache() {
  memory.clear()
  inflight.clear()
  metaMemory.clear()
  metaInflight.clear()
  tokenPins.clear()
  gathering = null
  batchFailingSince = 0
  batchOffUntil = 0
  screenWork = 0
  idleWaiters.length = 0
}

/**
 * BRD-69: the name to put on screen, or anywhere a reader can reach, for a card the game keeps
 * hidden. The engine hands the owner the real name of their own face-down card wherever it is
 * (`CardUtil.canShowAsControlled` is owner-or-controller), so what the player may know is decided
 * here and not by what arrived: a card they are allowed to look at keeps its name, any other
 * face-down card is called by how it got there ("Face Down"), never by what it is.
 */
/** The same decision for the stable English name the slot keeps for readers and selectors. */
export function stableCardName(card: CardView): string {
  if (card.faceDown === true && !hiddenFaceDownName(card)) return card.imageFileName?.trim() || '?'
  return card.name || card.alternateName || '?'
}

export function visibleCardName(card: CardView): string {
  if (card.faceDown === true && !hiddenFaceDownName(card)) {
    return card.imageFileName?.trim() || '?'
  }
  return cardName(card)
}

export function cardName(card: CardView): string {
  if (isAbilityCard(card)) {
    return getSourceCardName(card)
  }
  return card.displayName || card.name || card.alternateName || '?'
}
