import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearActiveDraft,
  clearActiveGame,
  clearActiveConstruct,
  loadActiveConstruct,
  saveActiveConstruct,
  saveConstructSelection,
  loadConstructSelection,
  loadActiveDraft,
  loadActiveGame,
  loadConn,
  loadAppearanceSettings,
  saveAppearanceSettings,
  DEFAULT_APPEARANCE,
  loadFxSettings,
  saveActiveDraft,
  saveActiveGame,
  saveConn,
  saveFxSettings,
  loadAudioSettings,
  loadMusicSettings,
  saveMusicSettings,
  DEFAULT_MUSIC_SETTINGS,
  saveAudioSettings,
  loadPhaseStops,
  savePhaseStops,
  loadGameplayPreset,
  saveGameplayPreset,
  loadDeckStacksScale,
  saveDeckStacksScale,
  DECK_STACKS_SCALE_KEY,
  loadDeckEditorView,
  saveDeckEditorView,
  DECK_EDITOR_VIEW_KEY,
  DECK_EDITOR_VIEWS,
  loadDeckStacksGroup,
  saveDeckStacksGroup,
  DECK_STACKS_GROUP_KEY,
  loadDeckStacksSort,
  saveDeckStacksSort,
  DECK_STACKS_SORT_KEY,
  loadDeckStacksCopies,
  saveDeckStacksCopies,
  DECK_STACKS_COPIES_KEY,
  loadDeckEditorDrawer,
  saveDeckEditorDrawer,
  DECK_EDITOR_DRAWER_KEY,
  loadDeckStacksSeparateCreatures,
  saveDeckStacksSeparateCreatures,
  DECK_STACKS_SEPARATE_CREATURES_KEY,
  loadDeckExportPrintings,
  saveDeckExportPrintings,
  DECK_EXPORT_PRINTINGS_KEY,
  type DeckEditorView,
  type DeckStacksGroup,
  type DeckStacksSort,
  type DeckStacksCopies,
  saveResumeToken,
  loadResumeToken,
  clearResumeToken,
  DEFAULT_AUDIO_SETTINGS,
  loadTurnRecap,
  saveTurnRecap,
  type ConnectionInfo,
  type FxSettings,
  type AudioSettings,
} from './persistence'

describe('persistence', () => {
  const mockStorage: Record<string, string> = {}

  beforeEach(() => {
    for (const k of Object.keys(mockStorage)) {
      delete mockStorage[k]
    }
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => mockStorage[key] ?? null,
      setItem: (key: string, value: string) => {
        mockStorage[key] = value
      },
      removeItem: (key: string) => {
        delete mockStorage[key]
      },
      clear: () => {
        for (const k of Object.keys(mockStorage)) {
          delete mockStorage[k]
        }
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('connection info', () => {
    it('returns null when nothing is stored', () => {
      expect(loadConn()).toBeNull()
    })

    it('saves and loads connection info correctly', () => {
      const conn: ConnectionInfo = {
        wsHost: '127.0.0.1',
        proxyPort: 8787,
        serverHost: 'beta.xmage.today',
        port: 17171,
        username: 'alice',
        password: 'secret',
      }
      saveConn(conn)
      expect(loadConn()).toEqual({ ...conn, password: '' })
    })

    it('LBY-17: a saved connection written with a password reads back with no password key', () => {
      saveConn({
        wsHost: '127.0.0.1',
        proxyPort: 8787,
        serverHost: 'localhost',
        port: 17171,
        username: 'alice',
        password: 'secret',
      })
      expect(mockStorage['mage-web-conn']).not.toContain('secret')
      expect(JSON.parse(mockStorage['mage-web-conn'])).not.toHaveProperty('password')
      expect(loadConn()?.password).toBe('')
    })

    it('LBY-17: a legacy record that still holds a password is cleaned on load', () => {
      mockStorage['mage-web-conn'] = JSON.stringify({
        wsHost: 'localhost',
        proxyPort: 8787,
        serverHost: 'localhost',
        port: 17171,
        username: 'alice',
        password: 'legacy-secret',
      })
      expect(loadConn()?.username).toBe('alice')
      expect(mockStorage['mage-web-conn']).not.toContain('legacy-secret')
      expect(JSON.parse(mockStorage['mage-web-conn'])).not.toHaveProperty('password')
    })

    it('removes connection info when saving null', () => {
      saveConn({
        wsHost: 'localhost',
        proxyPort: 8787,
        serverHost: 'localhost',
        port: 17171,
        username: 'bob',
        password: '',
      })
      expect(loadConn()).not.toBeNull()
      saveConn(null)
      expect(loadConn()).toBeNull()
    })

    it('follows the build quick tunnel when the saved one is a different tunnel', () => {
      vi.stubEnv('VITE_DEFAULT_PROXY_HOST', 'wss://live-tunnel.trycloudflare.com')
      try {
        saveConn({
          wsHost: 'wss://dead-tunnel.trycloudflare.com',
          proxyPort: 443,
          serverHost: 'beta.xmage.today',
          port: 17171,
          username: 'alice',
          password: '',
          flagName: 'es',
        })
        expect(loadConn()).toMatchObject({
          wsHost: 'wss://live-tunnel.trycloudflare.com',
          serverHost: 'beta.xmage.today',
          username: 'alice',
          flagName: 'es',
        })
        expect(JSON.parse(mockStorage['mage-web-conn']).wsHost).toBe('wss://live-tunnel.trycloudflare.com')
      } finally {
        vi.unstubAllEnvs()
      }
    })

    it('keeps a saved host that is not a quick tunnel', () => {
      vi.stubEnv('VITE_DEFAULT_PROXY_HOST', 'wss://live-tunnel.trycloudflare.com')
      try {
        saveConn({
          wsHost: 'wss://my-own-proxy.example.org',
          proxyPort: 443,
          serverHost: 'beta.xmage.today',
          port: 17171,
          username: 'alice',
          password: '',
        })
        expect(loadConn()?.wsHost).toBe('wss://my-own-proxy.example.org')
      } finally {
        vi.unstubAllEnvs()
      }
    })

    it('keeps a saved tunnel when the build default is not a quick tunnel', () => {
      vi.stubEnv('VITE_DEFAULT_PROXY_HOST', 'wss://my-own-proxy.example.org')
      try {
        saveConn({
          wsHost: 'wss://dead-tunnel.trycloudflare.com',
          proxyPort: 443,
          serverHost: 'beta.xmage.today',
          port: 17171,
          username: 'alice',
          password: '',
        })
        expect(loadConn()?.wsHost).toBe('wss://dead-tunnel.trycloudflare.com')
      } finally {
        vi.unstubAllEnvs()
      }
    })

    it('migrates legacy format with single host property', () => {
      mockStorage['mage-web-conn'] = JSON.stringify({
        host: 'beta.xmage.today',
        port: 17171,
        username: 'legacy_user',
        password: '',
      })
      const loaded = loadConn()
      expect(loaded).toEqual({
        wsHost: 'beta.xmage.today',
        proxyPort: 8787,
        serverHost: 'beta.xmage.today',
        port: 17171,
        username: 'legacy_user',
        password: '',
      })
    })
  })

  describe('active game persistence', () => {
    it('returns null when no active game is saved', () => {
      expect(loadActiveGame()).toBeNull()
    })

    it('saves and loads active game data', () => {
      saveActiveGame('game-uuid-123', 'table-uuid-456')
      const active = loadActiveGame()
      expect(active).not.toBeNull()
      expect(active?.gameId).toBe('game-uuid-123')
      expect(active?.tableId).toBe('table-uuid-456')
      expect(active?.role).toBe('player')
      expect(typeof active?.savedAt).toBe('number')
    })

    it('saves and loads active game with watcher role', () => {
      saveActiveGame('watch-123', undefined, 'watcher')
      const active = loadActiveGame()
      expect(active?.gameId).toBe('watch-123')
      expect(active?.role).toBe('watcher')
    })

    it('clears active game when clearActiveGame() is called', () => {
      saveActiveGame('game-uuid-123')
      expect(loadActiveGame()).not.toBeNull()
      clearActiveGame()
      expect(loadActiveGame()).toBeNull()
    })

    it('clears active game when passing null to saveActiveGame()', () => {
      saveActiveGame('game-uuid-123')
      expect(loadActiveGame()).not.toBeNull()
      saveActiveGame(null)
      expect(loadActiveGame()).toBeNull()
    })

    it('expires and clears games older than 3 hours', () => {
      const fourHoursAgo = Date.now() - 4 * 60 * 60 * 1000
      mockStorage['mage-web-active-game'] = JSON.stringify({
        gameId: 'old-game-123',
        tableId: null,
        savedAt: fourHoursAgo,
      })

      expect(loadActiveGame()).toBeNull()
      expect(mockStorage['mage-web-active-game']).toBeUndefined()
    })
  })

  describe('active draft persistence', () => {
    const draft = (id: string) => ({ draftId: id, message: { draftView: { boosterNum: 1 } } }) as never

    it('returns null when no draft is saved', () => {
      expect(loadActiveDraft()).toBeNull()
    })

    it('saves and loads the draft snapshot with its tournament id', () => {
      saveActiveDraft(draft('draft-uuid-123'), 'tournament-uuid-456')
      const active = loadActiveDraft()
      expect(active?.draft.draftId).toBe('draft-uuid-123')
      expect(active?.draft.message).toEqual({ draftView: { boosterNum: 1 } })
      expect(active?.tournamentId).toBe('tournament-uuid-456')
      expect(typeof active?.savedAt).toBe('number')
    })

    it('never stores the synthetic "draft" fallback id', () => {
      saveActiveDraft(draft('draft'))
      expect(loadActiveDraft()).toBeNull()
      expect(mockStorage['mage-web-active-draft']).toBeUndefined()
    })

    it('ignores corrupt snapshots', () => {
      mockStorage['mage-web-active-draft'] = JSON.stringify({ draft: { draftId: 'd1' }, savedAt: Date.now() })
      expect(loadActiveDraft()).toBeNull()
    })

    it('clears the draft when clearActiveDraft() is called', () => {
      saveActiveDraft(draft('draft-uuid-123'))
      expect(loadActiveDraft()).not.toBeNull()
      clearActiveDraft()
      expect(loadActiveDraft()).toBeNull()
    })

    it('clears the draft when passing null to saveActiveDraft()', () => {
      saveActiveDraft(draft('draft-uuid-123'))
      saveActiveDraft(null)
      expect(loadActiveDraft()).toBeNull()
    })

    it('expires and clears drafts older than 3 hours', () => {
      const fourHoursAgo = Date.now() - 4 * 60 * 60 * 1000
      mockStorage['mage-web-active-draft'] = JSON.stringify({
        draft: draft('old-draft-123'),
        tournamentId: null,
        savedAt: fourHoursAgo,
      })

      expect(loadActiveDraft()).toBeNull()
      expect(mockStorage['mage-web-active-draft']).toBeUndefined()
    })

    describe('pick timer', () => {
      const pickSnapshot = (timeout: number, picking = true) =>
        ({ draftId: 'draft-uuid-123', message: { draftView: { boosterNum: 1 }, draftPickView: { booster: {}, picks: {}, picking, timeout } } }) as never

      afterEach(() => {
        vi.useRealTimers()
      })

      it('restores the pick timeout minus the time elapsed since the snapshot was saved', () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-10-17T10:00:00Z'))
        saveActiveDraft(pickSnapshot(60))
        vi.setSystemTime(new Date('2026-10-17T10:00:20Z'))
        expect(loadActiveDraft()?.draft.message.draftPickView?.timeout).toBe(40)
      })

      it('never restores a negative pick timeout', () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-10-17T10:00:00Z'))
        saveActiveDraft(pickSnapshot(60))
        vi.setSystemTime(new Date('2026-10-17T10:01:30Z'))
        expect(loadActiveDraft()?.draft.message.draftPickView?.timeout).toBe(0)
      })

      it('leaves the timeout of a snapshot that is not picking untouched', () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-10-17T10:00:00Z'))
        saveActiveDraft(pickSnapshot(0, false))
        vi.setSystemTime(new Date('2026-10-17T10:00:20Z'))
        expect(loadActiveDraft()?.draft.message.draftPickView?.timeout).toBe(0)
      })
    })
  })

  describe('active construct persistence', () => {
    const construct = {
      deckName: 'Draft Pool',
      pool: { 'c-1': { id: 'c-1', name: 'Forest' } },
      tableId: 'table-1',
      parentTableId: null,
      timeLeft: 600,
    }

    afterEach(() => {
      vi.useRealTimers()
    })

    it('restores the pending construct with the time left since it was saved', () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-10-17T10:00:00Z'))
      saveActiveConstruct(construct)
      vi.setSystemTime(new Date('2026-10-17T10:02:00Z'))
      expect(loadActiveConstruct()).toMatchObject({ tableId: 'table-1', deckName: 'Draft Pool', timeLeft: 480 })
    })

    it('discards a construct whose timer already ran out', () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-10-17T10:00:00Z'))
      saveActiveConstruct(construct)
      vi.setSystemTime(new Date('2026-10-17T10:11:00Z'))
      expect(loadActiveConstruct()).toBeNull()
      expect(localStorage.getItem('mage-web-active-construct')).toBeNull()
    })

    it('discards a construct saved more than an hour ago', () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-10-17T10:00:00Z'))
      saveActiveConstruct({ ...construct, timeLeft: 100000 })
      vi.setSystemTime(new Date('2026-10-17T11:00:01Z'))
      expect(loadActiveConstruct()).toBeNull()
    })

    it('clears a snapshot without a table id instead of restoring it', () => {
      localStorage.setItem('mage-web-active-construct', JSON.stringify({ construct: { ...construct, tableId: '' }, savedAt: Date.now() }))
      expect(loadActiveConstruct()).toBeNull()
      expect(localStorage.getItem('mage-web-active-construct')).toBeNull()
    })

    it('saving null or clearing removes the snapshot', () => {
      saveActiveConstruct(construct)
      saveActiveConstruct(null)
      expect(loadActiveConstruct()).toBeNull()
      saveActiveConstruct(construct)
      clearActiveConstruct()
      expect(loadActiveConstruct()).toBeNull()
    })

    describe('construct selection', () => {
      const selection = {
        main: [{ cardName: 'Forest', setCode: 'DMU', cardNumber: '277', amount: 3 }],
        pool: [{ cardName: 'Pool Card 100', setCode: 'M21', cardNumber: '101', amount: 1 }],
      }

      it('restores the saved selection for the same construct table', () => {
        saveConstructSelection('table-1', selection)
        expect(loadConstructSelection('table-1')).toEqual(selection)
      })

      it('returns nothing for a different construct table', () => {
        saveConstructSelection('table-1', selection)
        expect(loadConstructSelection('table-2')).toBeNull()
        expect(loadConstructSelection('')).toBeNull()
      })

      it('returns nothing when no selection was saved', () => {
        expect(loadConstructSelection('table-1')).toBeNull()
      })

      it('drops malformed entries instead of restoring them', () => {
        localStorage.setItem('mage-web-construct-selection', JSON.stringify({
          tableId: 'table-1',
          main: [
            { cardName: 'Forest', setCode: 'DMU', cardNumber: '277', amount: 2 },
            { cardName: 'Broken', setCode: 'DMU', cardNumber: '1', amount: 0 },
            { cardName: 42, setCode: 'DMU', cardNumber: '1', amount: 1 },
            null,
          ],
          pool: 'nope',
        }))
        expect(loadConstructSelection('table-1')).toEqual({
          main: [{ cardName: 'Forest', setCode: 'DMU', cardNumber: '277', amount: 2 }],
          pool: [],
        })
      })

      it('is removed together with the construct snapshot', () => {
        saveActiveConstruct(construct)
        saveConstructSelection('table-1', selection)
        clearActiveConstruct()
        expect(loadConstructSelection('table-1')).toBeNull()
        expect(localStorage.getItem('mage-web-construct-selection')).toBeNull()
      })

      it('is removed when the construct timer ran out', () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-10-17T10:00:00Z'))
        saveActiveConstruct(construct)
        saveConstructSelection('table-1', selection)
        vi.setSystemTime(new Date('2026-10-17T10:11:00Z'))
        expect(loadActiveConstruct()).toBeNull()
        expect(loadConstructSelection('table-1')).toBeNull()
      })
    })
  })

  describe('fx settings persistence', () => {
    it('returns defaults when nothing is stored', () => {
      expect(loadFxSettings()).toEqual({ effects: true, animationSpeed: 1 })
    })

    it('saves and loads fx settings correctly', () => {
      const fx: FxSettings = { effects: false, animationSpeed: 1.5 }
      saveFxSettings(fx)
      expect(loadFxSettings()).toEqual(fx)
    })

    it('rejects an unknown animation speed', () => {
      mockStorage['mage-web-settings'] = JSON.stringify({ effects: true, animationSpeed: 7 })
      expect(loadFxSettings()).toEqual({ effects: true, animationSpeed: 1 })
    })

    it('falls back to defaults for corrupt payloads', () => {
      mockStorage['mage-web-settings'] = '{not json'
      expect(loadFxSettings()).toEqual({ effects: true, animationSpeed: 1 })
    })
  })

  describe('appearance settings: card overlay flags', () => {
    // The link that breaks silently: a mistyped key in
    // `loadAppearanceSettings` would make a saved setting be ignored with no
    // error. These cases pin that it is read and that it is normalized.
    it('reads the three overlay flags a player turned off', () => {
      mockStorage['mage-web-appearance'] = JSON.stringify({
        sleeveId: 'classic', boardLayout: 'standard', uiScale: 1, cjkBoost: true,
        showHandCost: false, ptBadgeMode: 'changed', sicknessStyle: 'veil', keywordAura: 'vivid',
      })
      const loaded = loadAppearanceSettings()
      expect(loaded.showHandCost).toBe(false)
      expect(loaded.ptBadgeMode).toBe('changed')
      expect(loaded.sicknessStyle).toBe('veil')
      expect(loaded.keywordAura).toBe('vivid')
    })

    it('falls back to today\'s behaviour for a blob written before the flags existed', () => {
      mockStorage['mage-web-appearance'] = JSON.stringify({
        sleeveId: 'classic', boardLayout: 'pod', uiScale: 1.2, cjkBoost: false,
      })
      const loaded = loadAppearanceSettings()
      expect(loaded.showHandCost).toBe(true)
      expect(loaded.ptBadgeMode).toBe('always')
      expect(loaded.sicknessStyle).toBe('badge')
      expect(loaded.keywordAura).toBe('subtle')
    })

    it('normalizes a hand-edited or corrupt value instead of leaking it into the UI', () => {
      mockStorage['mage-web-appearance'] = JSON.stringify({
        sleeveId: 'classic', boardLayout: 'standard', uiScale: 1, cjkBoost: true,
        showHandCost: 'false', ptBadgeMode: 'sometimes', sicknessStyle: 'hourglass', keywordAura: 'loud',
      })
      const loaded = loadAppearanceSettings()
      expect(loaded.showHandCost).toBe(true)
      expect(loaded.ptBadgeMode).toBe('always')
      expect(loaded.sicknessStyle).toBe('badge')
      expect(loaded.keywordAura).toBe('subtle')
    })

    it('BRD-6: a stored layout and interface choice is dropped on load and the main board switch is kept', () => {
      mockStorage['mage-web-appearance'] = JSON.stringify({
        sleeveId: 'classic', boardLayout: 'standard', boardLayoutManual: true, gameUi: 'v2', uiScale: 1, cjkBoost: true, boardSpotlight: true,
      })
      const loaded = loadAppearanceSettings()
      expect('gameUi' in loaded).toBe(false)
      expect('boardLayout' in loaded).toBe(false)
      expect('boardLayoutManual' in loaded).toBe(false)
      expect(loaded.boardSpotlight).toBe(true)
    })

    it('BRD-6: without a stored main board switch the column view is the default', () => {
      mockStorage['mage-web-appearance'] = JSON.stringify({ sleeveId: 'classic', gameUi: 'v1', uiScale: 1, cjkBoost: true })
      expect(loadAppearanceSettings().boardSpotlight).toBe(false)
    })

    it('BRD-47: a stored icon set is ignored now that there is only one', () => {
      mockStorage['mage-web-appearance'] = JSON.stringify({
        sleeveId: 'classic', boardLayout: 'standard', uiScale: 1, cjkBoost: true,
        ptBadgeMode: 'changed', sicknessStyle: 'veil', keywordIcons: 'emoji', keywordAura: 'vivid',
      })
      const loaded = loadAppearanceSettings()
      expect('keywordIcons' in loaded).toBe(false)
      // the rest of the blob is untouched: only the retired key is dropped
      expect(loaded.ptBadgeMode).toBe('changed')
      expect(loaded.sicknessStyle).toBe('veil')
      expect(loaded.keywordAura).toBe('vivid')
    })
  })

  describe('card preview size persistence', () => {
    it('SET-1: cardPreviewScale defaults to 100% and survives a save and load', () => {
      expect(DEFAULT_APPEARANCE.cardPreviewScale).toBe(1)
      expect(loadAppearanceSettings().cardPreviewScale).toBe(1)
      saveAppearanceSettings({ ...DEFAULT_APPEARANCE, cardPreviewScale: 1.65 })
      expect(loadAppearanceSettings().cardPreviewScale).toBe(1.65)
    })

    it.each([
      [5, 2],
      [0.1, 0.75],
      [-3, 0.75],
      [1.234, 1.25],
      ['1.5', 1],
      [null, 1],
      [Number.NaN, 1],
      [{}, 1],
    ])('SET-1: a stored cardPreviewScale of %j loads as %s', (stored, expected) => {
      mockStorage['mage-web-appearance'] = JSON.stringify({ sleeveId: 'classic', boardLayout: 'standard', uiScale: 1, cjkBoost: true, cardPreviewScale: stored })
      expect(loadAppearanceSettings().cardPreviewScale).toBe(expected)
    })
  })

  describe('turn recap setting persistence', () => {
    it('SET-2: the turn recap is off until saved on, and the saved value survives a reload', () => {
      expect(loadTurnRecap()).toBe(false)
      saveTurnRecap(true)
      expect(mockStorage['mage-web-turn-recap']).toBe('true')
      expect(loadTurnRecap()).toBe(true)
      saveTurnRecap(false)
      expect(loadTurnRecap()).toBe(false)
      mockStorage['mage-web-turn-recap'] = 'garbage'
      expect(loadTurnRecap()).toBe(false)
    })

    it('SET-2: a fresh settings slice starts with the turn recap off, and on once it was saved on', async () => {
      vi.resetModules()
      expect((await import('./slices/settings')).initialSettings.settings.turnRecap).toBe(false)
      saveTurnRecap(true)
      vi.resetModules()
      expect((await import('./slices/settings')).initialSettings.settings.turnRecap).toBe(true)
    })
  })

  describe('board spotlight settings persistence', () => {
    it('BRD-6, BRD-13: appearance settings keep boardSpotlight and boardSpotlightPanel across a save and load', () => {
      expect(DEFAULT_APPEARANCE.boardSpotlight).toBe(false)
      expect(DEFAULT_APPEARANCE.boardSpotlightPanel).toBe(22)
      saveAppearanceSettings({ ...DEFAULT_APPEARANCE, boardSpotlight: true, boardSpotlightPanel: 31 })
      const loaded = loadAppearanceSettings()
      expect(loaded.boardSpotlight).toBe(true)
      expect(loaded.boardSpotlightPanel).toBe(31)
    })
  })

  describe('audio settings persistence', () => {
    it('returns defaults when nothing is stored', () => {
      expect(loadAudioSettings()).toEqual(DEFAULT_AUDIO_SETTINGS)
    })

    it('saves and loads audio settings correctly', () => {
      const audio: AudioSettings = {
        soundEnabled: false,
        masterVolume: 0.5,
        sfxVolume: 0.6,
        uiVolume: 0.4,
        prioritySound: 'on-gain',
      }
      saveAudioSettings(audio)
      expect(loadAudioSettings()).toEqual(audio)
    })

    it('clamps out-of-range volume values', () => {
      mockStorage['mage-web-audio'] = JSON.stringify({
        soundEnabled: true,
        masterVolume: 2.5,
        sfxVolume: -0.5,
        uiVolume: 0.8,
      })
      expect(loadAudioSettings()).toEqual({
        soundEnabled: true,
        masterVolume: 1,
        sfxVolume: 0,
        uiVolume: 0.8,
        // SET-14: a payload saved before the key reads as the default, the client's own stops.
        prioritySound: 'on-stop',
      })
    })

    it('falls back to defaults for corrupt payloads', () => {
      mockStorage['mage-web-audio'] = '{invalid json'
      expect(loadAudioSettings()).toEqual(DEFAULT_AUDIO_SETTINGS)
    })
  })

  describe('music settings persistence', () => {
    it('defaults to adaptive music on at a modest volume', () => {
      expect(loadMusicSettings()).toEqual(DEFAULT_MUSIC_SETTINGS)
      expect(DEFAULT_MUSIC_SETTINGS.musicEnabled).toBe(true)
    })

    it('SET-12: a player who had sound effects off keeps the music off once, then chooses freely', () => {
      mockStorage['mage-web-audio'] = JSON.stringify({ ...DEFAULT_AUDIO_SETTINGS, soundEnabled: false })
      mockStorage['mage-web-music'] = JSON.stringify({ musicEnabled: true, musicVolume: 0.6 })
      expect(loadMusicSettings()).toEqual({ musicEnabled: false, musicVolume: 0.6 })
      saveMusicSettings({ musicEnabled: true, musicVolume: 0.6 })
      expect(loadMusicSettings()).toEqual({ musicEnabled: true, musicVolume: 0.6 })
    })

    it('SET-12: the split leaves the music alone when sound effects were on or never stored', () => {
      mockStorage['mage-web-audio'] = JSON.stringify({ ...DEFAULT_AUDIO_SETTINGS, soundEnabled: true })
      expect(loadMusicSettings()).toEqual(DEFAULT_MUSIC_SETTINGS)
      for (const k of Object.keys(mockStorage)) delete mockStorage[k]
      expect(loadMusicSettings()).toEqual(DEFAULT_MUSIC_SETTINGS)
    })

    it('round-trips and clamps the music volume', () => {
      saveMusicSettings({ musicEnabled: false, musicVolume: 0.6 })
      expect(loadMusicSettings()).toEqual({ musicEnabled: false, musicVolume: 0.6 })
      mockStorage['mage-web-music'] = JSON.stringify({ musicEnabled: true, musicVolume: 3 })
      expect(loadMusicSettings().musicVolume).toBe(1)
    })
  })

  describe('phase stops persistence', () => {
    it('returns all-true defaults when nothing is stored', () => {
      const stops = loadPhaseStops()
      for (const turn of ['yourTurn', 'opponentTurn'] as const) {
        for (const key of ['upkeep', 'draw', 'main1', 'beginCombat', 'endCombat', 'main2', 'endStep']) {
          expect(stops[turn][key]).toBe(true)
        }
      }
    })

    it('saves and loads phase stops correctly', () => {
      const stops = loadPhaseStops()
      stops.yourTurn.main1 = false
      stops.opponentTurn.endStep = false
      savePhaseStops(stops)
      expect(loadPhaseStops()).toEqual(stops)
    })

    it('merges partial payloads over the defaults', () => {
      mockStorage['mage-web-phase-stops'] = JSON.stringify({ yourTurn: { main1: false } })
      const stops = loadPhaseStops()
      expect(stops.yourTurn.main1).toBe(false)
      expect(stops.yourTurn.upkeep).toBe(true)
      expect(stops.opponentTurn.main1).toBe(true)
    })

    it('falls back to defaults for corrupt payloads', () => {
      mockStorage['mage-web-phase-stops'] = '{invalid json'
      expect(loadPhaseStops()).toEqual(loadPhaseStops())
      expect(loadPhaseStops().yourTurn.upkeep).toBe(true)
    })
  })

  describe('gameplay preset persistence', () => {
    it('SET-15: a player who has configured no automation gets the simple preset', () => {
      expect(loadGameplayPreset()).toBe('simple')
      expect(DEFAULT_APPEARANCE.showHandCost).toBe(true)
    })

    it('SET-15: automation set by hand is left alone, with no preset over it', () => {
      mockStorage['mage-web-smart-stops'] = 'false'
      expect(loadGameplayPreset()).toBeNull()
    })

    it('saves and loads the selected preset', () => {
      saveGameplayPreset('simple')
      expect(loadGameplayPreset()).toBe('simple')
      expect(mockStorage['mage-web-gameplay-preset']).toBe('simple')
    })

    it('clears the selection when saved as null', () => {
      mockStorage['mage-web-smart-stops'] = 'false'
      saveGameplayPreset('balanced')
      saveGameplayPreset(null)
      expect(loadGameplayPreset()).toBeNull()
      expect(mockStorage['mage-web-gameplay-preset']).toBeUndefined()
    })
  })

  describe('deck stacks scale persistence', () => {
    it('DCK-1: defaults to 100% when nothing is stored', () => {
      expect(loadDeckStacksScale()).toBe(100)
    })

    it('DCK-1: keeps the stacks card size across a save and load', () => {
      saveDeckStacksScale(170)
      expect(mockStorage[DECK_STACKS_SCALE_KEY]).toBe('170')
      expect(loadDeckStacksScale()).toBe(170)
    })

    it.each([
      ['250', 200],
      ['10', 50],
      ['-40', 50],
      ['134', 130],
      ['"big"', 100],
      ['null', 100],
      ['{"scale":150}', 100],
      ['not json', 100],
    ])('DCK-1: sanitises a stored stacks card size of %s to %i', (raw, expected) => {
      mockStorage[DECK_STACKS_SCALE_KEY] = raw
      expect(loadDeckStacksScale()).toBe(expected)
    })

    it('DCK-1: clamps an out-of-range value before writing it', () => {
      saveDeckStacksScale(900)
      expect(mockStorage[DECK_STACKS_SCALE_KEY]).toBe('200')
    })
  })

  describe('deck editor view persistence', () => {
    it('DCK-5: defaults to the Piles view when nothing is stored', () => {
      expect(loadDeckEditorView()).toBe('piles')
    })

    it.each(DECK_EDITOR_VIEWS)('DCK-5: keeps the chosen view %s across a save and load', (view) => {
      saveDeckEditorView(view)
      expect(mockStorage[DECK_EDITOR_VIEW_KEY]).toBe(JSON.stringify(view))
      expect(loadDeckEditorView()).toBe(view)
    })

    it('DCK-5: the List view of older versions opens as Text', () => {
      mockStorage[DECK_EDITOR_VIEW_KEY] = '"list"'
      expect(loadDeckEditorView()).toBe('text')
    })

    it.each([
      ['"mosaic"'],
      ['"PILES"'],
      ['null'],
      ['42'],
      ['{"view":"list"}'],
      ['not json'],
    ])('DCK-5: normalises a stored editor view of %s to the default', (raw) => {
      mockStorage[DECK_EDITOR_VIEW_KEY] = raw
      expect(loadDeckEditorView()).toBe('piles')
    })

    it('DCK-5: writes an unknown view as the default', () => {
      saveDeckEditorView('mosaic' as DeckEditorView)
      expect(mockStorage[DECK_EDITOR_VIEW_KEY]).toBe('"piles"')
    })
  })

  describe('deck stacks group persistence', () => {
    it('DCK-6: defaults to grouping by type when nothing is stored', () => {
      expect(loadDeckStacksGroup()).toBe('type')
    })

    it('DCK-6: keeps the chosen grouping across a save and load', () => {
      saveDeckStacksGroup('rarity')
      expect(mockStorage[DECK_STACKS_GROUP_KEY]).toBe('"rarity"')
      expect(loadDeckStacksGroup()).toBe('rarity')
    })

    it.each([
      ['"deck"'],
      ['"Type"'],
      ['null'],
      ['7'],
      ['not json'],
    ])('DCK-6: normalises a stored group of %s to the default', (raw) => {
      mockStorage[DECK_STACKS_GROUP_KEY] = raw
      expect(loadDeckStacksGroup()).toBe('type')
    })

    it('DCK-6: writes an unknown group as the default', () => {
      saveDeckStacksGroup('colour' as DeckStacksGroup)
      expect(mockStorage[DECK_STACKS_GROUP_KEY]).toBe('"type"')
    })

    it.each<DeckStacksGroup>(['identity', 'edh'])('DCK-15: keeps %s as a chosen grouping across a save and load', (group) => {
      saveDeckStacksGroup(group)
      expect(mockStorage[DECK_STACKS_GROUP_KEY]).toBe(`"${group}"`)
      expect(loadDeckStacksGroup()).toBe(group)
    })

    it.each(['"identity"', '"edh"'])('DCK-15: reads the stored grouping %s', (raw) => {
      mockStorage[DECK_STACKS_GROUP_KEY] = raw
      expect(loadDeckStacksGroup()).toBe(JSON.parse(raw))
    })

    it.each(['"Identity"', '"EDH"', '"edh-power"'])('DCK-15: normalises a stored grouping %s to the default', (raw) => {
      mockStorage[DECK_STACKS_GROUP_KEY] = raw
      expect(loadDeckStacksGroup()).toBe('type')
    })

    it('DCK-6: defaults to sorting by mana value and keeps a chosen sort', () => {
      expect(loadDeckStacksSort()).toBe('cmc')
      saveDeckStacksSort('name')
      expect(mockStorage[DECK_STACKS_SORT_KEY]).toBe('"name"')
      expect(loadDeckStacksSort()).toBe('name')
    })

    it.each([
      ['"color"'],
      ['"CMC"'],
      ['null'],
      ['true'],
      ['not json'],
    ])('DCK-6: normalises a stored sort of %s to the default', (raw) => {
      mockStorage[DECK_STACKS_SORT_KEY] = raw
      expect(loadDeckStacksSort()).toBe('cmc')
    })

    it('DCK-6: writes an unknown sort as the default', () => {
      saveDeckStacksSort('rarity' as DeckStacksSort)
      expect(mockStorage[DECK_STACKS_SORT_KEY]).toBe('"cmc"')
    })
  })

  describe('deck stacks copies persistence', () => {
    it('DCK-8: defaults to drawing the copies separately when nothing is stored', () => {
      expect(loadDeckStacksCopies()).toBe('separate')
    })

    it('DCK-8: keeps the chosen copies mode across a save and load', () => {
      saveDeckStacksCopies('together')
      expect(mockStorage[DECK_STACKS_COPIES_KEY]).toBe('"together"')
      expect(loadDeckStacksCopies()).toBe('together')
    })

    it.each([
      ['"all"'],
      ['"Together"'],
      ['null'],
      ['1'],
      ['not json'],
    ])('DCK-8: normalises a stored copies mode of %s to the default', (raw) => {
      mockStorage[DECK_STACKS_COPIES_KEY] = raw
      expect(loadDeckStacksCopies()).toBe('separate')
    })

    it('DCK-8: writes an unknown copies mode as the default', () => {
      saveDeckStacksCopies('stacked' as DeckStacksCopies)
      expect(mockStorage[DECK_STACKS_COPIES_KEY]).toBe('"separate"')
    })
  })

  describe('deck editor drawer persistence', () => {
    it('DCK-12: defaults to a closed catalogue when nothing is stored', () => {
      expect(loadDeckEditorDrawer()).toBe(false)
    })

    it('DCK-12: keeps an open catalogue across a save and load', () => {
      saveDeckEditorDrawer(true)
      expect(mockStorage[DECK_EDITOR_DRAWER_KEY]).toBe('true')
      expect(loadDeckEditorDrawer()).toBe(true)
    })

    it.each([
      ['"no"'],
      ['0'],
      ['null'],
      ['"true"'],
      ['not json'],
    ])('DCK-12: normalises a stored drawer flag of %s to closed', (raw) => {
      mockStorage[DECK_EDITOR_DRAWER_KEY] = raw
      expect(loadDeckEditorDrawer()).toBe(false)
    })

    it('DCK-12: writes a non-boolean flag as closed', () => {
      saveDeckEditorDrawer(undefined as unknown as boolean)
      expect(mockStorage[DECK_EDITOR_DRAWER_KEY]).toBe('false')
    })
  })

  describe('deck stacks separate creatures persistence', () => {
    it('DCK-16: defaults to one row of piles when nothing is stored', () => {
      expect(loadDeckStacksSeparateCreatures()).toBe(false)
    })

    it('DCK-16: keeps the toggle across a save and load', () => {
      saveDeckStacksSeparateCreatures(true)
      expect(mockStorage[DECK_STACKS_SEPARATE_CREATURES_KEY]).toBe('true')
      expect(loadDeckStacksSeparateCreatures()).toBe(true)
      saveDeckStacksSeparateCreatures(false)
      expect(mockStorage[DECK_STACKS_SEPARATE_CREATURES_KEY]).toBe('false')
      expect(loadDeckStacksSeparateCreatures()).toBe(false)
    })

    it.each([
      ['"yes"'],
      ['1'],
      ['null'],
      ['"true"'],
      ['not json'],
    ])('DCK-16: normalises a stored flag of %s to off', (raw) => {
      mockStorage[DECK_STACKS_SEPARATE_CREATURES_KEY] = raw
      expect(loadDeckStacksSeparateCreatures()).toBe(false)
    })

    it('DCK-16: writes a non-boolean flag as off', () => {
      saveDeckStacksSeparateCreatures(undefined as unknown as boolean)
      expect(mockStorage[DECK_STACKS_SEPARATE_CREATURES_KEY]).toBe('false')
    })
  })

  describe('deck export printings', () => {
    it('DCK-36: keeps the printings by default, and for a stored value that is not a flag', () => {
      expect(loadDeckExportPrintings()).toBe(true)
      mockStorage[DECK_EXPORT_PRINTINGS_KEY] = 'not json'
      expect(loadDeckExportPrintings()).toBe(true)
    })

    it('DCK-36: remembers the choice across a save and load', () => {
      saveDeckExportPrintings(false)
      expect(mockStorage[DECK_EXPORT_PRINTINGS_KEY]).toBe('false')
      expect(loadDeckExportPrintings()).toBe(false)
      saveDeckExportPrintings(true)
      expect(loadDeckExportPrintings()).toBe(true)
    })
  })
})

describe('resume token', () => {
  const conn: ConnectionInfo = { wsHost: 'localhost', proxyPort: 8787, serverHost: 'Example.org', port: 17171, username: 'Ana', password: '' }

  beforeEach(() => window.sessionStorage.clear())
  afterEach(() => vi.useRealTimers())

  it('round-trips for the same proxy and account (case-insensitive)', () => {
    saveResumeToken({ streamId: 's1', seq: 9 }, conn)
    expect(loadResumeToken({ ...conn, serverHost: 'example.org', username: 'ana' })).toEqual({ streamId: 's1', seq: 9 })
  })

  it('ignores it for another proxy or account', () => {
    saveResumeToken({ streamId: 's1', seq: 9 }, conn)
    expect(loadResumeToken({ ...conn, proxyPort: 8789 })).toBeNull()
    expect(loadResumeToken({ ...conn, username: 'bob' })).toBeNull()
  })

  it('expires once the proxy session cannot be alive any more', () => {
    vi.useFakeTimers()
    saveResumeToken({ streamId: 's1', seq: 9 }, conn)
    vi.advanceTimersByTime(11 * 60 * 1000)
    expect(loadResumeToken(conn)).toBeNull()
  })

  it('clearResumeToken forgets it', () => {
    saveResumeToken({ streamId: 's1', seq: 9 }, conn)
    clearResumeToken()
    expect(loadResumeToken(conn)).toBeNull()
  })
})
