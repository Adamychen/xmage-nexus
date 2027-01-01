import { useEffect, useMemo, useState } from 'react'
import * as cmds from '../net/commands'
import { clearFeedback, recordDungeonRoom, setStoreError, useStore } from '../state/store'
import { getState } from '../state/state'
import type { FeedbackOption, FeedbackPrompt } from './feedback'
import { splitTotal, splitValues } from './feedback/amountSplit'
import { ventureChoiceFromPrompt } from './dungeons'
import { useTranslation, t as tStatic } from '../i18n'
import { perfMark } from '../system/perfProbe'

export function sendValue(prompt: FeedbackPrompt, value: string) {
  switch (prompt.mode) {
    case 'boolean':
      return cmds.sendPlayerBoolean(value === 'true', prompt.gameId)
    case 'string':
      return cmds.sendPlayerString(value, prompt.gameId)
    case 'uuid':
      return cmds.sendPlayerUUID(value, prompt.gameId)
    case 'mana':
      if (!prompt.playerId) return Promise.resolve({ ok: false, error: tStatic('errors', 'send_failed_mana') })
      return cmds.sendPlayerManaType(prompt.gameId, prompt.playerId, value)
    default:
      return Promise.resolve({ ok: false, error: tStatic('errors', 'generic_error') })
  }
}

function isResultOk(result: { ok: boolean; error?: string }, fallback: string, answered: FeedbackPrompt | null) {
  if (result.ok) {
    if (getState().feedback === answered) clearFeedback()
    return true
  }
  setStoreError(result.error ?? fallback)
  return false
}

export interface UseFeedbackForm {
  prompt: FeedbackPrompt | null
  busy: boolean
  amount: number
  setAmount: React.Dispatch<React.SetStateAction<number>>
  selected: string[]
  setSelected: React.Dispatch<React.SetStateAction<string[]>>
  multiAmounts: Record<string, number>
  setMultiAmounts: React.Dispatch<React.SetStateAction<Record<string, number>>>
  textValue: string
  setTextValue: (v: string) => void
  filteredStringOptions: FeedbackOption[]
  send: (action: () => Promise<{ ok: boolean; error?: string }>, fallback: string) => Promise<void>
  /** Same as `send` but returns whether the action was accepted and skips the
   *  `busy` guard: used to chain the answer to consecutive server prompts. */
  sendNow: (action: () => Promise<{ ok: boolean; error?: string }>, fallback: string) => Promise<boolean>
  cancel: () => void
  finishOptionalTarget: () => void
  selectOption: (option: FeedbackOption) => void
  confirmSelected: () => void
  confirmAmount: () => void
  confirmMultiAmount: () => void
}

export function useFeedbackForm(): UseFeedbackForm {
  const { t } = useTranslation()
  const prompt = useStore((s) => s.feedback)
  const [busy, setBusy] = useState(false)
  const [amount, setAmount] = useState(0)
  const [selected, setSelected] = useState<string[]>([])
  const [multiAmounts, setMultiAmounts] = useState<Record<string, number>>({})
  const [textValue, setTextValue] = useState('')

  useEffect(() => {
    setBusy(false)
    setAmount(prompt?.min ?? 0)
    setSelected([])
    setMultiAmounts(Object.fromEntries((prompt?.items ?? []).map((item) => [item.id, item.defaultValue ?? item.min])))
    setTextValue('')
  }, [prompt])

  const filteredStringOptions = useMemo(() => {
    if (!prompt?.options) return []
    if (!textValue.trim()) return prompt.options
    const q = textValue.trim().toLowerCase()
    return prompt.options.filter((opt) => opt.label.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q))
  }, [prompt?.options, textValue])

  const perform = async (action: () => Promise<{ ok: boolean; error?: string }>, fallback: string): Promise<boolean> => {
    const perfExtra = { method: prompt?.method ?? null, mode: prompt?.mode ?? null }
    perfMark('click', 'prompt', undefined, perfExtra)
    perfMark('ack', 'prompt', undefined, perfExtra)
    const answered = getState().feedback
    try {
      return isResultOk(await action(), fallback, answered)
    } catch (error) {
      setStoreError(error instanceof Error ? error.message : fallback)
      return false
    }
  }

  const send = async (action: () => Promise<{ ok: boolean; error?: string }>, fallback: string) => {
    if (busy) return
    setBusy(true)
    try {
      await perform(action, fallback)
    } finally {
      setBusy(false)
    }
  }

  // The next server prompt can arrive before the previous action's ack (server
  // callbacks travel on another socket), so the chained answers must not be
  // gated on `busy`: each prompt is claimed exactly once by the caller instead.
  const sendNow = async (action: () => Promise<{ ok: boolean; error?: string }>, fallback: string): Promise<boolean> => {
    setBusy(true)
    try {
      return await perform(action, fallback)
    } finally {
      setBusy(false)
    }
  }

  const cancel = () => {
    void send(() => cmds.sendPlayerBoolean(false, prompt!.gameId), t('errors', 'send_failed'))
  }

  const finishOptionalTarget = () => {
    void send(() => cmds.sendPlayerBoolean(false, prompt!.gameId), t('errors', 'send_failed'))
  }

  const selectOption = (option: FeedbackOption) => {
    if (!prompt) return
    if (prompt.mode === 'uuid' && prompt.max > 1) {
      setSelected((current) => current.includes(option.value)
        ? current.filter((value) => value !== option.value)
        : current.length < prompt.max ? [...current, option.value] : current)
      return
    }
    const current = prompt
    const venture = current.method === 'GAME_ASK' ? ventureChoiceFromPrompt(current.message, option.label) : null
    void send(async () => {
      const result = await sendValue(current, option.value)
      if (result.ok && venture) {
        const me = getState().game?.players?.find((p) => p.controlled)?.name ?? ''
        recordDungeonRoom(current.gameId, me, venture.dungeon, venture.room)
      }
      return result
    }, t('errors', 'send_failed'))
  }

  const confirmSelected = () => {
    if (!prompt || selected.length === 0) return
    const current = prompt
    void send(async () => {
      let result: { ok: boolean; error?: string } = { ok: true }
      for (const value of selected) {
        result = await sendValue(current, value)
        if (!result.ok) break
      }
      return result
    }, t('errors', 'send_failed'))
  }

  const confirmAmount = () => {
    if (!prompt) return
    if (prompt.mode === 'mana') {
      void send(() => cmds.sendPlayerManaType(prompt.gameId, prompt.playerId as string, String(amount)), t('errors', 'send_failed_mana'))
      return
    }
    if (!Number.isInteger(amount) || amount < prompt.min || amount > prompt.max) return
    void send(() => cmds.sendPlayerInteger(amount, prompt.gameId), t('errors', 'send_failed_amount'))
  }

  const confirmMultiAmount = () => {
    if (!prompt) return
    const items = prompt.items ?? []
    const chosen = splitValues(items, multiAmounts)
    const values = items.map((item) => chosen[item.id])
    const { short, over } = splitTotal(chosen, prompt)
    if (short > 0 || over > 0) {
      setStoreError(t('game', 'sum_between', { min: prompt.min, max: prompt.max }))
      return
    }
    void send(() => cmds.sendPlayerString(values.join(' '), prompt.gameId), t('errors', 'send_failed_amount'))
  }

  return {
    prompt,
    busy,
    amount,
    setAmount,
    selected,
    setSelected,
    multiAmounts,
    setMultiAmounts,
    textValue,
    setTextValue,
    filteredStringOptions,
    send,
    sendNow,
    cancel,
    finishOptionalTarget,
    selectOption,
    confirmSelected,
    confirmAmount,
    confirmMultiAmount,
  }
}
