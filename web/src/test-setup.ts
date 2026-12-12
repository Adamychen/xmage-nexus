import { afterEach, beforeEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import { ensureLocaleLoaded, setLanguage } from './i18n'
import { resetScryfallClient, setScryfallPacing } from './cards/scryfallClient'

// Testing Library unmounts after each test on its own only when the framework's globals are on,
// and this config does not turn them on, so a file that never calls cleanup() leaves its tree
// mounted until the file ends. When React still has work queued at that point, its scheduler
// flushes it through setImmediate after vitest has torn the jsdom environment down, and the
// render lands in a bare Node context: "ReferenceError: window is not defined", an unhandled
// error that fails the unit job with every test passing. It made master red on the merge of #126
// and the CI of #129, both times reported against src/game/TriggerOrderDialog.test.tsx, which is
// one of the files that does not clean up. 163 of the 200 files that render already call
// cleanup(); doing it here covers the other 37 and anything written later, and calling it twice
// is a no-op for those that keep their own.
afterEach(() => {
  cleanup()
})

// La suite histórica aserta textos de UI en español. El default de la app es
// inglés (getInitialLanguage), así que los tests parten de español salvo que
// el propio spec cambie de idioma con setLanguage().
//
// Cada locale es su propio chunk desde que se cargan bajo demanda, así que fijar
// el idioma no basta: hay que esperar a que su schema esté en memoria antes de
// renderizar, o el `t()` cae al inglés y el spec falla por el texto equivocado.
beforeEach(async () => {
  setLanguage('es')
  await ensureLocaleLoaded('es')
  resetScryfallClient()
  setScryfallPacing({ spacingMs: 0, limitedSpacingMs: 0 })
})
