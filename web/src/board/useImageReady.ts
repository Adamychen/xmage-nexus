import { useEffect, useState } from 'react'

const ready = new Set<string>()

/** Whether an image has been downloaded, so that putting it on screen shows no empty frame. */
export function useImageReady(url: string | null): boolean {
  const [loaded, setLoaded] = useState<string | null>(null)
  useEffect(() => {
    if (!url || ready.has(url)) return
    let cancelled = false
    const img = new Image()
    img.src = url
    img.decode().then(() => {
      ready.add(url)
      if (!cancelled) setLoaded(url)
    }, () => {})
    return () => {
      cancelled = true
    }
  }, [url])
  return url !== null && (loaded === url || ready.has(url))
}
