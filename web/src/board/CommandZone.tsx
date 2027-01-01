import { useMemo } from 'react'
import type { CardView, PermanentView, PlayerView } from '../net/types'
import CardSlot from './CardSlot'
import { commanderPlaysCount, commanderTax } from './commanders'
import CommanderMark from './CommanderMark'
import Icon from '../ui/Icon'
import { useTranslation } from '../i18n'
import './CommandZone.css'

interface CommandZoneProps {
  player: PlayerView | undefined
  side: 'my' | 'opp'
  onCardClick?: (id: string) => void
  onHover?: (card: CardView | PermanentView | null, rect?: DOMRect) => void
  onCardHover?: (card: CardView | PermanentView | null, rect?: DOMRect) => void
  playableIds?: Set<string>
  targetIds?: Set<string>
  compact?: boolean
  /** Card style "compact": commanders render as art-crop tiles like the battlefield. */
  compactCards?: boolean
}

/** A command-zone entry as it arrives: a card view, plus flags only some objects carry. */
type CommandCard = CardView & { isHelperCard?: boolean; isCompanion?: boolean; isCommander?: boolean }

interface CommandObject {
  id: string
  card: CardView
  isEmblem: boolean
  isPlane: boolean
  isCommander: boolean
  isCompanion: boolean
  castCount: number
}

const REMINDER_TOKEN_NAMES = new Set([
  'radiation',
  'rad',
  'radiation counter',
  'poison',
  'poison counter',
  'energy',
  'energy reserve',
  'experience',
  'experience counter',
  'the monarch',
  'monarch',
  'the initiative',
  'initiative',
  "city's blessing",
  'blessing',
  'the ring',
  'the ring tempts you',
  'day',
  'night',
  'day // night',
  'day and night',
  'day or night',
  'helper emblem',
  'designation',
])

export function parseCommandList(
  commandList: unknown[] | Record<string, unknown> | undefined,
  helperCards?: Record<string, CardView>
): CommandObject[] {
  const items: CommandObject[] = []
  const seenIds = new Set<string>()

  const processCard = (raw: unknown, defaultId?: string) => {
    if (!raw || typeof raw !== 'object') return
    const card = raw as CommandCard
    const id = card.id || defaultId || `cmd-${Math.random().toString(36).slice(2, 7)}`
    if (seenIds.has(id)) return
    seenIds.add(id)

    const nameLower = String(card.name ?? '').trim().toLowerCase()
    const displayNameLower = String(card.displayName ?? '').trim().toLowerCase()

    if (
      REMINDER_TOKEN_NAMES.has(nameLower) ||
      REMINDER_TOKEN_NAMES.has(displayNameLower) ||
      nameLower.startsWith('helper emblem') ||
      displayNameLower.startsWith('helper emblem') ||
      card.mageObjectType === 'HELPER' ||
      card.mageObjectType === 'HELPER_EMBLEM' ||
      card.isHelperCard === true ||
      (Array.isArray(card.rules) && card.rules.some((r) => r.toLowerCase().includes('day or night') && r.toLowerCase().includes('neither day nor night')))
    ) {
      return
    }

    const isEmblem =
      card.mageObjectType === 'EMBLEM' ||
      nameLower.startsWith('emblem -') ||
      nameLower.startsWith('emblem:') ||
      nameLower.startsWith('emblem ') ||
      (Array.isArray(card.cardTypes) && card.cardTypes.some((t) => String(t).toLowerCase() === 'emblem'))

    const isPlane = card.mageObjectType === 'PLANE' || nameLower.startsWith('plane - ')

    const isCompanion =
      card.mageObjectType === 'COMPANION' ||
      card.isCompanion === true ||
      (Array.isArray(card.rules) && card.rules.some((r) => String(r).toLowerCase().includes('companion')))

    const isExplicitCommander = card.mageObjectType === 'COMMANDER' || card.isCommander === true
    const isAuthenticCard =
      !!(card.expansionSetCode && card.cardNumber) ||
      (Array.isArray(card.cardTypes) && card.cardTypes.some((t) => ['creature', 'planeswalker'].includes(String(t).toLowerCase()))) ||
      (Array.isArray(card.superTypes) && card.superTypes.some((t) => String(t).toLowerCase() === 'legendary'))

    const isCommander = !isEmblem && !isPlane && !isCompanion && (isExplicitCommander || isAuthenticCard)

    if (!isEmblem && !isPlane && !isCompanion && !isCommander) {
      return
    }

    const castCount = commanderPlaysCount(card)

    items.push({
      id,
      card,
      isEmblem,
      isPlane,
      isCommander,
      isCompanion,
      castCount,
    })
  }

  if (Array.isArray(commandList)) {
    commandList.forEach((c) => processCard(c))
  } else if (commandList && typeof commandList === 'object') {
    Object.entries(commandList).forEach(([id, c]) => processCard(c, id))
  }

  if (helperCards && typeof helperCards === 'object') {
    Object.entries(helperCards).forEach(([id, c]) => processCard(c, id))
  }

  return items
}

/** The commanders and companions a player has in the command zone; the rest of it is drawn as plaques (BRD-78). */
function commandersOf(player: PlayerView | undefined): CommandObject[] {
  if (!player) return []
  return parseCommandList(player.commandList, player.helperCards ?? {}).filter((item) => item.isCommander || item.isCompanion)
}

export function commanderCount(player: PlayerView | undefined): number {
  return commandersOf(player).length
}

export function hasCommandObjects(player: PlayerView | undefined): boolean {
  return commanderCount(player) > 0
}

export default function CommandZone({
  player,
  side,
  onCardClick,
  onHover,
  onCardHover,
  playableIds = new Set(),
  targetIds = new Set(),
  compact = false,
  compactCards = false,
}: CommandZoneProps) {
  const { t } = useTranslation()
  const hoverHandler = onHover ?? onCardHover

  const commanders = useMemo(() => commandersOf(player), [player])

  if (commanders.length === 0) {
    return null
  }

  const isMulti = commanders.length > 1

  return (
    <div className={`command-zone ${side} ${isMulti ? 'multi-commander' : ''} ${compact ? 'compact' : ''} ${compactCards ? 'art-tiles' : ''}`}>
      {commanders.map((item) => {
        const isPlayable = playableIds.has(item.id)
        const isTarget = targetIds.has(item.id)
        const tax = commanderTax(item.castCount)

        return (
          <div key={item.id} className="commander-card-wrap">
            <CardSlot
              cardId={item.id}
              card={item.card}
              onClick={onCardClick ? () => onCardClick(item.id) : undefined}
              onHover={hoverHandler}
              isPlayable={isPlayable}
              isTarget={isTarget}
              className="commander-slot"
              compact={compactCards}
            />
            {item.isCompanion ? (
              <div className="companion-badge" title={t('board', 'zone_command')}>
                <Icon name="star" size={13} />
              </div>
            ) : (
              <div
                className="commander-badge"
                title={tax > 0 ? t('board', 'commander_tax', { tax, count: item.castCount }) : t('board', 'zone_command')}
                data-testid={tax > 0 ? 'commander-tax' : undefined}
                data-tax={tax > 0 ? tax : undefined}
                aria-label={tax > 0 ? t('board', 'commander_tax', { tax, count: item.castCount }) : undefined}
              >
                <CommanderMark />
                {tax > 0 && <span className="commander-tax">{`+${tax}`}</span>}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
