import { CLASSIC_CARD_ASPECT, COMPACT_CARD_ASPECT } from '../compactCard'
import { itemModel, type ItemKind } from './itemModel'
import { BOARD_RELAYOUT_EVENT } from './relayout'
import { solveBoardLayout, type BoardLayoutKind, type RowSpec, type SeatInput, type SeatOut } from './solveBoardLayout'
import type { BandOut } from './solveRow'

export interface BandRegistration {
  id: string
  el: HTMLElement
  items: ItemKind[]
  minWidthCards?: number
  maxWidthNeed?: boolean
  maxLines?: number
  fixedLines?: number
  extraHeight?: number
  preferOneLine?: boolean
  evenLines?: boolean
}

/** BRD-21: before the board is solved, and once its sizes are written. */
export type ChipRoomPhase = 'unsolved' | 'solved'

export interface ChipRegistration {
  el: HTMLElement
  /** Whose chip it is: a zone is reused for another player, who may hold the same items. */
  owner: string
  /**
   * BRD-21: gives or takes back the room the creatures row leaves beside the chip, and says whether
   * it changed. `unsolved` drops a room held for another board; `solved` reads the board drawn
   * without it and makes the room if the cards reach the chip.
   */
  room: (phase: ChipRoomPhase) => boolean
}

export interface SeatRegistration {
  seat: HTMLElement
  creaturesRow: HTMLElement
  permanentsRow: HTMLElement
  own: boolean
  compactPod: boolean
  compact: boolean
  tilted: boolean
  chip?: ChipRegistration
  rows: { creatures: BandRegistration[]; permanents: BandRegistration[] }
}

export interface LayoutOptions {
  layout: BoardLayoutKind
  opponentsCappedByOwn: boolean
}

const tokens = new WeakMap<Element, number>()
let tokenCount = 0

function tokenOf(el: Element | null): number {
  if (!el) return 0
  let token = tokens.get(el)
  if (token === undefined) {
    tokenCount += 1
    token = tokenCount
    tokens.set(el, token)
  }
  return token
}

export function registrationSignature(reg: SeatRegistration): string {
  const band = (b: BandRegistration) => [b.id, tokenOf(b.el), b.items, b.minWidthCards, b.maxWidthNeed, b.maxLines, b.fixedLines, b.extraHeight, b.preferOneLine, b.evenLines]
  return JSON.stringify([
    tokenOf(reg.seat),
    tokenOf(reg.creaturesRow),
    tokenOf(reg.permanentsRow),
    reg.own,
    reg.compactPod,
    reg.compact,
    reg.tilted,
    tokenOf(reg.chip?.el ?? null),
    reg.chip?.owner,
    reg.rows.creatures.map(band),
    reg.rows.permanents.map(band),
  ])
}

function num(value: string): number {
  const n = parseFloat(value)
  return Number.isFinite(n) ? n : 0
}

function validBox(box: { width: number; height: number }): boolean {
  return box.width > 0 && box.height > 0
}

function contentBox(el: HTMLElement): { width: number; height: number } {
  const cs = getComputedStyle(el)
  return {
    width: el.clientWidth - num(cs.paddingLeft) - num(cs.paddingRight),
    height: el.clientHeight - num(cs.paddingTop) - num(cs.paddingBottom),
  }
}

function inFlow(bands: BandRegistration[]): BandRegistration[] {
  return bands.filter((b) => getComputedStyle(b.el).position !== 'absolute')
}

function rowSpec(bands: BandRegistration[], reg: SeatRegistration): RowSpec {
  if (bands.length === 0) return { bands: [], gap: 0, padX: 0, padY: 0, rowGap: 0, bandGap: 0 }
  const styles = bands.map((b) => getComputedStyle(b.el))
  const bandGap = num(getComputedStyle(bands[0].el.parentElement ?? bands[0].el).columnGap)
  return {
    bands: bands.map((b, i) => ({
      id: b.id,
      items: b.items.map((item) => itemModel(item, { compact: reg.compact, tilted: reg.tilted })),
      minWidthCards: b.minWidthCards,
      maxWidthNeed: b.maxWidthNeed,
      padX: (num(styles[i].paddingLeft) + num(styles[i].paddingRight)) / 2,
      maxLines: b.maxLines,
      fixedLines: b.fixedLines,
      extraHeight: b.extraHeight,
      preferOneLine: b.preferOneLine,
      evenLines: b.evenLines,
    })),
    gap: Math.max(...styles.map((cs) => num(cs.columnGap))),
    padX: 0,
    padY: Math.max(...styles.map((cs) => num(cs.paddingTop))),
    rowGap: Math.max(...styles.map((cs) => num(cs.rowGap))),
    bandGap,
  }
}

function px(value: number): string {
  return `${value}px`
}

function setVar(el: HTMLElement, name: string, value: string): boolean {
  if (el.style.getPropertyValue(name) === value) return false
  el.style.setProperty(name, value)
  return true
}

function setAttr(el: HTMLElement, name: string, value: string | null): boolean {
  if (el.getAttribute(name) === value) return false
  if (value === null) el.removeAttribute(name)
  else el.setAttribute(name, value)
  return true
}

/** BRD-35: items per line of a wrapped band, so its lines hold the same count (10 in 2 lines: 5 and 5). */
export function bandColumns(count: number, lines: number): number {
  return lines > 1 && count > 0 ? Math.ceil(count / lines) : 0
}

/** BRD-35: width of the widest line when the items are cut into lines of `cols` (item widths at the band's card size). */
export function balancedLineWidth(widths: number[], cols: number, gap: number): number {
  let widest = 0
  for (let i = 0; i < widths.length; i += cols) {
    const line = widths.slice(i, i + cols)
    widest = Math.max(widest, line.reduce((s, w) => s + w, 0) + Math.max(0, line.length - 1) * gap)
  }
  return widest
}

function writeBand(el: HTMLElement, band: BandOut, items: ItemKind[], shape: { compact: boolean; tilted: boolean }): boolean {
  const count = items.length
  let changed = setVar(el, '--card-w', px(band.cardW))
  const cols = bandColumns(count, band.lines)
  changed = setAttr(el, 'data-band-cols', cols > 0 ? String(cols) : null) || changed
  if (cols > 0) changed = setVar(el, '--band-cols', String(cols)) || changed
  else if (el.style.getPropertyValue('--band-cols') !== '') {
    el.style.removeProperty('--band-cols')
    changed = true
  }
  let spare = ''
  let line = ''
  if (cols > 0) {
    const cs = getComputedStyle(el)
    const gap = num(cs.columnGap)
    const widths = Array.from(el.children, (child) => {
      const box = child as HTMLElement
      const ms = getComputedStyle(box)
      return box.offsetWidth + num(ms.marginLeft) + num(ms.marginRight)
    }).filter((w) => w > 0)
    // The cards of a band can reach their new size a render later than the engine writes it (a
    // pile measures itself in React), so the line is also measured from the items as the solver
    // modelled them and the wider of the two wins: a line read too narrow would cut the band.
    const modelled = items.map((item) => {
      const model = itemModel(item, shape)
      return model.a * band.cardW + model.b
    })
    const lineW = Math.max(balancedLineWidth(widths, cols, gap), balancedLineWidth(modelled, cols, gap))
    const room = band.width - num(cs.paddingLeft) - num(cs.paddingRight)
    spare = px(Math.max(0, Math.floor(room - lineW - 2)))
    line = px(Math.ceil(lineW) + num(cs.paddingLeft) + num(cs.paddingRight) + 1)
  }
  if (spare) changed = setVar(el, '--band-spare', spare) || changed
  else if (el.style.getPropertyValue('--band-spare') !== '') {
    el.style.removeProperty('--band-spare')
    changed = true
  }
  if (line) changed = setVar(el, '--band-line', line) || changed
  else if (el.style.getPropertyValue('--band-line') !== '') {
    el.style.removeProperty('--band-line')
    changed = true
  }
  if (el.style.flexBasis !== px(band.width) || el.style.flexGrow !== '0' || el.style.flexShrink !== '0') {
    el.style.flex = `0 0 ${band.width}px`
    changed = true
  }
  changed = setAttr(el, 'data-band-lines', band.lines > 1 ? String(band.lines) : null) || changed
  changed = setAttr(el, 'data-band-overflow', band.overflow ? '' : null) || changed
  changed = setAttr(el, 'data-band-fits', band.fits ? '' : null) || changed
  return changed
}

function clearBand(el: HTMLElement): boolean {
  let changed = false
  if (el.style.getPropertyValue('--card-w') !== '') {
    el.style.removeProperty('--card-w')
    changed = true
  }
  if (el.style.flexBasis !== '') {
    el.style.removeProperty('flex')
    el.style.removeProperty('flex-basis')
    el.style.removeProperty('flex-grow')
    el.style.removeProperty('flex-shrink')
    changed = true
  }
  changed = setAttr(el, 'data-band-lines', null) || changed
  changed = setAttr(el, 'data-band-cols', null) || changed
  changed = setAttr(el, 'data-band-overflow', null) || changed
  changed = setAttr(el, 'data-band-fits', null) || changed
  return changed
}

/**
 * BRD-21: a seat does not go back to a size it has just left by a pixel. The cards are what the
 * row's height is made of, so writing a card width changes the box the next solve measures: without
 * this the two answers can chase each other, and a seat sat flipping between 111 px and 112 px on
 * every frame, for ever. A size it has not had yet is taken, however near (BRD-25): it is the next
 * step towards the answer, and keeping the one before made the size depend on the way there.
 */
const CARD_W_HYSTERESIS_PX = 1.5
const MAX_NEAR_STEPS = 4
const nearSizesLeft = new WeakMap<HTMLElement, number[]>()

export function settledCardW(seat: HTMLElement, solved: number): number {
  const current = parseFloat(seat.style.getPropertyValue('--zone-card-w'))
  if (!Number.isFinite(current) || Math.abs(solved - current) >= CARD_W_HYSTERESIS_PX) {
    nearSizesLeft.delete(seat)
    return solved
  }
  if (solved === current) return current
  const left = nearSizesLeft.get(seat) ?? []
  if (left.length >= MAX_NEAR_STEPS || left.includes(solved)) return current
  nearSizesLeft.set(seat, [...left, current])
  return solved
}

function writeSeat(reg: SeatRegistration, out: SeatOut): boolean {
  const cardW = settledCardW(reg.seat, out.zoneCardW)
  let changed = setVar(reg.seat, '--zone-card-w', px(cardW))
  changed = setVar(reg.seat, '--card-w', px(cardW)) || changed
  const rows = [
    [reg.rows.creatures, out.rows.creatures.bands],
    [reg.rows.permanents, out.rows.permanents.bands],
  ] as const
  for (const [regs, outs] of rows) {
    const solved = new Map(outs.map((band) => [band.id, band]))
    for (const band of regs) {
      const result = solved.get(band.id)
      changed = (result ? writeBand(band.el, result, band.items, { compact: reg.compact, tilted: reg.tilted }) : clearBand(band.el)) || changed
    }
  }
  return changed
}

/**
 * Holds every registered seat of one board and lays them out with the pure
 * solver (BRD-25). One ResizeObserver watches the board, the seats and their
 * status rows; any change schedules a single animation frame that measures the
 * inputs, solves once and writes only the values that differ.
 */
export class BoardLayoutEngine {
  private seats = new Map<string, SeatRegistration>()
  private board: HTMLElement | null = null
  private observed = new Set<Element>()
  private ro: ResizeObserver | null = null
  private frame: number | null = null
  private options: LayoutOptions
  onSolved: ((ownCardW: number | undefined) => void) | null = null
  private listening = false
  private readonly relayout = () => this.schedule()

  constructor(options: LayoutOptions) {
    this.options = options
  }

  configure(options: LayoutOptions): void {
    if (options.layout === this.options.layout && options.opponentsCappedByOwn === this.options.opponentsCappedByOwn) return
    this.options = options
    this.schedule()
  }

  setBoard(el: HTMLElement | null): void {
    if (el === this.board) return
    this.board = el
    this.sync()
    this.schedule()
  }

  register(key: string, reg: SeatRegistration): void {
    this.seats.set(key, reg)
    this.sync()
    this.schedule()
  }

  unregister(key: string): void {
    if (!this.seats.delete(key)) return
    this.sync()
    this.schedule()
  }

  schedule(): void {
    if (this.frame !== null || typeof requestAnimationFrame === 'undefined') return
    this.frame = requestAnimationFrame(() => {
      this.frame = null
      this.flush()
    })
  }

  flush(): boolean {
    const chips = [...this.seats.values()].flatMap((reg) => (reg.chip ? [reg.chip] : []))
    for (const chip of chips) chip.room('unsolved')
    let solved = this.solve()
    // BRD-21: the room beside a chip is asked of the board just written and answered in the same
    // task, so the board is painted once, with its last sizes. One more solve is all it can take:
    // a room that was made is held, and nothing asks again until the board is another one.
    if (solved && chips.filter((chip) => chip.room('solved')).length > 0) {
      const changed = solved.changed
      solved = this.solve() ?? solved
      solved.changed ||= changed
    }
    this.onSolved?.(solved?.own)
    if (solved?.changed) window.dispatchEvent(new Event(BOARD_RELAYOUT_EVENT))
    return solved?.changed ?? false
  }

  private solve(): { changed: boolean; own: number | undefined } | null {
    const measured: Array<{ reg: SeatRegistration; input: SeatInput }> = []
    for (const [key, reg] of this.seats) {
      const rowBoxes = { creatures: contentBox(reg.creaturesRow), permanents: contentBox(reg.permanentsRow) }
      if (!validBox(rowBoxes.creatures) || !validBox(rowBoxes.permanents)) continue
      measured.push({
        reg,
        input: {
          id: key,
          own: reg.own,
          rowBoxes,
          compactPod: reg.compactPod,
          rows: { creatures: rowSpec(inFlow(reg.rows.creatures), reg), permanents: rowSpec(inFlow(reg.rows.permanents), reg) },
          capW: Infinity,
        },
      })
    }
    if (measured.length === 0) return null
    const out = solveBoardLayout({
      layout: this.options.layout,
      seats: measured.map((m) => m.input),
      aspect: measured[0].reg.compact ? COMPACT_CARD_ASPECT : CLASSIC_CARD_ASPECT,
      opponentsCappedByOwn: this.options.opponentsCappedByOwn,
    })
    let changed = false
    let own: number | undefined
    out.seats.forEach((seatOut, i) => {
      const { reg } = measured[i]
      changed = writeSeat(reg, seatOut) || changed
      if (reg.own && own === undefined) own = seatOut.zoneCardW
    })
    return { changed, own }
  }

  dispose(): void {
    if (this.frame !== null && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(this.frame)
    this.frame = null
    if (this.listening) window.removeEventListener(BOARD_RELAYOUT_EVENT, this.relayout)
    this.listening = false
    this.ro?.disconnect()
    this.ro = null
    this.observed.clear()
    this.seats.clear()
    this.board = null
  }

  private sync(): void {
    if (!this.listening && typeof window !== 'undefined') {
      window.addEventListener(BOARD_RELAYOUT_EVENT, this.relayout)
      this.listening = true
    }
    if (typeof ResizeObserver === 'undefined') return
    this.ro ??= new ResizeObserver(() => this.schedule())
    const wanted = new Set<Element>()
    if (this.board) wanted.add(this.board)
    for (const reg of this.seats.values()) {
      wanted.add(reg.seat)
      wanted.add(reg.creaturesRow)
      wanted.add(reg.permanentsRow)
      if (reg.chip) wanted.add(reg.chip.el)
    }
    for (const el of this.observed) {
      if (!wanted.has(el)) {
        this.ro.unobserve(el)
        this.observed.delete(el)
      }
    }
    for (const el of wanted) {
      if (!this.observed.has(el)) {
        this.ro.observe(el)
        this.observed.add(el)
      }
    }
  }
}
