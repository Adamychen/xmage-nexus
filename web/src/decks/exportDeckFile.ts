import { exportDck, exportArena, exportTxt, exportDek } from './parseDck'
import { withChosenPrintings, withoutPrintings } from './exportPrintings'
import type { DeckV2 } from './types'
import { downloadBlob } from '../utils/download'

export type DeckExportKind = 'dck' | 'arena' | 'txt' | 'dek'

export type ExportableDeck = Omit<DeckV2, 'createdAt' | 'updatedAt' | 'source'>

export type ExportPrintings = 'optional' | 'always' | 'never'

export const EXPORT_PRINTINGS: Record<DeckExportKind, ExportPrintings> = {
  dck: 'always',
  arena: 'optional',
  txt: 'never',
  dek: 'never',
}

export function exportKeepsPrintings(kind: DeckExportKind, keep: boolean): boolean {
  return EXPORT_PRINTINGS[kind] === 'always' || (EXPORT_PRINTINGS[kind] === 'optional' && keep)
}

export function deckExportText(deck: ExportableDeck, kind: DeckExportKind, keepPrintings = true): string {
  const source = exportKeepsPrintings(kind, keepPrintings) ? withChosenPrintings(deck) : withoutPrintings(deck)
  return kind === 'dck' ? exportDck(source) : kind === 'arena' ? exportArena(source) : kind === 'dek' ? exportDek(source) : exportTxt(source)
}

export function deckExportFilename(deck: ExportableDeck, kind: DeckExportKind): string {
  const name = deck.name.replace(/[^a-z0-9\-_ ]/gi, '_')
  return kind === 'dck'
    ? `${name}.dck`
    : kind === 'arena'
      ? `${name}.txt`
      : kind === 'dek'
        ? `${name}.dek`
        : `${name}-plain.txt`
}

export function downloadDeckExport(deck: ExportableDeck, kind: DeckExportKind, text: string): void {
  downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), deckExportFilename(deck, kind))
}
