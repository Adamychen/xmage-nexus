import { decodeHtmlEntities } from './htmlEntities'

export function stripTags(line: string): string {
  return line.replace(/<[^>]*>/g, '').trim()
}

/**
 * CRD-20: the signs that stand for the markers the engine writes in front of a hint
 * (`HINT_ICON_*` in `HintUtils.java`), which only the desktop client turns into pictures.
 * `src/state/hintCoverage.test.ts` fails when the engine has a marker that is not here.
 */
export const HINT_SIGNS: Readonly<Record<string, string>> = {
  ICON_GOOD: '✓',
  ICON_BAD: '✗',
  ICON_REQUIRE: '⚠',
  ICON_RESTRICT: '⊘',
  ICON_DUNGEON_ROOM_CURRENT: '●',
  ICON_DUNGEON_ROOM_NEXT: '→',
}

const HINT_MARKER = new RegExp(`(${Object.keys(HINT_SIGNS).join('|')})\\s*`, 'g')
/**
 * `MageObject.getIdName()` / `getLogName()`: the first characters of the object's id, after its name.
 * An object with no name to say (face down) leaves the id alone in its brackets.
 */
const OBJECT_ID = /\s*\(\s*\[[0-9a-f]{2,8}\]\)|\s*\[[0-9a-f]{2,8}\]/gi
/** The card behind a restriction, `PermanentImpl.addSourceObjectName`: "Can't attack (Lure [4d1])". */
const SOURCE_NOTE = /[ \t]*\((?:[^()\n]|\([^()\n]*\))*\[([0-9a-f]{3})\]\)[ \t]*$/gim

/** The card a text belongs to. */
export interface TextSubject {
  name?: string
  id?: string
}

/**
 * CRD-20: engine text as a player reads it, with its markup kept for whoever draws the colours:
 * `{this}` is the card's name, a marker is a sign, a source that is the card itself is not named
 * and no object id is left. The one place that knows this notation.
 */
export function readableEngineText(text: string, subject: TextSubject = {}): string {
  if (!text) return ''
  const { name, id } = subject
  let out = name ? text.replace(/\{this\}/gi, () => name) : text
  out = out.replace(HINT_MARKER, (_, marker: string) => `${HINT_SIGNS[marker]} `)
  if (id) out = out.replace(SOURCE_NOTE, (note, short: string) => (id.toLowerCase().startsWith(short.toLowerCase()) ? '' : note))
  return out.replace(OBJECT_ID, '')
}

/** `readableEngineText` for a place that draws no markup: a tooltip, a title, a label, the log. */
export function plainEngineText(text: string | null | undefined, subject?: TextSubject): string {
  if (!text) return ''
  return readableEngineText(decodeHtmlEntities(text), subject)
    .replace(/<\/?(?:div|br)\b[^>]*>/gi, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function sanitizePromptText(message?: string, sourceName?: string): string {
  return plainEngineText(message, { name: sourceName })
}
