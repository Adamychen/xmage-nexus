import DialogShell from '../ui/DialogShell'
import { useTranslation } from '../i18n'
import { CustomCardArtSection } from './CustomCardArtSection'
import './CardPrintingsModal.css'

export default function CustomArtDialog({ cardName, onClose }: { cardName: string; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <DialogShell
      labelledBy="custom-art-title"
      titleId="custom-art-title"
      testId="custom-art-dialog"
      size="sm"
      title={`${t('decks', 'custom_art')} · ${cardName}`}
      onClose={onClose}
      onBackdropClick={onClose}
    >
      <CustomCardArtSection cardName={cardName} />
    </DialogShell>
  )
}
