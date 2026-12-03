import { useSyncExternalStore, useCallback } from 'react'
import type { SupportedLanguage, LanguageInfo, TranslationSchema } from './types'
import { en } from './locales/en'

export * from './types'

export const LANGUAGES: LanguageInfo[] = [
  { code: 'es', name: 'Español', flag: '🇪🇸' },
  { code: 'en', name: 'English', flag: '🇬🇧' },
  { code: 'de', name: 'Deutsch', flag: '🇩🇪' },
  { code: 'fr', name: 'Français', flag: '🇫🇷' },
  { code: 'it', name: 'Italiano', flag: '🇮🇹' },
  { code: 'pt', name: 'Português', flag: '🇵🇹' },
  { code: 'ru', name: 'Русский', flag: '🇷🇺' },
  { code: 'ja', name: '日本語', flag: '🇯🇵' },
  { code: 'zhs', name: '简体中文', flag: '🇨🇳' },
]

export const CARD_LANGUAGES: Array<{ code: string; name: string; flag: string }> = [
  { code: 'es', name: 'Español', flag: '🇪🇸' },
  { code: 'en', name: 'English', flag: '🇬🇧' },
  { code: 'ja', name: '日本語', flag: '🇯🇵' },
  { code: 'de', name: 'Deutsch', flag: '🇩🇪' },
  { code: 'fr', name: 'Français', flag: '🇫🇷' },
  { code: 'it', name: 'Italiano', flag: '🇮🇹' },
  { code: 'pt', name: 'Português', flag: '🇵🇹' },
  { code: 'ru', name: 'Русский', flag: '🇷🇺' },
  { code: 'zhs', name: '简体中文', flag: '🇨🇳' },
]

/**
 * The nine locales are ~1.15 MB of source: statically imported they were roughly half the bundle,
 * and a player only ever reads one of them. English stays eager because it is also the fallback
 * every `t()` call falls back to, so the app is never without strings; the other eight load as
 * their own chunk on demand and the store notifies when they land.
 */
const LOCALE_LOADERS: Record<SupportedLanguage, () => Promise<TranslationSchema>> = {
  en: () => import('./locales/en').then((m) => m.en),
  es: () => import('./locales/es').then((m) => m.es),
  de: () => import('./locales/de').then((m) => m.de),
  fr: () => import('./locales/fr').then((m) => m.fr),
  it: () => import('./locales/it').then((m) => m.it),
  pt: () => import('./locales/pt').then((m) => m.pt),
  ru: () => import('./locales/ru').then((m) => m.ru),
  ja: () => import('./locales/ja').then((m) => m.ja),
  zhs: () => import('./locales/zhs').then((m) => m.zhs),
}

/** Only the locales whose strings are in memory right now. */
const loaded = new Map<SupportedLanguage, TranslationSchema>([['en', en]])
const inFlight = new Map<SupportedLanguage, Promise<void>>()

/** Fills the store with a language, at most once per language. */
export function ensureLocaleLoaded(lang: SupportedLanguage): Promise<void> {
  if (loaded.has(lang)) return Promise.resolve()
  const running = inFlight.get(lang)
  if (running) return running
  const promise = LOCALE_LOADERS[lang]()
    .then((schema) => {
      loaded.set(lang, schema)
      notifyListeners()
    })
    .catch(() => {
      // a chunk that fails to arrive leaves English in place, which is better than a blank UI
      if (currentLanguage === lang) {
        currentLanguage = 'en'
        notifyListeners()
      }
    })
    .finally(() => {
      inFlight.delete(lang)
    })
  inFlight.set(lang, promise)
  return promise
}

function localeOf(lang: SupportedLanguage): TranslationSchema {
  return loaded.get(lang) ?? en
}

const STORAGE_KEY_LANG = 'nexus_lang'
const STORAGE_KEY_CARD_LANG = 'nexus_card_lang'

function getInitialLanguage(): SupportedLanguage {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_LANG) as SupportedLanguage | null
    if (saved && Object.hasOwn(LOCALE_LOADERS, saved)) return saved

    const browserLang = navigator.language.slice(0, 2).toLowerCase()
    if (Object.hasOwn(LOCALE_LOADERS, browserLang)) return browserLang as SupportedLanguage
  } catch {}
  return 'en'
}

function getInitialCardLanguage(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_CARD_LANG)
    if (saved) return saved
  } catch {}
  return 'en'
}

let currentLanguage: SupportedLanguage = getInitialLanguage()
let currentCardLanguage: string = getInitialCardLanguage()
let storeVersion = 0
const listeners = new Set<() => void>()

/**
 * Starts the fetch of the saved/browser language. English renders until it lands, so this is
 * fire-and-forget and the app never waits on it; the listeners re-render when it resolves.
 */
export function preloadInitialLocale(): void {
  try {
    void ensureLocaleLoaded(currentLanguage)
  } catch {
    currentLanguage = 'en'
  }
}

function notifyListeners() {
  storeVersion++
  listeners.forEach((fn) => fn())
}

export function getLanguage(): SupportedLanguage {
  return currentLanguage
}

/**
 * BCP-47 tag del idioma del juego para `toLocaleString`/`Intl`:
 * el juego usa `zhs` pero `Intl` espera `zh`.
 */
export function toBcp47Locale(lang: SupportedLanguage): string {
  return lang === 'zhs' ? 'zh' : lang
}

export function setLanguage(lang: SupportedLanguage): void {
  if (Object.hasOwn(LOCALE_LOADERS, lang) && lang !== currentLanguage) {
    currentLanguage = lang
    try {
      localStorage.setItem(STORAGE_KEY_LANG, lang)
    } catch {}
    notifyListeners()
    // English renders until the chunk lands, then every subscriber re-renders translated
    void ensureLocaleLoaded(lang)
  }
}

/**
 * Switches language and resolves once its strings are in memory, so a caller can read `t()`
 * immediately after. `setLanguage` alone paints English for the few ms the chunk takes, which is
 * what a player sees; a test has no such grace period and would assert the fallback.
 */
export async function switchLanguage(lang: SupportedLanguage): Promise<void> {
  setLanguage(lang)
  await ensureLocaleLoaded(lang)
}

export function getCardLanguage(): string {
  return currentCardLanguage
}

export function setCardLanguage(langCode: string): void {
  if (langCode !== currentCardLanguage) {
    currentCardLanguage = langCode
    try {
      localStorage.setItem(STORAGE_KEY_CARD_LANG, langCode)
    } catch {}
    notifyListeners()
  }
}

function subscribe(callback: () => void) {
  listeners.add(callback)
  return () => {
    listeners.delete(callback)
  }
}

function getStoreSnapshot(): string {
  return `${currentLanguage}:${currentCardLanguage}:${storeVersion}`
}

/**
 * Type-safe string translation path accessor.
 * Supports both t('game', 'concede') and t('game.concede') formats.
 */
export function t<K1 extends keyof TranslationSchema, K2 extends keyof TranslationSchema[K1]>(
  category: K1,
  key: K2,
  params?: Record<string, string | number>,
): string
export function t(path: string, params?: Record<string, string | number>): string
export function t(
  pathOrCat: string,
  keyOrParams?: string | Record<string, string | number>,
  params?: Record<string, string | number>,
): string {
  let path = pathOrCat
  let effectiveParams = params

  if (typeof keyOrParams === 'string') {
    path = `${pathOrCat}.${keyOrParams}`
  } else if (typeof keyOrParams === 'object' && keyOrParams !== null) {
    effectiveParams = keyOrParams
  }

  const parts = path.split('.')
  // until a language's chunk has arrived this is English, and the notifyListeners() in
  // ensureLocaleLoaded re-renders everything with the real strings
  let current: unknown = localeOf(currentLanguage)

  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = (current as Record<string, unknown>)[part]
    } else {
      // Fallback to English or key if missing
      let fallback: unknown = en
      for (const p of parts) {
        if (fallback && typeof fallback === 'object' && p in fallback) {
          fallback = (fallback as Record<string, unknown>)[p]
        } else {
          return path
        }
      }
      current = fallback
      break
    }
  }

  if (typeof current !== 'string') return path

  if (effectiveParams) {
    const params = effectiveParams
    return current.replace(/\{(\w+)\}/g, (match, k: string) => (Object.hasOwn(params, k) ? String(params[k]) : match))
  }

  return current
}

/**
 * Automatically translates known backend/gateway error phrases or keys to the active language.
 * @param action - originating gateway action (joinTable, createTable, etc) to pick the right FAILED fallback
 */
export function translateError(error: string | null | undefined, action?: string, errorCode?: string): string {
  if (!error && !errorCode) return ''
  if (error && String(error).trim() === 'FAILED' && errorCode && errorCode !== 'FAILED') {
    return translateError(errorCode, action)
  }
  if (!error && errorCode) {
    return translateError(errorCode, action)
  }
  const str = String(error).trim().replace(/^(join table|join tournament|create table|create tournament)[\s:]+/i, '')
  const lower = str.toLowerCase()
  const joinFailedLower = t('errors.join_table_failed').toLowerCase()
  const createFailedLower = t('errors.create_table_failed').toLowerCase()
  if (lower.startsWith(joinFailedLower + ':') || lower.startsWith(createFailedLower + ':')) {
    return str
  }

  const isJoin = action === 'joinTable' || action === 'joinTournamentTable'
  const isCreate = action === 'createTable' || action === 'createTournamentTable'
  const joinFailed = t('errors.join_table_failed')
  const createFailed = t('errors.create_table_failed')
  const prefixFor = (detail: string) => `${(isJoin ? joinFailed : isCreate ? createFailed : createFailed)}: ${detail}`

  if (action === 'removeTable') {
    if (str === 'NOT_AUTHORIZED' || lower.includes('only the table owner')) return t('errors.remove_table_not_owner')
    if (str === 'FAILED' || lower === 'failed' || lower === 'command failed') return t('errors.remove_table_failed')
  }
  if (action === 'leaveTable' && (str === 'FAILED' || lower === 'failed' || lower === 'command failed')) {
    return t('errors.leave_table_started')
  }
  if (lower.includes('login fallido') || lower.includes('login failed') || lower.includes('invalid username or password') || lower.includes('can\'t receive server state')) {
    return t('errors.login_failed')
  }
  if (lower.includes('no se pudo conectar al proxy') || lower.includes('failed to connect to proxy') || lower.includes('unable to connect') || lower.includes('websocket')) {
    return t('errors.proxy_connection_failed')
  }
  if (lower.includes('table full') || lower.includes('mesa llena') || lower.includes('full table')) {
    return t('errors.table_full')
  }
  if (lower.includes('table not found') || lower.includes('mesa no encontrada') || lower.includes('no existe')) {
    return t('errors.table_not_found')
  }
  if (lower.includes('invalid password') || lower.includes('password incorrect') || lower.includes('contraseña incorrecta')) {
    return t('errors.invalid_password')
  }
  if (lower.includes('timeout') || lower.includes('tiempo de espera agotado')) {
    return t('errors.timeout')
  }
  if (lower.includes('no se pudo crear la mesa') || lower.includes('failed to create table')) {
    return t('errors.create_table_failed')
  }
  if (lower.includes('no se pudo unir') || lower.includes('failed to join') || lower.includes('rechazó la unión')) {
    return t('errors.join_table_failed')
  }
  if (lower.includes('debes indicar al menos un set') || lower.includes('at least one set')) {
    return t('errors.draft_no_sets')
  }
  if (lower.includes('no se pudieron reconocer cartas') || lower.includes('could not recognize cards')) {
    return t('errors.deck_parse_failed')
  }
  if (lower.includes('no se pudo leer el archivo') || lower.includes('could not read')) {
    return t('errors.deck_read_failed')
  }
  if (lower.includes('card not found') || str === 'CARD_NOT_FOUND') {
    return lower.includes('card not found') ? prefixFor(str) : t('errors.card_not_found')
  }

  if (lower.includes('quit ratio') || str === 'QUIT_RATIO' || lower.includes('quit_ratio')) {
    return lower.includes('quit ratio') ? prefixFor(str) : t('errors.quit_ratio')
  }
  if (lower.includes('minimum rating') || lower.includes('rating') && lower.includes('lower than') || str === 'RATING') {
    return lower.includes('rating') ? prefixFor(str) : t('errors.rating_too_low')
  }
  if (lower.includes('not started tables') || lower.includes('too much') && lower.includes('started') || str === 'TABLE_LIMIT') {
    return lower.includes('not started') ? prefixFor(str) : t('errors.table_limit')
  }
  if (lower.includes('invalid deck') || lower.includes('no valid deck') || lower.includes('deck is not valid') || lower.includes('must contain') || lower.includes('too few cards') || lower.includes('deckvalidator') || str === 'INVALID_DECK' || lower.includes('cantidad') && lower.includes('mazo')
      || lower.includes('too powerful') || lower.includes('power level') || lower.includes('requested no') || lower.includes('appropriate for the selected format') || lower.includes('select a deck that is appropriate') || lower.includes('no valid deck selected')) {
    const verbose = lower.includes('invalid deck') || lower.includes('no valid deck') || lower.includes('too powerful') || lower.includes('power level') || lower.includes('requested no') || lower.includes('appropriate')
    return verbose ? prefixFor(str) : t('errors.invalid_deck')
  }
  if (lower.includes('wrong password') || lower.includes('invalid password') || str === 'PASSWORD') {
    if (/^(wrong|invalid) password[.!]?$/i.test(str)) return t('errors.invalid_password')
    return lower.includes('wrong password') ? prefixFor(str) : t('errors.invalid_password')
  }
  if (lower.includes('no available seats') || lower.includes('table is full') || lower.includes('can join a table only') || lower.includes("player can't join") || lower.includes('could not create player') || str === 'SEAT') {
    const verbose = lower.includes('no available seats') || lower.includes('player can\'t join') || lower.includes('can join a table only') || lower.includes('could not create')
    return verbose ? prefixFor(str) : t('errors.table_full')
  }
  if (lower.includes('invalid deck type') || lower.includes('decktype') || str === 'INVALID_DECK_TYPE') {
    return `${t('errors.create_table_failed')}: ${t('errors.invalid_deck_type')}`
  }
  if (lower.includes('invalid game type') || lower.includes('gametype') || str === 'INVALID_GAME_TYPE') {
    return `${t('errors.create_table_failed')}: ${t('errors.invalid_game_type')}`
  }
  if (str === 'FAILED' || lower === 'failed') {
    if (action === 'joinTable' || action === 'joinTournamentTable' || action === 'joinTournament' || action === 'joinDraft') return t('errors.join_table_failed')
    if (action === 'watchTable' || action === 'watchTournamentTable') return t('errors.table_not_found')
    if (action === 'startMatch' || action === 'startTournament') return t('errors.start_game_failed')
    return t('errors.create_table_failed')
  }

  // If path exists in translations (e.g. 'errors.create_table_failed')
  if (str.startsWith('errors.')) {
    return t(str)
  }

  return str
}

/** `t` called with a key built at runtime (from server text, a prompt kind...). */
export type DynamicT = (category: keyof TranslationSchema, key: string, params?: Record<string, string | number>) => string

/**
 * The same `t`, typed for keys the compiler cannot check. Safe at runtime: an unknown key
 * answers its own path, like any missing translation.
 */
export function dynamicT(fn: typeof t): DynamicT {
  return fn as unknown as DynamicT
}

export function plural(category: keyof TranslationSchema, key: string, count: number, params?: Record<string, string | number>): string {
  const rule = new Intl.PluralRules(toBcp47Locale(currentLanguage)).select(count)
  const strings = (localeOf(currentLanguage) as unknown as Record<string, Record<string, unknown>>)[category]
  const form = [`${key}_${rule}`, `${key}_other`, key].find((name) => typeof strings[name] === 'string') ?? key
  return t(`${category}.${form}`, { count, ...params })
}

export function useTranslation() {
  useSyncExternalStore(subscribe, getStoreSnapshot, getStoreSnapshot)

  const changeLanguage = useCallback((newLang: SupportedLanguage) => {
    setLanguage(newLang)
  }, [])

  const changeCardLanguage = useCallback((newCardLang: string) => {
    setCardLanguage(newCardLang)
  }, [])

  // `t` is module-level and stable; the subscription above is what re-renders on a language change
  const translate = t

  const errorTranslator = useCallback((err: string | null | undefined, action?: string, errorCode?: string) => {
    return translateError(err, action, errorCode)
  }, [])

  return {
    t: translate,
    tError: errorTranslator,
    lang: currentLanguage,
    cardLang: currentCardLanguage,
    setLanguage: changeLanguage,
    setCardLanguage: changeCardLanguage,
    languages: LANGUAGES,
    cardLanguages: CARD_LANGUAGES,
  }
}
