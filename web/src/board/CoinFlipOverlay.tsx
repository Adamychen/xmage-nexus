import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { useStore, isBlockingModal } from '../state/store'
import { useTranslation } from '../i18n'
import { soundManager } from '../audio/soundManager'
import { clearCoinFlipFx, useCoinFlipFx, COIN_EXIT_MS, COIN_FLIP_MS, COIN_LANDING } from './coinFlipFx'
import { fxTimeline, gsap } from '../fx/fxEngine'
import { vfx } from '../fx/vfxEngine'
import './CoinFlipOverlay.css'

type Vars = CSSProperties & Record<`--${string}`, string>

/** Depth of each disc of the edge, in px: stacked under perspective they read as one thickness. */
const EDGE = [-5, -3, -1, 1, 3, 5]
/** Three turns and a half: it leaves showing the back and lands on the front. */
const TOSS_DEG = 1260
/** The light falls from above and a little towards the player. */
const LIGHT_DEG = 28
const WOBBLE_DEG = 44
const RIM_SPARKS = 12

/** How far a face turned `deg` away from the player is from the light: 0 lit, 1 in the dark. */
function shadeOf(deg: number): number {
  return 1 - Math.max(0, Math.cos(((deg - LIGHT_DEG) * Math.PI) / 180))
}

function burstFromRim(coin: HTMLElement): void {
  const rect = coin.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return
  const x = rect.left + rect.width / 2
  const y = rect.top + rect.height / 2
  const r = rect.width / 2
  vfx.shockwave(x, y, 'gold', { startR: r, endR: r * 2.5, lineWidth: 5, duration: 0.46 })
  vfx.shockwave(x, y, 'W', { startR: r * 0.9, endR: r * 1.8, lineWidth: 2.5, duration: 0.32 })
  for (let i = 0; i < RIM_SPARKS; i++) {
    const a = (Math.PI * 2 * i) / RIM_SPARKS
    vfx.sparkBurst(x + Math.cos(a) * r, y + Math.sin(a) * r, 'gold', { count: 3, speed: 150, size: 3.4, life: 0.5, gravity: 60 })
  }
}

function CoinFace({ side, initial }: { side: 'front' | 'back'; initial: string | null }) {
  return (
    <span className={`coin-face coin-${side}`}>
      <svg className="coin-beads" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="41.5" pathLength="180" />
      </svg>
      <span className="coin-field">
        {initial
          ? <span className="coin-initial">{initial}</span>
          : (
            <svg className="coin-star" viewBox="0 0 100 100">
              <path d="M50 14 L57 43 L86 50 L57 57 L50 86 L43 57 L14 50 L43 43 Z" />
            </svg>
          )}
      </span>
      <span className="coin-glare" />
      <span className="coin-shade" />
    </span>
  )
}

export default function CoinFlipOverlay() {
  const coin = useCoinFlipFx()
  const { t } = useTranslation()
  const modalOpen = useStore(isBlockingModal)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (coin && modalOpen) clearCoinFlipFx()
  }, [coin, modalOpen])

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!coin || modalOpen || !root) return
    // The global GSAP clock already carries the effects speed, so this is written at speed 1.
    const total = COIN_FLIP_MS / 1000
    const exit = COIN_EXIT_MS / 1000

    if (!coin.spin) {
      const tl = fxTimeline(undefined, { allowReducedMotion: true })
      tl?.fromTo(root, { opacity: 0 }, { opacity: 1, duration: 0.15, ease: 'power2.out' })
        .to(root, { opacity: 0, duration: exit, ease: 'power2.in' }, total)
      return () => { tl?.kill() }
    }

    const tl = fxTimeline()
    if (!tl) return

    const one = (selector: string) => root.querySelector<HTMLElement>(selector)!
    const stage = one('.coin-stage')
    const body = one('.coin-body')
    const shadow = one('.coin-shadow')
    const caption = one('.coin-caption')
    const shades = [one('.coin-front .coin-shade'), one('.coin-back .coin-shade')]
    const glares = [one('.coin-front .coin-glare'), one('.coin-back .coin-glare')]

    /** The one pose everything is drawn from: flight (0..1), wobble left (1..0) and light pass. */
    const pose = { flight: 0, wobble: 1, pass: 0 }
    const draw = () => {
      const height = 4 * pose.flight * (1 - pose.flight)
      const landed = pose.flight >= 1
      // It lands flat and rocks from there: the tilt grows in the first eighth, so nothing jumps.
      const tilt = landed ? WOBBLE_DEG * pose.wobble ** 1.5 * Math.min(1, (1 - pose.wobble) * 8) : 0
      const phase = (1 - pose.wobble) * Math.PI * 5
      const turn = landed ? tilt * Math.cos(phase) : -TOSS_DEG * (1 - pose.flight)
      gsap.set(body, {
        y: 64 * (1 - pose.flight) ** 2 - 46 * height,
        z: 250 * height,
        rotateX: turn,
        rotateY: landed ? tilt * Math.sin(phase) : 0,
        rotateZ: landed ? 0 : -14 * (1 - pose.flight),
      })
      gsap.set(shadow, { x: 26 * height, y: 10 + 84 * height, scale: 1 - 0.22 * height, opacity: 0.85 - 0.5 * height })
      shades.forEach((el, i) => {
        const deg = turn + (i === 0 ? 0 : 180)
        gsap.set(el, { opacity: 0.72 * shadeOf(deg) })
        const slide = landed && pose.pass > 0 ? -130 + 260 * pose.pass : 120 * Math.sin((deg * Math.PI) / 180)
        gsap.set(glares[i], { yPercent: slide })
      })
    }

    const landAt = total * COIN_LANDING
    draw()
    tl.fromTo(stage, { opacity: 0 }, { opacity: 1, duration: 0.09, ease: 'none' }, 0)
      .to(pose, { flight: 1, duration: landAt, ease: 'none', onUpdate: draw }, 0)
      .call(() => {
        soundManager.play('coin_land', 'game')
        burstFromRim(stage)
      }, undefined, landAt)
      .fromTo(caption, { opacity: 0, y: -10 }, { opacity: 1, y: 0, duration: 0.16, ease: 'power2.out' }, landAt)
      .to(pose, { wobble: 0, duration: 0.4, ease: 'power1.out', onUpdate: draw }, landAt)
      .to(pose, { pass: 1, duration: 0.34, ease: 'power1.inOut', onUpdate: draw }, landAt + 0.16)
      .to(caption, { opacity: 0, duration: exit * 0.7, ease: 'power1.in' }, total)
      .to(stage, { opacity: 0, scale: 1.3, duration: exit, ease: 'power1.in' }, total)

    return () => { tl.kill() }
  }, [coin, modalOpen])

  if (!coin || modalOpen) return null

  const initial = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? null

  return (
    <div className="coin-flip-overlay" aria-hidden="true">
      <div
        key={coin.id}
        ref={rootRef}
        className={`coin-flip-coin ${coin.spin ? 'is-spin' : 'is-fade'}`}
        style={{ '--coin-color': coin.color, '--coin-back-color': coin.other?.color ?? 'var(--ink-3)' } as Vars}
      >
        <div className="coin-stage">
          <span className="coin-shadow" />
          <div className="coin-body">
            {EDGE.map((z) => <span key={z} className="coin-edge" style={{ transform: `translateZ(${z}px)` }} />)}
            <CoinFace side="front" initial={initial(coin.name)} />
            <CoinFace side="back" initial={coin.other ? initial(coin.other.name) : null} />
          </div>
        </div>
        <span className="coin-caption">
          {coin.mine ? t('dialogs', 'mulligan_you_start') : t('dialogs', 'mulligan_they_start', { name: coin.name })}
        </span>
      </div>
    </div>
  )
}
