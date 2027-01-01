import { useEffect, useState } from 'react'
import { useStore } from '../state/store'
import { loadShowLobby, visibleChatEntries } from './GameChat'

export function useChatUnread(chatOpen: boolean): number {
  // PNL-13: the badge counts what the tab shows, lobby filter included; the preference is read
  // again whenever the tab is opened or closed, which is the only moment it can have changed.
  const [showLobby, setShowLobby] = useState(loadShowLobby)
  useEffect(() => { setShowLobby(loadShowLobby()) }, [chatOpen])
  const myName = useStore((s) => s.conn?.username)
  const total = useStore((s) => visibleChatEntries(s.log, myName, showLobby).length)
  const [seen, setSeen] = useState(total)
  useEffect(() => {
    if (chatOpen || total < seen) setSeen(total)
  }, [chatOpen, total, seen])
  return chatOpen ? 0 : Math.max(0, total - seen)
}
