import CloseButton from '../ui/CloseButton'
import { useEscape } from '../ui/useEscape'
import ChipButton from '../ui/ChipButton'
import Chip from '../ui/Chip'
import EmptyState from '../ui/EmptyState'
import Tabs from '../ui/Tabs'
import { useState, useMemo } from 'react'
import { MTG_KEYWORDS } from '../data/mtgKeywords'
import { keywordDisplayName, keywordRuleRef, keywordSummary } from '../data/keywordI18n'
import FormattedText from './FormattedText'
import DialogShell from '../ui/DialogShell'
import Icon, { type IconName } from '../ui/Icon'
import { KeywordCoin } from '../board/KeywordGlyph'
import { useTranslation } from '../i18n'
import './HelpWikiModal.css'
import Button from '../ui/Button'

const CATEGORY_ICONS: Record<string, IconName> = {
  all: 'sparkles',
  combat: 'swords',
  evasion: 'wind',
  protection: 'shield',
  cards: 'layers',
  counters: 'hash',
  mana: 'zap',
  graveyard: 'skull',
  mechanic: 'bookOpen',
}

interface HelpWikiModalProps {
  onClose: () => void
}

type TabType = 'glossary' | 'phases' | 'shortcuts'

export default function HelpWikiModal({ onClose }: HelpWikiModalProps) {
  const { t, lang } = useTranslation()
  const [activeTab, setActiveTab] = useState<TabType>('glossary')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('all')

  const categoryLabels: Record<string, string> = useMemo(() => ({
    all: t('wiki', 'cat_all'),
    combat: t('wiki', 'cat_combat'),
    evasion: t('wiki', 'cat_evasion'),
    protection: t('wiki', 'cat_protection'),
    cards: t('wiki', 'cat_cards'),
    counters: t('wiki', 'cat_counters'),
    mana: t('wiki', 'cat_mana'),
    graveyard: t('wiki', 'cat_graveyard'),
    mechanic: t('wiki', 'cat_mechanic'),
  }), [t])

  useEscape(onClose)

  const filteredKeywords = useMemo(() => {
    let list = MTG_KEYWORDS

    if (selectedCategory !== 'all') {
      list = list.filter((k) => k.category === selectedCategory)
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      list = list.filter((k) => {
        const locName = keywordDisplayName(k.id, k.name, (key) => t('keywords', key)).toLowerCase()
        const locSummary = keywordSummary(k.id, (key) => t('keywords', key)).toLowerCase()
        return (
          k.name.toLowerCase().includes(q) ||
          locName.includes(q) ||
          locSummary.includes(q) ||
          (k.ruleSnippet && k.ruleSnippet.toLowerCase().includes(q))
        )
      })
    }

    return list
  }, [searchQuery, selectedCategory, lang, t])

  return (
    <DialogShell
      labelledBy="wiki-modal-title"
      titleId="wiki-modal-title"
      size="lg"
      legacyBackdropClass="feedback-backdrop wiki-backdrop"
      legacyPanelClass="feedback-dialog wiki-dialog"
      kickerIcon="bookOpen"
      kickerLabel={t('game', 'help_wiki')}
      title={t('wiki', 'title')}
      message={t('wiki', 'subtitle')}
      topRight={(
        <CloseButton variant="solid" size="md" className="wiki-close-btn" onClick={onClose} title={`${t('common', 'close')} (Esc)`} />
      )}
      onBackdropClick={onClose}
    >
        <Tabs
          className="wiki-nav-tabs"
          value={activeTab}
          onChange={setActiveTab}
          items={[
            { id: 'glossary', icon: 'bookOpen', label: `${t('wiki', 'tab_keywords')} (${MTG_KEYWORDS.length})` },
            { id: 'phases', icon: 'clock', label: t('wiki', 'tab_phases') },
            { id: 'shortcuts', icon: 'keyboard', label: t('wiki', 'tab_shortcuts') },
          ]}
        />

        <div className="wiki-content">
          {activeTab === 'glossary' && (
            <div className="wiki-glossary-tab">
              <div className="wiki-search-bar-wrap">
                <span className="wiki-search-icon"><Icon name="search" size={14} /></span>
                <input
                  type="text"
                  className="wiki-search-input"
                  placeholder={t('wiki', 'search_placeholder')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  autoFocus
                />
                {searchQuery && (
                  <CloseButton variant="plain" size="sm" className="wiki-clear-search" label={t('common', 'clear')} onClick={() => setSearchQuery('')} />
                )}
              </div>

              <div className="wiki-category-pills">
                {Object.entries(categoryLabels).map(([catKey, catLabel]) => (
                  <ChipButton
                    pill
                    active={selectedCategory === catKey}
                    key={catKey}
                    onClick={() => setSelectedCategory(catKey)}
                  >
                    <Icon name={CATEGORY_ICONS[catKey] ?? 'sparkles'} size={12} /> {catLabel}
                  </ChipButton>
                ))}
              </div>

              <div className="wiki-keywords-grid">
                {filteredKeywords.map((kw) => {
                  const locName = keywordDisplayName(kw.id, kw.name, (key) => t('keywords', key))
                  const showEn = lang !== 'en' && locName !== kw.name
                  const locSummary = keywordSummary(kw.id, (key) => t('keywords', key))
                  const ruleRef = keywordRuleRef(kw.ruleSnippet, (path) => t(path))
                  return (
                    <article key={kw.id} className={`wiki-kw-card cat-${kw.category}`}>
                      <div className="wiki-kw-card-header">
                        <div className="wiki-kw-card-title">
                          <span className="wiki-kw-icon"><KeywordCoin id={kw.id} category={kw.category} size={22} /></span>
                          <strong className="wiki-kw-name-en">{locName}</strong>
                          {showEn && <span className="wiki-kw-name-es">({kw.name})</span>}
                        </div>
                        <Chip size="xs" icon={CATEGORY_ICONS[kw.category] ?? 'sparkles'}>{categoryLabels[kw.category] ?? kw.category}</Chip>
                      </div>
                      <p className="wiki-kw-summary">
                        <FormattedText text={locSummary} />
                      </p>
                      {ruleRef && (
                        <div className="wiki-kw-rule-ref">
                          <FormattedText text={ruleRef} />
                        </div>
                      )}
                    </article>
                  )
                })}

                {filteredKeywords.length === 0 && (
                  <EmptyState className="wiki-empty" icon="search" iconSize={13}>
                    {t('dialogs', 'cardgrid_empty', { filter: searchQuery })}
                  </EmptyState>
                )}
              </div>
            </div>
          )}

          {activeTab === 'phases' && (
            <div className="wiki-phases-tab">
              <section className="wiki-section">
                <h3><Icon name="refresh" size={15} /> {t('wiki', 'tab_phases')}</h3>
                <div className="wiki-phases-timeline">
                  <div className="phase-block phase-beginning">
                    <div className="phase-title">1. {t('wiki', 'phases_untap')}</div>
                    <div className="phase-steps">
                      <div className="phase-step">{t('wiki', 'phases_untap')}</div>
                      <div className="phase-step">{t('wiki', 'phases_upkeep')}</div>
                      <div className="phase-step">{t('wiki', 'phases_draw')}</div>
                    </div>
                  </div>

                  <div className="phase-block phase-main">
                    <div className="phase-title">2. {t('wiki', 'phases_main1')}</div>
                    <div className="phase-steps">
                      <div className="phase-step">{t('wiki', 'phases_main1')}</div>
                    </div>
                  </div>

                  <div className="phase-block phase-combat">
                    <div className="phase-title">3. {t('wiki', 'phases_combat')}</div>
                    <div className="phase-steps">
                      <div className="phase-step">{t('game', 'declare_attackers')}</div>
                      <div className="phase-step">{t('game', 'declare_blockers')}</div>
                      <div className="phase-step">{t('game', 'damage')}</div>
                      <div className="phase-step">{t('wiki', 'phases_combat')}</div>
                    </div>
                  </div>

                  <div className="phase-block phase-main">
                    <div className="phase-title">4. {t('wiki', 'phases_main2')}</div>
                    <div className="phase-steps">
                      <div className="phase-step">{t('wiki', 'phases_main2')}</div>
                    </div>
                  </div>

                  <div className="phase-block phase-ending">
                    <div className="phase-title">5. {t('wiki', 'phases_end')}</div>
                    <div className="phase-steps">
                      <div className="phase-step">{t('wiki', 'phases_end')}</div>
                      <div className="phase-step">{t('wiki', 'phases_priority')}</div>
                    </div>
                  </div>
                </div>
              </section>

              <section className="wiki-section">
                <h3><Icon name="zap" size={15} /> {t('wiki', 'phases_stack')}</h3>
                <div className="wiki-stack-card">
                  <p>
                    <strong>{t('wiki', 'phases_stack')}:</strong> {t('wiki', 'phases_priority')}
                  </p>
                  <p>
                    {t('wiki', 'phases_priority')}
                  </p>
                  <p>
                    <strong>{t('wiki', 'shortcuts_ctrl')}:</strong> {t('game', 'hold_priority_title')}
                  </p>
                  <p>
                    {t('wiki', 'phases_priority')}
                  </p>
                  <p>
                    {t('wiki', 'phases_stack')}
                  </p>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'shortcuts' && (
            <div className="wiki-shortcuts-tab">
              <div className="wiki-shortcuts-grid">
                <div className="shortcut-card">
                  <span className="shortcut-key">{t('wiki', 'shortcuts_space').split(':')[0]}</span>
                  <div className="shortcut-info">
                    <strong>{t('wiki', 'shortcuts_space')}</strong>
                    <p>{t('game', 'pass_priority')}</p>
                  </div>
                </div>

                <div className="shortcut-card">
                  <span className="shortcut-key">1–9</span>
                  <div className="shortcut-info">
                    <strong>{t('wiki', 'shortcuts_digits')}</strong>
                    <p>{t('wiki', 'shortcuts_digits_hint')}</p>
                  </div>
                </div>

                <div className="shortcut-card">
                  <span className="shortcut-key">F4–F11</span>
                  <div className="shortcut-info">
                    <strong>{t('wiki', 'shortcuts_skips')}</strong>
                    <p>{t('wiki', 'shortcuts_f11')}</p>
                  </div>
                </div>

                <div className="shortcut-card">
                  <span className="shortcut-key">{t('wiki', 'shortcuts_ctrl').split(':')[0]}</span>
                  <div className="shortcut-info">
                    <strong>{t('wiki', 'shortcuts_ctrl')}</strong>
                    <p>{t('game', 'hold_priority_title')}</p>
                  </div>
                </div>

                <div className="shortcut-card">
                  <span className="shortcut-key">{t('wiki', 'shortcuts_shift_f').split(':')[0]}</span>
                  <div className="shortcut-info">
                    <strong>{t('wiki', 'shortcuts_shift_f')}</strong>
                    <p>{t('wiki', 'flip_hint')}</p>
                  </div>
                </div>

                <div className="shortcut-card">
                  <span className="shortcut-key">{t('wiki', 'shortcuts_click')}</span>
                  <div className="shortcut-info">
                    <strong>{t('game', 'tap_mana')}</strong>
                    <p>{t('game', 'choose_target')}</p>
                  </div>
                </div>

                <div className="shortcut-card">
                  <span className="shortcut-key">{t('wiki', 'shortcuts_hover')}</span>
                  <div className="shortcut-info">
                    <strong>{t('wiki', 'flip_hint')}</strong>
                    <p>{t('game', 'search_placeholder')}</p>
                  </div>
                </div>

                <div className="shortcut-card">
                  <span className="shortcut-key">{t('wiki', 'shortcuts_esc')}</span>
                  <div className="shortcut-info">
                    <strong>{t('common', 'close')}</strong>
                    <p>{t('common', 'close')}</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <footer className="wiki-footer">
          <Button variant="primary" type="button" onClick={onClose}>
            {t('common', 'done')}
          </Button>
        </footer>
    </DialogShell>
  )
}
