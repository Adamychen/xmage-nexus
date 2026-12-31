import ContextMenu, { type MenuPoint } from '../ui/ContextMenu'
import MenuItem from '../ui/MenuItem'
import { useTranslation } from '../i18n'

export interface DeckCardMenuProps {
  at: MenuPoint
  name: string
  amount: number
  zone: 'main' | 'side'
  isCover: boolean
  commander?: { isCommander: boolean; isPartner: boolean; allowed: boolean; hasCommander: boolean }
  onClose: () => void
  onPrinting: () => void
  onInc: () => void
  onAddMore: () => void
  onDec: () => void
  onRemoveAll: () => void
  onSwap: () => void
  onCover: () => void
  onCustomArt: () => void
  onCommander: () => void
  onPartner: () => void
}

export function DeckCardMenu({
  at, name, amount, zone, isCover, commander,
  onClose, onPrinting, onInc, onAddMore, onDec, onRemoveAll, onSwap, onCover, onCustomArt, onCommander, onPartner,
}: DeckCardMenuProps) {
  const { t } = useTranslation()
  return (
    <ContextMenu at={at} label={name} onClose={onClose}>
      <div role="presentation" className="ui-menu-title">{name}</div>
      <MenuItem role="menuitem" icon="palette" onClick={onPrinting}>{t('decks', 'change_printing')}<kbd>P</kbd></MenuItem>
      <MenuItem role="menuitem" icon="plus" onClick={onInc}>{t('decks', 'strip_add_one')}<kbd>+</kbd></MenuItem>
      <MenuItem role="menuitem" icon="layers" onClick={onAddMore}>{t('decks', 'add_more')}</MenuItem>
      <MenuItem role="menuitem" icon="minus" onClick={onDec}>{t('decks', 'strip_remove_one')}<kbd>Del</kbd></MenuItem>
      {amount > 1 && <MenuItem role="menuitem" icon="trash" danger onClick={onRemoveAll}>{t('decks', 'focus_remove_all')}</MenuItem>}
      <MenuItem role="menuitem" icon="swap" onClick={onSwap}>
        {t('decks', zone === 'side' ? 'strip_move_to_main' : 'strip_move_to_side')}<kbd>S</kbd>
      </MenuItem>
      {zone === 'main' && (
        <MenuItem role="menuitem" icon="star" disabled={isCover} onClick={onCover}>
          {t('decks', isCover ? 'strip_cover_current' : 'strip_cover_use')}
        </MenuItem>
      )}
      <MenuItem role="menuitem" icon="images" onClick={onCustomArt}>{t('decks', 'custom_art')}</MenuItem>
      {commander && zone === 'main' && (
        <>
          <MenuItem role="menuitem" icon="crown" disabled={!commander.allowed && !commander.isCommander} onClick={onCommander}>
            {t('decks', commander.isCommander ? 'commander_unset' : 'commander_set')}
          </MenuItem>
          {commander.hasCommander && !commander.isCommander && (
            <MenuItem role="menuitem" icon="users" disabled={!commander.allowed && !commander.isPartner} selected={commander.isPartner} onClick={onPartner}>
              {t('decks', commander.isPartner ? 'focus_partner' : 'commander_set_partner')}
            </MenuItem>
          )}
        </>
      )}
    </ContextMenu>
  )
}
