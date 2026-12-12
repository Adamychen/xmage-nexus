import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getNews, hasUnseenNews, loadNewsCache } from './news'

export function useNewsBadge(): { unseen: boolean; refresh: () => void } {
  const [tick, setTick] = useState(0)
  const unseen = useMemo(
    () => hasUnseenNews(loadNewsCache()?.releases ?? []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tick],
  )
  // getNews() can still be in flight when the screen goes away, and the answer used to land on a
  // component that was no longer there. WhatsNew already guards its own call this way; here the
  // flag is a ref because refresh() is handed to the caller and can be fired again at any time,
  // so a local one would only cover the first call.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const refresh = useCallback(() => {
    void getNews().then(({ releases }) => {
      if (mounted.current && releases.length > 0) setTick((t) => t + 1)
    })
  }, [])
  useEffect(() => {
    refresh()
  }, [refresh])
  return { unseen, refresh }
}
