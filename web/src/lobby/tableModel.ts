import type { SeatView, TableView } from '../net/types'
import type { IconName } from '../ui/Icon'
import { plural, type useTranslation } from '../i18n'
import { formatDisplayName, formatFamily } from './formatFamily'
import { formatDeckTypeName, getSkillBadge, isMyTable, stateLabel, tableOwnerName } from './lobbyUtils'
import { tableMode, type TableMode } from './TableFilterBar'
import { parseTableInfo, tableInfoTooltip } from './tableInfo'

const MODE_ICON: Record<TableMode, IconName> = { '1v1': 'swords', multi: 'users', tourney: 'trophy' }

const AI_NAMES: Record<string, string> = {
  COMPUTER_MAD: 'Mad',
  COMPUTER_MONTE_CARLO: 'Monte Carlo',
  COMPUTER_DRAFT_BOT: 'Draft Bot',
}

const RANGE_LABEL: Record<string, string> = { ONE: '1', TWO: '2' }

type Translate = ReturnType<typeof useTranslation>['t']

export function isHumanSeat(s: SeatView): boolean {
  return !s.playerType || s.playerType.toUpperCase() === 'HUMAN'
}

export function aiName(playerType: string): string {
  const key = playerType.toUpperCase()
  if (AI_NAMES[key]) return AI_NAMES[key]
  return key.replace(/^COMPUTER_/, '').toLowerCase().replace(/(^|_)(\w)/g, (_, sep: string, c: string) => `${sep ? ' ' : ''}${c.toUpperCase()}`)
}

export function describeTable(t: Translate, table: TableView, username?: string, stagingTableId: string | null = null) {
  const seats = table.seats ?? []
  const me = username?.toLowerCase()
  const isReady = table.tableState === 'READY_TO_START'
  const isPlaying = table.tableState === 'DUELING' || table.tableState === 'SIDEBOARDING'
  const isWaiting = table.tableState === 'WAITING'
  const isFinished = table.tableState === 'FINISHED'
  const isOpen = isWaiting || isReady
  const freeSeats = seats.filter((s) => !s.playerName && isHumanSeat(s)).length
  const isMine = isMyTable(table, username, stagingTableId)
  const mySeat = !!me && seats.some((s) => s.playerName?.toLowerCase() === me)
  const canReenter = isMine || mySeat || stagingTableId === table.tableId
  const ownerName = tableOwnerName(table)
  const inActiveBar = isMine && !isFinished
  const deckName = formatDeckTypeName(table.deckType)
  const info = parseTableInfo(table.additionalInfoShort)
  const skill = getSkillBadge(table.skillLevel)
  const playerNames = (table.controllerName ?? '').split(',').map((n) => n.trim()).filter(Boolean)

  const score = info.score && info.score.length === playerNames.length
    ? info.score.length === 2
      ? `${playerNames[0]} ${info.score[0]} – ${info.score[1]} ${playerNames[1]}`
      : playerNames.map((n, i) => `${n} ${info.score![i]}`).join(' · ')
    : null

  const facts: string[] = []
  if (score) facts.push(score)
  if (info.draws > 0) facts.push(t('lobby', 'draws_count', { count: info.draws }))
  if (info.timeLimit) facts.push(t('lobby', 'time_limit', { time: info.bufferTime ? `${info.timeLimit} (+${info.bufferTime})` : info.timeLimit }))
  else if (info.noTimeLimit) facts.push(t('lobby', 'no_time_limit'))
  if (skill) facts.push(skill.label)
  if (!table.rated) facts.push(t('lobby', 'tag_unrated'))
  if (info.range) facts.push(t('lobby', 'range_info', { range: RANGE_LABEL[info.range] ?? t('common', 'all') }))
  if (info.constructionTime) facts.push(t('lobby', 'construction_time', { time: info.constructionTime }))
  if (info.pickTime) facts.push(t('lobby', 'pick_time', { time: info.pickTime }))
  if (info.singleGame) facts.push(t('lobby', 'one_game_all'))
  if (info.customOptions > 0) facts.push(t('lobby', 'custom_options', { count: info.customOptions }))
  if (info.rollbacks) facts.push(t('lobby', 'rollbacks_allowed'))
  facts.push(...info.other)

  return {
    seats,
    isReady,
    isPlaying,
    isFinished,
    freeSeats,
    isMine,
    canReenter,
    ownerName,
    canJoin: isOpen && freeSeats > 0,
    canJoinAi: isOpen && seats.some((s) => !s.playerName && !isHumanSeat(s)),
    canStart: isReady && !inActiveBar,
    canResume: isPlaying && (isMine || mySeat),
    canRemove: !isPlaying && !isFinished && !inActiveBar && !!ownerName && !!me && ownerName.toLowerCase() === me,
    watchBlocked: !table.spectatorsAllowed && !canReenter,
    family: formatFamily(table),
    formatName: table.deckType === 'Limited' ? t('lobby', 'filter_format_limited') : formatDisplayName(deckName.short),
    formatTitle: deckName.full || undefined,
    modeIcon: MODE_ICON[tableMode(table)],
    bestOf: info.winsNeeded === null
      ? null
      : info.winsNeeded > 1
      ? t('lobby', 'best_of', { count: info.winsNeeded * 2 - 1 })
      : t('lobby', 'single_game'),
    facts,
    infoTooltip: tableInfoTooltip(table.additionalInfoFull) || table.additionalInfoShort || undefined,
    quitRatio: Number(String(table.quitRatio ?? '100').replace('%', '')),
    stateText: isWaiting && freeSeats > 0
      ? plural('lobby', 'seats_free', freeSeats)
      : stateLabel(t, table.tableState, table.tableStateText),
  }
}

export type TableModel = ReturnType<typeof describeTable>
