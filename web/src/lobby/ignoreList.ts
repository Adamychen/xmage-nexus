import { t } from '../i18n'
import { addToPlayerList, getPlayerLists, listHas, removeFromPlayerList } from './playerLists'

export function getIgnoredUsers(): readonly string[] {
  return getPlayerLists().ignored
}

export function isUserIgnored(username?: string | null): boolean {
  return listHas(getIgnoredUsers(), username)
}

export function addIgnoredUser(username: string): { ok: boolean; message: string } {
  const trimmed = username.trim()
  if (!trimmed) {
    return { ok: false, message: t('errors', 'generic_error') }
  }
  if (isUserIgnored(trimmed)) {
    return { ok: false, message: `${t('lobby', 'useraction_ignore')}: "${trimmed}"` }
  }
  addToPlayerList('ignored', trimmed)
  return {
    ok: true,
    message: `${t('lobby', 'useraction_ignore')} "${trimmed}" (${getIgnoredUsers().length})`,
  }
}

export function removeIgnoredUser(username: string): { ok: boolean; message: string } {
  const trimmed = username.trim()
  if (!trimmed) {
    return { ok: false, message: t('errors', 'generic_error') }
  }
  if (!isUserIgnored(trimmed)) {
    return { ok: false, message: `${t('errors', 'generic_error')}: "${trimmed}"` }
  }
  removeFromPlayerList('ignored', trimmed)
  return {
    ok: true,
    message: `${t('lobby', 'useraction_ignore')} "${trimmed}" (${getIgnoredUsers().length})`,
  }
}

export function handleIgnoreCommand(text: string): { handled: boolean; message: string } | null {
  const trimmed = text.trim()
  if (!trimmed.startsWith('/') && !trimmed.startsWith('\\')) {
    return null
  }

  const withoutPrefix = trimmed.substring(1).trim()
  const parts = withoutPrefix.split(/\s+/)
  const command = parts[0].toLowerCase()
  const targetUser = parts.slice(1).join(' ').trim()

  if (command === 'ignore') {
    if (!targetUser) {
      const list = getIgnoredUsers()
      if (list.length === 0) {
        return {
          handled: true,
          message: `${t('lobby', 'useraction_ignore')}: ${t('decks', 'deck_no_cards')}`,
        }
      }
      return {
        handled: true,
        message: `${t('lobby', 'useraction_ignore')} (${list.length}): [${list.join(', ')}]`,
      }
    }
    const res = addIgnoredUser(targetUser)
    return { handled: true, message: res.message }
  }

  if (command === 'unignore') {
    if (!targetUser) {
      return {
        handled: true,
        message: `${t('lobby', 'useraction_ignore')}`,
      }
    }
    const res = removeIgnoredUser(targetUser)
    return { handled: true, message: res.message }
  }

  return null
}
