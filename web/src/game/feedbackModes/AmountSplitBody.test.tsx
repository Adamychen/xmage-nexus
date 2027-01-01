import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GenericDialog from './GenericDialog'
import { useFeedbackForm } from '../useFeedbackForm'
import { parseFeedback, type FeedbackPrompt } from '../feedback'
import * as cmds from '../../net/commands'
import { getState } from '../../state/state'
import { setState } from '../../state/store'
import { switchLanguage } from '../../i18n'

vi.mock('../../net/commands', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../net/commands')>()),
  sendPlayerString: vi.fn(async () => ({ ok: true })),
  sendPlayerBoolean: vi.fn(async () => ({ ok: true })),
}))

const uuid = (n: number) => `b10c000${n}-0000-4000-8000-000000000002`
const ATTACKER = 'a7700000-0000-4000-8000-000000000001'
const logName = (id: string, name: string) => `<font color='#90EE90' object_id='${id}'>${name}</font> [${id.slice(0, 3)}]`

function Live() {
  return <GenericDialog form={useFeedbackForm()} />
}

function open(data: Record<string, unknown>, game: unknown = null) {
  const prompt = parseFeedback('GAME_GET_MULTI_AMOUNT', 'g1', data) as FeedbackPrompt
  setState({ feedback: prompt, game: game as never })
  return render(<Live />)
}

/** An 8/8 blocked by three 1/1 Rabbits, as `CombatGroup` asks it. */
function openRabbits(trample: boolean) {
  const cards = Object.fromEntries([0, 1, 2].map((n) => [uuid(n), { id: uuid(n), name: 'Rabbit Token', power: '1', toughness: '1', damage: 0, cardTypes: ['CREATURE'] }]))
  const header = `Assign combat damage among creatures blocking ${logName(ATTACKER, 'Terra Stomper')}, P/T: 8/8`
  return open({
    min: trample ? 3 : 8,
    max: 8,
    messages: [0, 1, 2].map((n) => ({ message: `${logName(uuid(n), 'Rabbit Token')}, P/T: 1/1`, min: 0, max: 8, defaultValue: !trample && n === 0 ? 6 : 1 })),
    options: trample
      ? { title: 'Assign combat damage (with trample)', header: `${header} (Unassigned damage tramples through)` }
      : { title: 'Assign combat damage', header },
  }, { players: [{ playerId: 'sim', battlefield: cards }], combat: [{ attackers: { [ATTACKER]: {} }, blockers: cards, defenderName: 'Alice' }] })
}

const rows = () => screen.getAllByRole('listitem')
const value = (n: number) => within(rows()[n]).getByRole('spinbutton')
const values = () => rows().map((_, n) => Number(value(n).getAttribute('aria-valuenow')))
const more = (n: number) => within(rows()[n]).getByRole('button', { name: /Increase/ }) as HTMLButtonElement
const less = (n: number) => within(rows()[n]).getByRole('button', { name: /Decrease/ }) as HTMLButtonElement
const all = (n: number) => within(rows()[n]).getByRole('button', { name: /^All to/ })
const confirm = () => screen.getByRole('button', { name: 'Confirm' }) as HTMLButtonElement
const total = () => screen.getByTestId('split-total').textContent

beforeEach(async () => {
  await switchLanguage('en')
  vi.mocked(cmds.sendPlayerString).mockClear()
})

afterEach(() => {
  cleanup()
  setState({ feedback: null, game: null, pointedCardId: null })
})

describe('CMB-8 sharing out combat damage', () => {
  it('CMB-8: says who deals how much and to whom, instead of "Choose an option"', () => {
    openRabbits(false)
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Assign combat damage')
    expect(screen.getByText('Terra Stomper (8/8) assigns 8 damage among the creatures blocking it.')).toBeTruthy()
    expect(screen.queryByText('Choose an option')).toBeNull()
  })

  it('CMB-8: the sum can never go over the damage there is', () => {
    openRabbits(false)
    expect(values()).toEqual([6, 1, 1])
    expect([0, 1, 2].map((n) => more(n).disabled)).toEqual([true, true, true])
    fireEvent.click(less(0))
    expect(total()).toContain('Assigned: 7 of 8')
    fireEvent.click(more(2))
    fireEvent.click(more(2))
    expect(values()).toEqual([5, 1, 2])
    fireEvent.keyDown(value(1), { key: '9' })
    fireEvent.keyDown(value(1), { key: 'ArrowUp' })
    expect(values()).toEqual([5, 1, 2])
  })

  it('CMB-8: without trample Confirm waits for all of it, and the dialog says why in place', async () => {
    openRabbits(false)
    fireEvent.click(less(0))
    expect(confirm().disabled).toBe(true)
    expect(total()).toContain('Left: 1Assign all of it to confirm.')
    fireEvent.keyDown(value(0), { key: 'Enter' })
    expect(cmds.sendPlayerString).not.toHaveBeenCalled()
    fireEvent.click(more(1))
    expect(confirm().disabled).toBe(false)
    await act(async () => { fireEvent.click(confirm()) })
    expect(cmds.sendPlayerString).toHaveBeenCalledWith('5 2 1', 'g1')
  })

  it('CMB-8: with trample the rest goes to the defender, live, once the blockers have their least', () => {
    openRabbits(true)
    expect(screen.getByText(/What you leave unassigned tramples through to Alice\./)).toBeTruthy()
    expect(screen.getByTestId('split-rest').textContent).toBe('Tramples through to Alice: 5')
    fireEvent.click(more(0))
    expect(screen.getByTestId('split-rest').textContent).toBe('Tramples through to Alice: 4')
    expect(confirm().disabled).toBe(false)
    fireEvent.click(less(0))
    fireEvent.click(less(0))
    expect(confirm().disabled).toBe(true)
    expect(total()).toContain('The blockers must get at least 3 in total')
    expect(total()).not.toContain('Tramples through to')
  })

  it('CMB-8: all to one row, and back to the split of the server', () => {
    openRabbits(false)
    fireEvent.click(all(2))
    expect(values()).toEqual([0, 0, 8])
    expect(all(2).getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Default split' }))
    expect(values()).toEqual([6, 1, 1])
  })

  it('CMB-8: a row is a number for the keyboard and the screen reader, and the dialog opens on it', () => {
    openRabbits(true)
    expect(document.activeElement).toBe(value(0))
    expect(value(1).getAttribute('aria-label')).toBe('Rabbit Token, 2 of 3, 1/1, Lethal')
    expect(value(1).getAttribute('aria-valuemax')).toBe('6')
    fireEvent.keyDown(value(1), { key: 'ArrowUp' })
    expect(values()).toEqual([1, 2, 1])
    fireEvent.keyDown(value(1), { key: '5' })
    expect(values()).toEqual([1, 5, 1])
    fireEvent.keyDown(value(1), { key: 'Home' })
    expect(value(1).getAttribute('aria-label')).toBe('Rabbit Token, 2 of 3, 1/1, Lethal with 1')
  })

  it('BRD-64: two rows with one name say which one is the token', () => {
    const cards = Object.fromEntries([0, 1].map((n) => [uuid(n), {
      id: uuid(n), name: 'Hare Apparent', power: '2', toughness: '2', damage: 0, cardTypes: ['CREATURE'], isToken: n === 1, copy: n === 1,
    }]))
    open({
      min: 4,
      max: 4,
      messages: [0, 1].map((n) => ({ message: `${logName(uuid(n), 'Hare Apparent')}, P/T: 2/2`, min: 0, max: 4, defaultValue: 2 })),
      options: { title: 'Assign combat damage', header: `Assign combat damage among creatures blocking ${logName(ATTACKER, 'Terra Stomper')}, P/T: 4/4` },
    }, { players: [{ playerId: 'sim', battlefield: cards }] })
    expect([0, 1].map((n) => value(n).getAttribute('aria-label'))).toEqual(['Hare Apparent, 1 of 2, 2/2, Lethal', 'Hare Apparent, 2 of 2, Token, 2/2, Lethal'])
    expect(rows().map((row) => row.querySelector('.multi-amount-facts')?.textContent?.includes('Token'))).toEqual([false, true])
  })

  it('CMB-8: the row pointed at or focused lights its own creature, and nothing stays lit', () => {
    const { unmount } = openRabbits(true)
    expect(getState().pointedCardId).toBe(uuid(0))
    fireEvent.pointerEnter(rows()[2])
    expect(getState().pointedCardId).toBe(uuid(2))
    fireEvent.pointerLeave(rows()[2])
    expect(getState().pointedCardId).toBe(uuid(0))
    act(() => value(1).focus())
    expect(getState().pointedCardId).toBe(uuid(1))
    unmount()
    expect(getState().pointedCardId).toBeNull()
  })
})

describe('CMB-8 the other amounts of the same dialog', () => {
  const split = (title: string, header: string, min: number, max: number, messages: unknown[], more?: object) =>
    open({ min, max, messages, options: { title, header, ...more } })

  it('CMB-8: mana in any combination of colors', () => {
    split('Add mana', 'Distribute mana among colors', 3, 3, ['R', 'G'].map((message) => ({ message, min: 0, max: 3, defaultValue: 0 })))
    expect(screen.getByText('Choose the colors. Mana in total: 3.')).toBeTruthy()
    expect(value(0).getAttribute('aria-label')).toBe('Red')
    expect(confirm().disabled).toBe(true)
    fireEvent.click(all(1))
    expect(values()).toEqual([0, 3])
    expect(confirm().disabled).toBe(false)
  })

  it('CMB-8: counters to move, each kind up to what there is and at least one in all', () => {
    split('Choose counters', 'Move counters', 1, 3, [
      { message: 'charge (1)', min: 0, max: 1, defaultValue: 0 }, { message: '+1/+1 (2)', min: 0, max: 2, defaultValue: 0 },
    ])
    expect(total()).toBe('Chosen: 0 of up to 3Choose at least 1 to confirm.')
    fireEvent.click(all(1))
    expect(values()).toEqual([0, 2])
    expect(more(1).disabled).toBe(true)
    expect(more(0).disabled).toBe(false)
    expect(confirm().disabled).toBe(false)
  })

  it('CMB-8: a title the client does not know is shown as the server wrote it', () => {
    split('Share the cookies', 'Among friends', 0, 2, [{ message: 'Alice', min: 0, max: 2, defaultValue: 0 }])
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Share the cookies')
    expect(screen.getByText('Among friends')).toBeTruthy()
  })

  it('CMB-8: Cancel only when the server allows it', async () => {
    split('Choose lands', 'Add lands to your battlefield', 0, 100, [{ message: '{W} Plains', min: 0, max: 10, defaultValue: 5 }], { canCancel: true })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })) })
    expect(cmds.sendPlayerBoolean).toHaveBeenCalledWith(false, 'g1')
  })
})
