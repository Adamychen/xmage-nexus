// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import ActionButton from './ActionButton'
import { makeGameView, makePlayer } from '../__fixtures__/gameViews'
import { setLanguage } from '../i18n'
import { setState } from '../state/state'
import type { FeedbackPrompt } from './feedback'

const SIM_NAME = 'sim-000040'

const alice = (hasPriority: boolean) =>
  makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority })
const sim = (hasPriority: boolean) =>
  makePlayer({ playerId: 'p2', name: SIM_NAME, hasPriority })

function renderButton(game: ReturnType<typeof makeGameView>, canPass: boolean) {
  return render(
    <ActionButton
      game={game}
      feedback={null}
      gameId="g-1"
      canPass={canPass}
      onPass={vi.fn()}
      onSkip={vi.fn()}
    />,
  )
}

describe('ActionButton con prioridad controlada', () => {
  beforeEach(() => {
    setLanguage('en')
  })
  afterEach(() => {
    cleanup()
  })

  it('habilita el paso y muestra "You control <name>\'s turn"', () => {
    const game = makeGameView({
      players: [alice(false), sim(true)],
      opponentHands: { [SIM_NAME]: { 'oh-1': { id: 'oh-1', name: 'Lightning Bolt' } } },
      activePlayerName: SIM_NAME,
      priorityPlayerName: SIM_NAME,
    })
    const { getByRole, getByText } = renderButton(game, true)
    const btn = getByRole('button', { name: /Pass Priority/ }) as HTMLButtonElement
    expect(btn.disabled).toBe(false)
    expect(getByText("You control sim-000040's turn")).not.toBeNull()
  })

  it('without control, foreign priority shows who we are waiting for', () => {
    const game = makeGameView({
      players: [alice(false), sim(true)],
      activePlayerName: SIM_NAME,
      priorityPlayerName: SIM_NAME,
    })
    const { getByRole, getByTestId } = renderButton(game, false)
    const btn = getByRole('button', { name: new RegExp(`Waiting for ${SIM_NAME}`) }) as HTMLButtonElement
    expect(btn.disabled).toBe(true)
    expect(getByTestId('waiting-clock').textContent).toContain('thinking 0:00')
  })

  it('con mi propia prioridad no aparece el sublabel de control', () => {
    const game = makeGameView({
      players: [{ ...alice(true), isActive: true }, sim(false)],
      opponentHands: { [SIM_NAME]: { 'oh-1': { id: 'oh-1', name: 'Lightning Bolt' } } },
      activePlayerName: 'Alice',
      priorityPlayerName: 'Alice',
    })
    const { queryByText, getByRole } = renderButton(game, true)
    expect(getByRole('button', { name: /To combat/ })).not.toBeNull()
    expect(queryByText(/You control/)).toBeNull()
  })

  it('CMB-11: a combat attack window labels the confirm button from the prompt flag, not the translated title', () => {
    const game = makeGameView({ players: [alice(true), sim(false)] })
    const feedback: FeedbackPrompt = {
      method: 'GAME_SELECT',
      gameId: 'g-1',
      title: 'Déclaration des attaquants',
      message: 'Declare attackers',
      mode: 'combat',
      options: [],
      min: 0,
      max: 0,
      required: true,
      isDeclaringAttackers: true,
    }
    const { getByRole, queryByRole } = render(
      <ActionButton
        game={game}
        feedback={feedback}
        gameId="g-1"
        canPass
        onPass={vi.fn()}
        onSkip={vi.fn()}
      />,
    )
    // CMB-11: con nada declarado el botón es la salida ("No attacks"), no el confirmar
    expect(getByRole('button', { name: /No attacks/i })).not.toBeNull()
    expect(queryByRole('button', { name: /Confirm/i })).toBeNull()

    setState({ combat: { mode: 'attack', selectable: [], special: false, chosen: ['c-1'] } })
    cleanup()
    const picked = render(
      <ActionButton
        game={game}
        feedback={feedback}
        gameId="g-1"
        canPass
        onPass={vi.fn()}
        onSkip={vi.fn()}
      />,
    )
    expect(picked.getByRole('button', { name: /Confirm Attackers/ })).not.toBeNull()
    expect(picked.queryByRole('button', { name: /Confirm Blockers/ })).toBeNull()
    setState({ combat: null })
  })
})
