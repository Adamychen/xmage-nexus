import { useStore } from '../state/store'
import { canUndoMana, undoMana } from '../state/manaUndo'
import { soundManager } from '../audio/soundManager'
import { useTranslation } from '../i18n'
import { useRewind, viewedSnapshot } from './rewind'
import Button from '../ui/Button'
import './ManaUndoButton.css'

/** MNA-19: beside the own floating mana, only while the server has something to take back. */
export default function ManaUndoButton() {
  const { t } = useTranslation()
  const rewinding = viewedSnapshot(useRewind()) !== null
  const offered = useStore(canUndoMana)
  const waiting = useStore((s) => s.manaUndo !== null && s.manaUndo.gameId === s.gameId)
  if (!offered || rewinding) return null
  return (
    <Button
      variant="subtle"
      size="sm"
      icon="undo"
      className="mana-undo"
      data-testid="mana-undo"
      title={t('game', 'mana_undo_hint')}
      disabled={waiting}
      onClick={() => {
        soundManager.play('ui_click', 'ui')
        void undoMana()
      }}
    >
      {t('game', 'mana_undo')}
    </Button>
  )
}
