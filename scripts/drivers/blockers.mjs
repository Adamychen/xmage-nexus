import { pathToFileURL } from 'node:url'
import { runRecorder } from '../rec-lib.mjs'

const HUMAN_DECK = {
  name: 'Mage Web blockers rec',
  cards: [
    { cardName: 'Forest', setCode: 'iko', cardNumber: '272', amount: 4 },
    { cardName: 'Elvish Mystic', setCode: 'm14', cardNumber: '169', amount: 1 },
    { cardName: 'Forest', setCode: 'iko', cardNumber: '272', amount: 55 },
  ],
  sideboard: [],
}

const SIM_DECK = {
  name: 'Mage Sim mystics',
  cards: [
    { cardName: 'Forest', setCode: 'iko', cardNumber: '272', amount: 4 },
    { cardName: 'Elvish Mystic', setCode: 'm14', cardNumber: '169', amount: 2 },
    { cardName: 'Forest', setCode: 'iko', cardNumber: '272', amount: 54 },
  ],
  sideboard: [],
}

function firstAttacker(gv) {
  for (const group of gv?.combat ?? []) {
    const ids = Object.keys(group?.attackers ?? {})
    if (ids.length) return ids[0]
  }
  return null
}

export function makeBlockersDriver() {
  return {
    name: 'blockers',
    outFile: false,
    deck: HUMAN_DECK,
    simDeck: SIM_DECK,
    gameType: 'Constructed - Pioneer',
    maxMs: 420_000,
    _landTurn: -1,
    _mystic: false,
    _blockedTurn: -1,
    _declared: false,
    onSelect(ctx) {
      const gv = ctx.gv
      const me = ctx.me
      if (!me || me.hasPriority !== true) return
      if (gv.step === 'DECLARE_BLOCKERS' && me.isActive !== true && this._blockedTurn !== gv.turn) {
        const attacker = firstAttacker(gv)
        const blocker = Object.values(me.battlefield ?? {}).find((c) => /elvish mystic/i.test(c?.name ?? '') && !c.tapped)
        if (attacker && blocker) {
          this._blockedTurn = gv.turn
          ctx.sendAction('sendPlayerUUID', { gameId: ctx.gameId, value: blocker.id })
          ctx.log('onSelect: blocker', blocker.name)
          setTimeout(() => {
            ctx.sendAction('sendPlayerUUID', { gameId: ctx.gameId, value: attacker })
            ctx.log('onSelect: block attacker', attacker)
          }, 300)
          setTimeout(() => {
            ctx.sendAction('sendPlayerBoolean', { gameId: ctx.gameId, value: false })
            this._declared = true
            ctx.log('onSelect: confirm blockers (done)')
          }, 700)
          return
        }
      }
      const isMyMain = me.isActive === true && (gv.phase === 'PRECOMBAT_MAIN' || gv.phase === 'POSTCOMBAT_MAIN')
      if (!isMyMain) {
        ctx.pass()
        return
      }
      const turn = gv.turn ?? 0
      if (turn !== this._landTurn) {
        const land = ctx.playLand()
        if (land) {
          this._landTurn = turn
          return
        }
      }
      if (!this._mystic && ctx.cardInHand('Elvish Mystic') && ctx.untappedMana() >= 1) {
        this._mystic = true
        ctx.playCardByName('Elvish Mystic')
        return
      }
      ctx.pass()
    },
    afterCaptureDelayMs: 1500,
    captureWhen() {
      return this._declared
    },
  }
}

export const drivers = { blockers: makeBlockersDriver }

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runRecorder(makeBlockersDriver())
}
