import { useEffect, useMemo, useRef, useState } from 'react'
import type { DeckCard } from '../lobby/decks'
import type { CardStripMeta } from './ArenaCardStrip'
import { getEffectiveCardLang, setCachedCardName } from '../cards/cardLocalization'
import { stripMetaFromJson } from './deckCardOps'
import {
  cachedCardJson, COLLECTION_BATCH_SIZE, fetchCardJson, hasPrinting, primeCardsByName, primeCardsByPrinting, printingUrl,
  type CardRef, type PrintingRef, type ScryfallCardJson,
} from '../cards/scryfallCards'
import { scryfallJson } from '../cards/scryfallClient'
import { cardImageMeta, lacksOwnPicture } from '../cards/cardImageUris'
import { cardArtPreference } from '../cards/artPreferences'

const RETRY_DELAYS_MS = [1000, 10_000, 20_000, 30_000]
/** Fewer cards than this are as quick with a lookup each. */
const BATCH_FROM = 4
const BATCH_TIMEOUT_MS = 5000

interface MetaRequest {
  ref: CardRef
  lang: string
  lookup: string
  keys: string[]
  retries: number
}

function batchesOf(reqs: MetaRequest[]): MetaRequest[][] {
  const byPrinting = reqs.filter((req) => hasPrinting(req.ref))
  const byName = reqs.filter((req) => !hasPrinting(req.ref))
  return [byPrinting, byName].flatMap((list) =>
    Array.from({ length: Math.ceil(list.length / COLLECTION_BATCH_SIZE) }, (_, i) =>
      list.slice(i * COLLECTION_BATCH_SIZE, (i + 1) * COLLECTION_BATCH_SIZE)))
}

/** Asks for a whole batch at once. Whatever it does not bring is left for the lookup of each card. */
async function primeBatch(batch: MetaRequest[]): Promise<void> {
  if (hasPrinting(batch[0].ref)) {
    const refs = batch.map((req) => req.ref as PrintingRef)
    await primeCardsByPrinting(refs, { urgent: true, timeoutMs: BATCH_TIMEOUT_MS }).catch(() => {})
  } else {
    await primeCardsByName(batch.map((req) => ({ name: req.ref.cardName })), { urgent: true })
  }
}

function scryfallAnswers(req: MetaRequest): Promise<boolean> {
  return fetchCardJson(req.ref, { urgent: true, fallbackToName: true, rejectOnFailure: true }).then(() => true, () => false)
}

/**
 * DCK-11, DCK-37: Scryfall metadata of the deck's cards. The English data, asked for in batches,
 * puts every card in its group; the name and the images in the player's card language follow in the
 * background and never change the group.
 */
export function useDeckMetadata() {
  const [metaMap, setMetaMap] = useState<Map<string, CardStripMeta>>(new Map())
  const metaRef = useRef(metaMap)
  metaRef.current = metaMap
  const knownRef = useRef<Set<string>>(new Set())
  const inFlightRef = useRef<Set<string>>(new Set())
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    const timers = timersRef.current
    return () => {
      aliveRef.current = false
      timers.forEach(clearTimeout)
      timers.clear()
    }
  }, [])

  const rememberName = (req: MetaRequest, data: ScryfallCardJson) => {
    const printedName = data.printed_name || data.card_faces?.[0]?.printed_name
    if (printedName && req.lang !== 'en') setCachedCardName(data.name ?? req.ref.cardName, printedName, req.lang)
  }

  const settle = (answers: { req: MetaRequest; data: ScryfallCardJson; final: boolean }[]) => {
    if (answers.length === 0) return
    const metas = answers.map(({ req, data, final }) => {
      inFlightRef.current.delete(req.lookup)
      knownRef.current.add(req.lookup)
      if (final) rememberName(req, data)
      return stripMetaFromJson(data)
    })
    setMetaMap((prev) => {
      const nxt = new Map(prev)
      answers.forEach(({ req }, i) => { for (const k of req.keys) nxt.set(k, metas[i]) })
      return nxt
    })
    answers.forEach(({ req, final }, i) => { if (!final) localize({ ...req, retries: 0 }, metas[i]) })
  }

  const localize = (req: MetaRequest, grouped: CardStripMeta) => {
    if (!aliveRef.current || req.lang === 'en' || !hasPrinting(req.ref)) return
    scryfallJson<ScryfallCardJson>(printingUrl(req.ref, req.lang), { persist: true, rejectOnFailure: true }).then(
      (data) => {
        if (!data) return
        rememberName(req, data)
        if (lacksOwnPicture(data)) return
        const images = cardImageMeta(data)
        const localized = { ...grouped, ...(images.imageUrl ? images : {}) }
        setMetaMap((prev) => {
          const keys = req.keys.filter((k) => prev.get(k) === grouped)
          if (keys.length === 0) return prev
          const nxt = new Map(prev)
          for (const k of keys) nxt.set(k, localized)
          return nxt
        })
      },
      () => { retryLater(req, () => localize(req, grouped)) },
    )
  }

  const giveUp = (reqs: MetaRequest[]) => {
    for (const req of reqs) inFlightRef.current.delete(req.lookup)
    setMetaMap((prev) => {
      const nxt = new Map(prev)
      for (const req of reqs) {
        for (const k of req.keys) if (!nxt.has(k)) nxt.set(k, { name: req.ref.cardName })
      }
      return nxt.size === prev.size ? prev : nxt
    })
  }

  /** Runs `again` after the next delay of `req`; false when its retries are spent. */
  const retryLater = (req: MetaRequest, again: () => void): boolean => {
    if (!aliveRef.current) return true
    const delay = RETRY_DELAYS_MS[req.retries]
    if (delay === undefined) return false
    req.retries++
    const timer = setTimeout(() => {
      timersRef.current.delete(timer)
      again()
    }, delay)
    timersRef.current.add(timer)
    return true
  }

  const retry = (reqs: MetaRequest[]) => {
    if (reqs.length === 0) return
    if (!retryLater(reqs[0], () => void load(reqs))) giveUp(reqs)
    for (const req of reqs) req.retries = reqs[0].retries
  }

  /** Settles what the cache already answers, and returns the rest. */
  const settleCached = async (reqs: MetaRequest[]): Promise<MetaRequest[]> => {
    const answers = await Promise.all(reqs.map(async (req) => {
      const answer = await cachedCardJson(req.ref, req.lang)
      const own = lacksOwnPicture(answer) ? undefined : answer
      return { req, final: !!own, data: own || req.lang === 'en' ? own : await cachedCardJson(req.ref) }
    }))
    settle(answers.flatMap(({ req, final, data }) => (data ? [{ req, final, data }] : [])))
    return answers.filter(({ data }) => !data).map(({ req }) => req)
  }

  const loadBatch = async (batch: MetaRequest[]) => {
    let left = batch
    if (batch.length >= BATCH_FROM) {
      await primeBatch(batch)
      left = await settleCached(batch)
      if (left.length === batch.length && !(await scryfallAnswers(left[0]))) {
        retry(left)
        return
      }
    }
    const failed: MetaRequest[] = []
    await Promise.all(left.map(async (req) => {
      const data = await fetchCardJson(req.ref, { urgent: true, fallbackToName: true }).catch(() => null)
      if (data) settle([{ req, data, final: false }])
      else failed.push(req)
    }))
    retry(failed)
  }

  const load = async (reqs: MetaRequest[]) => {
    for (const batch of batchesOf(await settleCached(reqs))) void loadBatch(batch)
  }

  const updateMetaForDeck = (cards: DeckCard[]) => {
    const lang = getEffectiveCardLang()
    const toFetch: MetaRequest[] = []
    const seen = new Set<string>()
    for (const c of cards) {
      const pref = cardArtPreference(c.cardName)
      const setCode = pref?.setCode ?? c.setCode
      const cardNumber = pref?.cardNumber ?? c.cardNumber
      const hasSetAndNum = !!setCode && !!cardNumber && cardNumber !== '0'
      const artKey = hasSetAndNum ? `${setCode}/${cardNumber}` : c.cardName.toLowerCase()
      const lookup = `${c.setCode}/${c.cardNumber}|${artKey}`
      if (inFlightRef.current.has(lookup) || seen.has(lookup)) continue
      if (knownRef.current.has(lookup) && metaRef.current.has(artKey)) continue
      seen.add(lookup)
      inFlightRef.current.add(lookup)
      const keys = new Set<string>([c.cardName.toLowerCase(), artKey])
      if (c.setCode && c.cardNumber && c.cardNumber !== '0') keys.add(`${c.setCode}/${c.cardNumber}`)
      toFetch.push({ ref: { cardName: c.cardName, setCode, cardNumber }, lang, lookup, keys: [...keys], retries: 0 })
    }
    if (toFetch.length > 0) void load(toFetch)
  }

  const cmcNumberMap = useMemo(() => {
    const m = new Map<string, number>()
    metaMap.forEach((meta, k) => {
      if (meta.cmc !== undefined) m.set(k, meta.cmc)
    })
    return m
  }, [metaMap])

  return { metaMap, setMetaMap, updateMetaForDeck, cmcNumberMap }
}
