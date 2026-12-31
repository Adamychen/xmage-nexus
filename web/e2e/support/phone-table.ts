import type { Page } from '@playwright/test'

const card = (id: string, name: string, type: string) => ({ id, name, displayName: name, parentId: id, cardTypes: [type], manaValue: 1, expansionSetCode: '', cardNumber: '0' })

/** Every rival with what competes for the width of its row: a long name, a life of three digits, a counter, a clock and a Commander library. */
export function table(rivals: number, colours: number, revealed = false) {
  const players = ['Alice', 'Bartolomeo', 'Jemoer', 'Luxor'].slice(0, rivals + 1).map((name, i) => {
    const id = `p${i + 1}`
    const pool = Object.fromEntries(['white', 'blue', 'black', 'red', 'green', 'colorless'].map((c, k) => [c, i > 0 && k < colours ? 2 : 0]))
    return {
      playerId: id, name, life: 100, controlled: i === 0, isActive: i === 0, hasPriority: i === 0, isHuman: true, hasLeft: false,
      battlefield: { [`${id}-l`]: card(`${id}-l`, 'Forest', 'LAND'), [`${id}-c`]: { ...card(`${id}-c`, 'Grizzly Bears', 'CREATURE'), power: '2', toughness: '2' } },
      graveyard: Object.fromEntries(Array.from({ length: 12 }, (_, k) => [`${id}-g${k}`, card(`${id}-g${k}`, 'Opt', 'INSTANT')])),
      exile: { [`${id}-x`]: card(`${id}-x`, 'Shock', 'INSTANT') }, handCount: 7, libraryCount: 100, counters: [{ name: 'poison', count: 5 }],
      priorityTimeLeftSecs: 1800, bufferTimeLeft: 15, commandList: [], designationNames: [], topCard: i === 1 && revealed ? card('top', 'Primeval Titan', 'CREATURE') : null, manaPool: pool, timers: {},
    }
  })
  return {
    players, myPlayerId: 'p1', myHand: { h1: card('h1', 'Island', 'LAND') }, opponentHands: {}, watchedHands: {},
    turn: 4, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN', activePlayerId: 'p1', activePlayerName: 'Alice', priorityPlayerName: 'Alice',
    stack: {}, combat: [], canPlayObjects: {}, revealed: [], exiles: {},
  }
}

export async function show(page: Page, game: object, panel = false) {
  await page.evaluate(({ game, panel }) => {
    const store = (globalThis as unknown as { __mageStore: { getState: () => { settings: object }; setState: (s: unknown) => void } }).__mageStore
    store.setState({ phase: 'game', gameId: 'g1', settings: { ...store.getState().settings, boardSpotlight: panel }, game })
  }, { game, panel })
}
