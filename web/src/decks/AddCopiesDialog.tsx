import { useState } from 'react'
import Button from '../ui/Button'
import DialogShell from '../ui/DialogShell'
import Field from '../ui/Field'
import Input from '../ui/Input'
import { useTranslation } from '../i18n'

const MAX_COPIES = 99

export default function AddCopiesDialog({ name, onAdd, onClose }: { name: string; onAdd: (copies: number) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const [value, setValue] = useState('1')
  const copies = Number.parseInt(value, 10)
  const valid = copies >= 1 && copies <= MAX_COPIES

  return (
    <DialogShell labelledBy="add-copies-title" titleId="add-copies-title" testId="add-copies-dialog" size="sm" title={name} onClose={onClose} onBackdropClick={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) onAdd(copies)
        }}
      >
        <Field label={t('decks', 'add_more_count')}>
          <Input type="number" min={1} max={MAX_COPIES} value={value} autoFocus onFocus={(e) => e.currentTarget.select()} onChange={(e) => setValue(e.target.value)} />
        </Field>
        <div className="dlg-actions">
          <Button onClick={onClose}>{t('common', 'cancel')}</Button>
          <Button variant="primary" type="submit" disabled={!valid}>{t('decks', 'add_more')}</Button>
        </div>
      </form>
    </DialogShell>
  )
}
