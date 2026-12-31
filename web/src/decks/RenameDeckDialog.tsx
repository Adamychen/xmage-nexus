import { useState } from 'react'
import Button from '../ui/Button'
import DialogShell from '../ui/DialogShell'
import Field from '../ui/Field'
import Input from '../ui/Input'
import { useTranslation } from '../i18n'

export default function RenameDeckDialog({ name, onRename, onClose }: { name: string; onRename: (name: string) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const [value, setValue] = useState(name)
  const next = value.trim()

  return (
    <DialogShell labelledBy="deck-rename-title" titleId="deck-rename-title" testId="deck-rename-dialog" size="sm" title={t('decks', 'deck_rename')} onClose={onClose} onBackdropClick={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (next) onRename(next)
        }}
      >
        <Field label={t('decks', 'deck_name')}>
          <Input value={value} maxLength={80} autoFocus onFocus={(e) => e.currentTarget.select()} onChange={(e) => setValue(e.target.value)} />
        </Field>
        <div className="dlg-actions">
          <Button onClick={onClose}>{t('common', 'cancel')}</Button>
          <Button variant="primary" type="submit" disabled={!next}>{t('common', 'save')}</Button>
        </div>
      </form>
    </DialogShell>
  )
}
