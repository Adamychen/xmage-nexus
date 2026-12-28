import { t } from '../i18n'
import type { TableView } from '../net/types'
import { addToPlayerList, listHas, removeFromPlayerList } from './playerLists'

/** Adds a friend and returns the note for the chat. */
export function addFriend(username: string): string {
  addToPlayerList('friends', username)
  return t('lobby', 'friend_added', { username })
}

/** Removes a friend and returns the note for the chat. */
export function removeFriend(username: string): string {
  removeFromPlayerList('friends', username)
  return t('lobby', 'friend_removed', { username })
}

/** The friends sitting at a table, by the name the server gives their seat. AI seats never count. */
export function tableFriends(table: Pick<TableView, 'seats'>, friends: readonly string[]): string[] {
  if (friends.length === 0) return []
  return (table.seats ?? [])
    .filter((seat) => (seat.playerType ?? 'HUMAN').toUpperCase() === 'HUMAN' && listHas(friends, seat.playerName))
    .map((seat) => seat.playerName)
}
