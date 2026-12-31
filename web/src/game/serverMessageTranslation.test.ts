import { describe, it, expect } from 'vitest'
import { localizeServerMessage, localizeOptionLabel, localizeGameEndMessage } from './serverMessageTranslation'
import { es } from '../i18n/locales/es'

function t(ns: string, key: string, params?: Record<string, string | number>): string {
  let val = (es as any)[ns]?.[key] ?? key
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      val = val.replaceAll(`{${k}}`, String(v))
    }
  }
  return val
}

describe('serverMessageTranslation', () => {
  it('localizes pay mana costs', () => {
    expect(localizeServerMessage('Pay {1}{R}', t as any)).toBe('Pagar maná {1}{R}')
    expect(localizeServerMessage('Pay {0}', t as any)).toBe('Pagar maná {0}')
    expect(localizeServerMessage('Pay {R} Lightning Bolt.', t as any)).toBe('Pagar maná {R} · Lightning Bolt')
  })

  it('localizes pay mana with a card name attached without a space (server HTML payload)', () => {
    expect(localizeServerMessage('Pay {R} Raging Goblin', t as any)).toBe('Pagar maná {R} · Raging Goblin')
    expect(
      localizeServerMessage("Pay {R}<div style='font-size:11pt'><font color='#FF6347' object_id='a'>Raging Goblin</font> [ab1]</div>", t as any),
    ).toBe("Pagar maná {R} · <div style='font-size:11pt'><font color='#FF6347' object_id='a'>Raging Goblin</font> [ab1]</div>")
  })

  it('localizes pay life prompt', () => {
    expect(localizeServerMessage('Pay 2 life?', t as any)).toBe('¿Pagar 2 vidas?')
    expect(localizeServerMessage('Pay 3 life', t as any)).toBe('¿Pagar 3 vidas?')
  })

  it('localizes select target messages', () => {
    expect(localizeServerMessage('Select a target', t as any)).toBe('Elige objetivo')
    expect(localizeServerMessage('Choose a target', t as any)).toBe('Elige objetivo')
    expect(localizeServerMessage('Select any target', t as any)).toBe('Elige objetivo')
    expect(localizeServerMessage('Select target for Lightning Bolt', t as any)).toBe('Elige objetivo: Lightning Bolt')
    expect(localizeServerMessage('Select target creature', t as any)).toBe('Elige objetivo (creature)')
  })

  it('localizes starting player prompt', () => {
    expect(localizeServerMessage('Choose starting player', t as any)).toBe('Haz clic en tu avatar o en el oponente')
    expect(localizeServerMessage('Who will go first?', t as any)).toBe('Haz clic en tu avatar o en el oponente')
  })

  it('localizes mulligan prompts', () => {
    expect(localizeServerMessage('Take a mulligan?', t as any)).toBe('Hacer Mulligan?')
    expect(localizeServerMessage('Mulligan down to 6 cards?', t as any)).toBe('Hacer Mulligan (6)')
    expect(localizeServerMessage('Mulligan <font color=#ffff00>down to 6 cards</font>?', t as any)).toBe('Hacer Mulligan (6)')
    expect(localizeServerMessage('Select a card to put on the bottom of your library', t as any)).toBe('Elige cartas para poner en el fondo de tu biblioteca')
    expect(localizeServerMessage('Select 2 cards to put on the bottom of your library', t as any)).toBe('Elige cartas para poner en el fondo de tu biblioteca (2)')
  })

  it('localizes game end messages', () => {
    expect(localizeGameEndMessage('You won the game on turn 1.', t as any)).toBe('Has ganado la partida en el turno 1')
    expect(localizeGameEndMessage('sim-000001-670 won the game on turn 2.', t as any)).toBe('sim-000001-670 gana la partida en el turno 2')
    expect(localizeGameEndMessage('sim-000001-670 has won the game on turn 3.', t as any)).toBe('sim-000001-670 gana la partida en el turno 3')
    expect(localizeGameEndMessage('You lost the game on turn 2.', t as any)).toBe('Has perdido la partida en el turno 2')
    expect(localizeGameEndMessage('Game is a draw on Turn 9.', t as any)).toBe('La partida termina en empate en el turno 9')
    expect(localizeGameEndMessage('Game is a draw', t as any)).toBe('La partida termina en empate')
    expect(localizeGameEndMessage('You won the match!', t as any)).toBe('Has ganado el match')
    expect(localizeGameEndMessage('sim-000001-670 won the match!', t as any)).toBe('sim-000001-670 gana el match')
  })

  it('localizes game end messages without a turn and with a match score (gallery captures)', () => {
    expect(localizeGameEndMessage('Bartholomew-Montgomery-Fitzwilliam-III has won the game', t as any)).toBe('Bartholomew-Montgomery-Fitzwilliam-III gana la partida')
    expect(localizeGameEndMessage('sim-000001-670 has lost the game', t as any)).toBe('sim-000001-670 pierde la partida')
    expect(localizeGameEndMessage('You have won the game', t as any)).toBe('Has ganado la partida')
    expect(localizeGameEndMessage('You have lost the game', t as any)).toBe('Has perdido la partida')
    expect(localizeGameEndMessage('Alejandro-de-la-Vega-Fernández-Castillo has won the match 2-1', t as any)).toBe('Alejandro-de-la-Vega-Fernández-Castillo gana el match 2-1')
    expect(localizeGameEndMessage('You have won the match 2-1', t as any)).toBe('Has ganado el match 2-1')
  })

  it('localizes discard messages', () => {
    expect(localizeServerMessage('Choose a card for them to discard', t as any)).toBe('Elige una carta para descartar')
    expect(localizeServerMessage('Choose a card to discard', t as any)).toBe('Elige una carta para descartar')
    expect(localizeServerMessage('Select a card to discard', t as any)).toBe('Elige una carta para descartar')
    expect(localizeServerMessage('Discard down to 7 cards', t as any)).toBe('Elige una carta para descartar (7)')
  })

  it('localizes mode, color, and player choices', () => {
    expect(localizeServerMessage('Choose a mode', t as any)).toBe('Elige modo')
    expect(localizeServerMessage('Choose one', t as any)).toBe('Elige modo (1)')
    expect(localizeServerMessage('Choose two', t as any)).toBe('Elige modo (2)')
    expect(localizeServerMessage('Choose a color', t as any)).toBe('Elige un color')
    expect(localizeServerMessage('Choose a player', t as any)).toBe('Elige jugador')
  })

  it('localizes combat declarations', () => {
    expect(localizeServerMessage('Declare attackers', t as any)).toBe('Declara atacantes')
    expect(localizeServerMessage('Declare blockers', t as any)).toBe('Declara bloqueadores')
  })

  it('localizes voting prompts (Council\'s Judgment) and drops the step suffix (the kicker shows it)', () => {
    expect(localizeServerMessage('Vote for a permanent — Step 1 of 2', t as any)).toBe('Vota por un permanente')
    expect(localizeServerMessage('Vote for a permanent — Step 2 of 2', t as any)).toBe('Vota por un permanente')
    expect(localizeServerMessage('Vote for a creature', t as any)).toBe('Vota por una criatura')
    expect(localizeServerMessage('Vote for an artifact', t as any)).toBe('Vota por un artefacto')
    expect(localizeServerMessage('Vote for a player', t as any)).toBe('Vota por un jugador')
    expect(localizeServerMessage('Vote for a card to exile', t as any)).toBe('Vote for a card to exile')
  })

  it('localizes option labels', () => {
    expect(localizeOptionLabel('Yes', t as any)).toBe('Sí')
    expect(localizeOptionLabel('No', t as any)).toBe('No')
    expect(localizeOptionLabel('Keep hand', t as any)).toBe('Mantener Mano')
    expect(localizeOptionLabel('Mulligan', t as any)).toBe('Hacer Mulligan')
    expect(localizeOptionLabel('White', t as any)).toBe('Blanco')
    expect(localizeOptionLabel('Blue', t as any)).toBe('Azul')
    expect(localizeOptionLabel('Black', t as any)).toBe('Negro')
    expect(localizeOptionLabel('Red', t as any)).toBe('Rojo')
    expect(localizeOptionLabel('Green', t as any)).toBe('Verde')
    expect(localizeOptionLabel('Cancel', t as any)).toBe('Cancelar')
    expect(localizeOptionLabel('Custom Card', t as any)).toBe('Custom Card')
  })
})
