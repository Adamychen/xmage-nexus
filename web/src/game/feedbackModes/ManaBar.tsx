import { useEffect, useRef, useState } from 'react'
import * as cmds from '../../net/commands'
import { setStoreError, useSettings, useStore } from '../../state/store'
import FormattedText from '../FormattedText'
import ManaPoolView, { type ManaPoolKey } from '../ManaPoolView'
import { useTranslation, dynamicT } from '../../i18n'
import { localizeServerMessage } from '../serverMessageTranslation'
import type { UseFeedbackForm } from '../useFeedbackForm'
import type { FeedbackPrompt } from '../feedback'
import { nextSmartManaAction, parseRemainingManaCost } from '../smartManaPayment'
import { DockPrompt, OrderPrompt, PoolPrompt, PromptAction } from '../GameDock'
import { PromptActionKey, PromptSecondKey } from './PromptKeys'
import { usePromptCancelKey } from '../usePromptCancelKey'
import { useNarrowScreen } from '../useNarrowScreen'
import './promptBars.css'

const POOL_COLORS: ManaPoolKey[] = ['white', 'blue', 'black', 'red', 'green', 'colorless']

/** Maná disponible en la reserva del jugador controlado para pagar desde el pool. */
function poolOf(game: { players?: unknown[] | null } | null): Record<ManaPoolKey, number> {
  const players = (game?.players ?? []) as { controlled?: boolean; manaPool?: Record<string, number> }[]
  const me = players.find((p) => p.controlled)
  const pool = (me?.manaPool ?? {}) as Record<string, number>
  const res = {} as Record<ManaPoolKey, number>
  for (const color of POOL_COLORS) res[color] = pool[color] ?? 0
  return res
}

export default function ManaBar({ form }: { form: UseFeedbackForm }) {
  const { t } = useTranslation()
  const game = useStore((s) => s.game)
  const { prompt, busy, send, cancel } = form
  /** MNA-12: a phone pays from the pool of its status row; a second one here would float over the cards. */
  const narrow = useNarrowScreen()
  const smart = useSettings().manaPayment.smart
  const lastHandledRef = useRef<FeedbackPrompt | null>(null)
  /** MNA-7: what the next prompt may ask for if our own answer is what paid. */
  const expectedUnitsRef = useRef<{ min: number; max: number } | null>(null)
  const givenUpRef = useRef(false)
  const inFlightRef = useRef(false)
  const [autoTick, setAutoTick] = useState(0)
  usePromptCancelKey(prompt && !busy ? cancel : null)

  useEffect(() => {
    if (!prompt || prompt.mode !== 'mana') {
      lastHandledRef.current = null
      expectedUnitsRef.current = null
      givenUpRef.current = false
      return
    }
    if (!smart || !game || busy || inFlightRef.current) return
    if (lastHandledRef.current === prompt || givenUpRef.current) return
    const cost = parseRemainingManaCost(prompt.message)
    const units = cost.generic + cost.pips.length
    const expected = expectedUnitsRef.current
    if (expected && (units < expected.min || units > expected.max)) {
      givenUpRef.current = true
      return
    }
    const action = nextSmartManaAction(game, prompt.message, poolOf(game))
    if (!action || (action.kind === 'payPool' && !prompt.playerId)) {
      givenUpRef.current = true
      return
    }
    lastHandledRef.current = prompt
    const adds = action.kind === 'tapPermanent' ? (action.amount ?? 1) : 1
    expectedUnitsRef.current = { min: units - adds, max: units - 1 }
    inFlightRef.current = true
    const fallback = t('errors', 'send_failed_mana')
    const request =
      action.kind === 'payPool'
        ? cmds.sendPlayerManaType(prompt.gameId, prompt.playerId as string, action.color.toUpperCase())
        : cmds.sendPlayerUUID(action.id, prompt.gameId)
    void request
      .then((result) => {
        if (result.ok) return
        givenUpRef.current = true
        setStoreError(result.error ?? fallback)
      })
      .catch((error) => {
        givenUpRef.current = true
        setStoreError(error instanceof Error ? error.message : fallback)
      })
      .finally(() => {
        inFlightRef.current = false
        setAutoTick((n) => n + 1)
      })
  }, [prompt, game, busy, smart, autoTick])

  if (!prompt) return null
  const localizedManaMsg = localizeServerMessage(prompt.message, dynamicT(t))
  const hasFloating = Object.values(poolOf(game)).some((n) => n > 0)
  return (
    <>
    <OrderPrompt>
      <span className="board-order" data-testid="board-order">
        <FormattedText text={localizedManaMsg} />
      </span>
    </OrderPrompt>
    <PromptAction>
      {/* PRM-19: salir del pago es la acción que responde a este mensaje, y va donde el jugador ya
          mira para actuar: el sitio del botón de prioridad. */}
      <PromptActionKey
        tone="leave"
        icon="x"
        label={t('game', 'targeting_cancel')}
        disabled={busy}
        onClick={cancel}
        keyShortcut="Escape"
      />
    </PromptAction>
    <DockPrompt>
      <div className="action-prompt-bar mana-prompt-bar">
        <div className="action-prompt-actions">
          {/* PRM-19: la reserva solo aparece cuando hay maná flotante que gastar; vacía era un
              guion suelto encima de los botones. */}
          {!narrow && prompt.playerId && hasFloating && (
            <PoolPrompt>
              <ManaPoolView
                pool={poolOf(game)}
                size={16}
                showAll
                canPay={!busy}
                onPay={(key) => void send(() => cmds.sendPlayerManaType(prompt.gameId, prompt.playerId as string, key.toUpperCase()), t('errors', 'send_failed_mana'))}
              />
            </PoolPrompt>
          )}
          <PromptSecondKey
            label={t('game', 'mana_special')}
            disabled={busy}
            onClick={() => void send(() => cmds.sendPlayerString('special', prompt.gameId), t('errors', 'send_failed_special'))}
          />
        </div>
      </div>
    </DockPrompt>
    </>
  )
}
