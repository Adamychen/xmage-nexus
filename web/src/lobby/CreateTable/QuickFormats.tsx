import ChipButton from '../../ui/ChipButton'
import { useTranslation } from '../../i18n'
import { tableFormatProfile } from '../joinDeckFit'
import type { CreateTableForm } from './types'

const QUICK = [
  'Constructed - Standard',
  'Constructed - Pioneer',
  'Constructed - Modern',
  'Constructed - Pauper',
  'Variant Magic - Commander',
  'Limited',
]

export default function QuickFormats({ form }: { form: CreateTableForm }) {
  const { t } = useTranslation()
  const formats = QUICK.filter((value) => form.effectiveDeckTypes.includes(value))
  if (formats.length < 2) return null
  return (
    <div className="quick-formats" role="group" aria-label={t('lobby', 'create_field_format')}>
      {formats.map((value) => (
        <ChipButton key={value} active={form.deckType === value} data-value={value} onClick={() => form.setDeckType(value)}>
          {tableFormatProfile(value, '').label || value}
        </ChipButton>
      ))}
    </div>
  )
}
