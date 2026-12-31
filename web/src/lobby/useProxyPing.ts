import { useEffect, useState } from 'react'
import { measurePing } from '../net/commands'

export const PING_INTERVAL_MS = 15000

export function useProxyPing(): number | null {
  const [ms, setMs] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    const measure = async () => {
      if (document.hidden) return
      const value = await measurePing()
      if (!cancelled) setMs(value)
    }
    void measure()
    const timer = setInterval(() => void measure(), PING_INTERVAL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [])

  return ms
}
