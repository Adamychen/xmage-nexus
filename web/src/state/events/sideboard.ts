import * as cmds from '../../net/commands'
import { getState, setState, addLog } from '../state'
import type { SideboardCard, SideboardDraft, SideboardScreenState } from '../state'
import { t as tStatic, translateError } from '../../i18n'
import { awaitCardMeta } from '../../cards/cardImages'
import { holdSideboardOffScreen } from '../matches'
import type { Snapshot } from './context'

type RawCards = Record<string, Record<string, unknown>>

function resolveCards(cards: RawCards): Promise<SideboardCard[]> {
  return Promise.all(Object.entries(cards).map(async ([id, sc]) => {
    const setCode = String(sc.expansionSetCode ?? '')
    const cardNumber = String(sc.cardNumber ?? '')
    const meta = await awaitCardMeta(setCode, cardNumber)
    return {
      instanceId: id,
      setCode,
      cardNumber,
      name: meta?.name ?? `${setCode || '?'}/${cardNumber || '?'}`,
    }
  }))
}

export async function buildSideboardScreen(data: unknown): Promise<SideboardScreenState | null> {
  const d = (data ?? {}) as {
    deck?: { name?: string; cards?: RawCards; sideboard?: RawCards }
    currentTableId?: string
    parentTableId?: string
    time?: number
    flag?: boolean
  }
  const tableId = d.currentTableId
  if (!tableId) return null
  const receivedAt = Date.now()
  const [maindeck, sideboard] = await Promise.all([resolveCards(d.deck?.cards ?? {}), resolveCards(d.deck?.sideboard ?? {})])
  return {
    deckName: d.deck?.name ?? tStatic('decks', 'import_placeholder'),
    maindeck,
    sideboard,
    tableId,
    parentTableId: d.parentTableId ?? null,
    timeLeft: d.time ?? 180,
    receivedAt,
    limited: d.flag === true,
  }
}

function groupCards(cards: SideboardCard[]) {
  const map = new Map<string, { cardName: string; setCode: string; cardNumber: string; amount: number }>()
  for (const c of cards) {
    const key = `${c.name}|${c.setCode}|${c.cardNumber}`
    const existing = map.get(key)
    if (existing) existing.amount++
    else map.set(key, { cardName: c.name, setCode: c.setCode, cardNumber: c.cardNumber, amount: 1 })
  }
  return Array.from(map.values())
}

const submittedScreens = new WeakSet<SideboardScreenState>()

const drafts = new WeakMap<SideboardScreenState, SideboardDraft>()

export function noteSideboardDraft(screen: SideboardScreenState, draft: SideboardDraft): void {
  drafts.set(screen, draft)
}

export function withSideboardDraft(screen: SideboardScreenState): SideboardScreenState {
  const draft = drafts.get(screen)
  return draft ? { ...screen, draft } : screen
}

export function noteSideboardSubmitted(screen: SideboardScreenState): void {
  submittedScreens.add(screen)
}

export function wasSideboardSubmitted(screen: SideboardScreenState): boolean {
  return submittedScreens.has(screen)
}

export function submitSideboard(screen: SideboardScreenState): void {
  const deck = { name: screen.deckName, cards: groupCards(screen.maindeck), sideboard: groupCards(screen.sideboard) }
  void cmds.submitDeck(screen.tableId, deck).then((res) => {
    if (res.ok) {
      noteSideboardSubmitted(screen)
    } else {
      const detail = typeof res.error === 'string' ? res.error : 'submitDeck'
      addLog('error', `Auto-submit de sideboard falló: ${detail}`)
      setState({ error: translateError(detail, 'submitDeck') })
    }
  })
}

export function handleSideboard(data: unknown, s: Snapshot): void {
  void buildSideboardScreen(data).then((screen) => {
    if (!screen) return
    if (holdSideboardOffScreen(screen)) return
    // Si el diálogo "partida perdida, el match continúa" sigue en pantalla sin
    // cerrar (el jugador aún no le dio a "Cerrar"), no lo tapemos con el
    // sideboard de golpe: se retiene y `clearGameEnd` lo promueve al cerrarlo.
    if (getState().gameEnd) {
      setState({ pendingSideboardScreen: screen })
    } else {
      setState({ sideboardScreen: screen, gameEnd: null })
    }
    addLog('partida', `Sideboard: ${screen.maindeck.length} main / ${screen.sideboard.length} side — tienes ${screen.timeLeft}s para ajustar`)
    if (s.settings.autoSubmitSideboard) submitSideboard(screen)
  })
}
