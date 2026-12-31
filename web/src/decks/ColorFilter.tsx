import IconButton from '../ui/IconButton'
import { useTranslation } from '../i18n'
import { ManaPip } from './ArenaManaSymbols'

const COLORS = ['W', 'U', 'B', 'R', 'G'] as const

export default function ColorFilter({ selected, onToggle }: { selected: Set<string>; onToggle: (color: string) => void }) {
  const { t } = useTranslation()
  return (
    <div className="decks-mana-filter" role="group" aria-label={t('decks', 'filter_colors')}>
      {COLORS.map((c) => (
        <IconButton key={c} label={c} className={`mana-filter-btn${selected.has(c) ? ' active' : ''}`} aria-pressed={selected.has(c)} onClick={() => onToggle(c)}>
          <ManaPip symbol={c} size={20} />
        </IconButton>
      ))}
    </div>
  )
}
