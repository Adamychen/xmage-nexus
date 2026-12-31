import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { getState, setState } from '../state/state'
import { getGateway, setGateway } from '../net/commands'
import type { Gateway } from '../net/Gateway'
import { buildGalleryEntries, type GalleryAction, type GalleryEntry } from './galleryFixtures'
import { galleryDraftPick } from './galleryDraft'
import { getLanguage, setLanguage, t } from '../i18n'
import { forgetPreviousView } from '../board/gameTransitionEngine'
import GameScreen from '../game/gameChunk'
import GameEndDialog from '../game/GameEndDialog'
import HelpWikiModal from '../game/HelpWikiModal'
import LoginScreen from '../lobby/LoginScreen'
import MenuFrame from '../menu/MenuFrame'
import LobbyScreen from '../lobby/LobbyScreen'
import CreateTableDialog from '../lobby/CreateTableDialog'
import SpectatorStagingScreen from '../lobby/SpectatorStagingScreen'
import DecksGallery from '../decks/DecksGallery'
import DraftScreen from '../game/DraftScreen'
import ConstructScreen from '../game/ConstructScreen'
import TournamentBracketModal from '../lobby/TournamentBracketModal'
import SettingsModal from '../settings/SettingsModal'
import AboutModal from '../system/AboutModal'
import SetupWizard from '../setup/SetupWizard'
import RenderedCardsGallery from './RenderedCardsGallery'
import ProjectileGalleryStage from './ProjectileGalleryStage'
import SpellColoursStage from './SpellColoursStage'
import KeywordGlyphGallery from './KeywordGlyphGallery'
import ArenaFxSandbox from './ArenaFxSandbox'
import IconButton from '../ui/IconButton'
import Button from '../ui/Button'
import './GalleryScreen.css'

const COLLAPSED_KEY = 'mage-web-gallery-collapsed'

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

function writeCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0')
  } catch {
    /* storage unavailable: the choice lasts until reload */
  }
}

const MENU_SCREENS = ['lobby', 'decks', 'setup', 'wizard', 'staging', 'settings', 'about', 'help']

function isMenuEntry(entry: GalleryEntry | undefined) {
  if (!entry) return false
  if (entry.screen) return MENU_SCREENS.includes(entry.screen)
  return entry.phase === 'idle' || entry.phase === 'connecting'
}

function stageOf(entry: GalleryEntry | undefined) {
  if (!entry) return null
  if (entry.screen === 'lobby') return <LobbyScreen />
  if (entry.screen === 'decks') return <DecksGallery onEdit={() => {}} />
  if (entry.screen === 'draft') return <DraftScreen />
  if (entry.screen === 'construct') return <ConstructScreen />
  if (entry.screen === 'setup') return <SetupWizard onClose={() => {}} />
  if (entry.screen === 'wizard') return <CreateTableDialog onClose={() => {}} />
  if (entry.screen === 'staging') return <SpectatorStagingScreen table={entry.stagingTable ?? null} mode={entry.stagingMode ?? 'player'} />
  if (entry.screen === 'settings') return <SettingsModal onClose={() => {}} />
  if (entry.screen === 'about') return <AboutModal onClose={() => {}} />
  if (entry.screen === 'cards') return <RenderedCardsGallery />
  if (entry.screen === 'projectile') return <ProjectileGalleryStage />
  if (entry.screen === 'spell-colours') return <SpellColoursStage />
  if (entry.screen === 'glyphs') return <KeywordGlyphGallery />
  if (entry.screen === 'arena-fx') return <ArenaFxSandbox />
  if (entry.screen === 'help') return <HelpWikiModal onClose={() => {}} />
  if (entry.screen === 'gameend') {
    return (
      <>
        <GameScreen />
        <GameEndDialog />
      </>
    )
  }
  if (entry.screen === 'tournament' && entry.tournamentModal) {
    return (
      <TournamentBracketModal
        table={entry.tournamentModal.table}
        view={entry.tournamentModal.view}
        loading={entry.tournamentModal.loading ?? false}
        error={entry.tournamentModal.error ?? null}
        onClose={() => {}}
        onRefresh={() => {}}
      />
    )
  }
  if (entry.phase === 'idle' || entry.phase === 'connecting') return <LoginScreen />
  return <GameScreen />
}

/** Aplica la siembra de localStorage del estado y devuelve la restauración (si la hay). */
function seedStorage(seed: Record<string, string> | undefined): Record<string, string | null> | null {
  if (!seed) return null
  const previous: Record<string, string | null> = {}
  for (const [key, value] of Object.entries(seed)) {
    previous[key] = localStorage.getItem(key)
    localStorage.setItem(key, value)
  }
  return previous
}

function restoreStorage(previous: Record<string, string | null> | null): void {
  if (!previous) return
  for (const [key, value] of Object.entries(previous)) {
    if (value == null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  }
}

function runAction(action: GalleryAction): void {
  if (action.run) {
    action.run()
    return
  }
  const game = getState().game
  if (action.apply && game) setState({ game: action.apply(game) })
}

export default function GalleryScreen() {
  const entries = useMemo(() => buildGalleryEntries(), [])
  const [activeId, setActiveId] = useState(() => entries[0]?.id ?? '')
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const toggleCollapsed = () => {
    setCollapsed((current) => {
      writeCollapsed(!current)
      return !current
    })
  }
  const active = entries.find((e) => e.id === activeId) ?? entries[0]
  const savedState = useRef(getState())
  const savedLang = useRef(getLanguage())
  // El wizard de crear mesa lee localStorage al montar: la siembra va en el
  // click (antes del montaje) y se restaura al cambiar de estado o salir.
  const seededStorage = useRef<Record<string, string | null> | null>(null)

  const selectEntry = (id: string) => {
    // The stage is keyed by the entry, so the board remounts on this render, before the store
    // holds the new fixture: the forgetting has to start here, not when the state is applied.
    forgetPreviousView()
    restoreStorage(seededStorage.current)
    seededStorage.current = seedStorage(entries.find((e) => e.id === id)?.storageSeed)
    setActiveId(id)
  }

  useEffect(() => {
    if (!active) return
    const base = savedState.current
    const phase = active.phase ?? (active.screen === 'lobby' ? 'lobby' : 'game')
    // FX-15: each entry is a board of its own, and two of them share the ids of the cards they
    // are built from, so the one on screen must be forgotten before the next is handed over.
    // They share a game id (an entry's buttons replay animations against it), which is the only
    // thing the engine has to tell two games apart.
    forgetPreviousView()
    setState({
      phase,
      game: active.game ?? null,
      gameId: active.gameId ?? null,
      feedback: active.feedback ?? null,
      playableIds: active.playableIds ?? [],
      combat: null,
      gameEnd: active.gameEnd ?? null,
      turnRecap: null,
      userRequest: null,
      viewer: null,
      sideboardScreen: null,
      rollbackDialogOpen: false,
      rollbackVote: active.rollbackVote ?? null,
      playerMenu: null,
      tournament: active.tournament ?? null,
      error: active.error ?? null,
      chatMessages: active.chatMessages ?? [],
      lastDraftEventAt: active.lastDraftEventAt ?? null,
      speedLevels: active.speedLevels ?? base.speedLevels,
      seatFocus: active.seatFocus ? { gameId: active.gameId ?? null, playerId: active.seatFocus, combatTurn: null } : null,
      settings: {
        ...base.settings,
        boardSpotlight: active.boardSpotlight ?? base.settings.boardSpotlight,
        uiScale: active.uiScale ?? base.settings.uiScale,
        cjkBoost: active.cjkBoost ?? base.settings.cjkBoost,
      },
      lobby: active.lobby ?? null,
      conn: active.conn ?? base.conn,
      draft: active.draft ?? null,
      lastDraftMethod: active.draft ? 'DRAFT_PICK' : base.lastDraftMethod,
      construct: active.construct ?? null,
      ...(active.myDeck !== undefined ? { myDeck: active.myDeck } : null),
      ...(active.myDeck && active.stagingTable ? { seatedDecks: { [active.stagingTable.tableId]: active.myDeck } } : null),
    })
    const lang = active.lang ?? savedLang.current
    if (lang !== getLanguage()) setLanguage(lang)
  }, [active])

  useEffect(() => {
    const saved = savedState.current
    const lang = savedLang.current
    return () => {
      restoreStorage(seededStorage.current)
      setState(saved)
      if (lang !== getLanguage()) setLanguage(lang)
    }
  }, [])

  // Lobby/draft/construct disparan comandos "fire-and-forget" al montarse
  // (p. ej. `setBoosterLoaded` de DraftScreen) que esperan un gateway real; en
  // la galería no hay ninguno conectado y `getGateway()` lanza sincrónicamente
  // dentro de una promesa sin capturar → unhandled rejection. Un gateway
  // stub que resuelve `ok:false` evita el pageerror sin tocar esas pantallas.
  useEffect(() => {
    let prevGateway: Gateway | null = null
    try {
      prevGateway = getGateway()
    } catch {
      prevGateway = null
    }
    const stubGateway = {
      send: async (action: string, args: Record<string, unknown> = {}) =>
        action === 'sendCardPick'
          ? galleryDraftPick(args)
          : { type: 'result', action: '', ok: false, error: 'gallery: sin gateway real' },
    } as unknown as Gateway
    setGateway(stubGateway)
    return () => setGateway(prevGateway)
  }, [])

  const action = active?.action
  const groups = [...new Set(entries.map((e) => e.group))]

  return (
    <div className={`gallery${collapsed ? ' is-collapsed' : ''}`} data-gallery data-gallery-collapsed={collapsed ? '1' : undefined}>
      {collapsed && (
        <div className="gallery-mini" data-gallery-mini>
          <IconButton className="gallery-mini-open" data-gallery-expand label="Mostrar la galería" icon="chevronRight" size="md" onClick={toggleCollapsed} />
          {action && (
            <Button className="gallery-mini-action" data-gallery-action size="sm" title={active?.label} onClick={() => runAction(action)}>
              {action.label}
            </Button>
          )}
        </div>
      )}
      <aside className="gallery-sidebar" hidden={collapsed}>
        <div className="gallery-head">
          <div className="gallery-head-text">
            <strong>Galería de estados</strong>
            <span>{entries.length} estados · dev</span>
          </div>
          <IconButton className="gallery-collapse" data-gallery-collapse label="Ocultar la galería" icon="chevronLeft" size="md" onClick={toggleCollapsed} />
        </div>
        <nav className="gallery-nav">
          {groups.map((group) => (
            <section key={group} className="gallery-group">
              <h3>{group}</h3>
              {entries
                .filter((e) => e.group === group)
                .map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    data-gallery-entry={entry.id}
                    data-gallery-active={entry.id === active?.id ? '1' : undefined}
                    title={entry.description ?? entry.label}
                    onClick={() => selectEntry(entry.id)}
                  >
                    {entry.label}
                  </button>
                ))}
            </section>
          ))}
        </nav>
        {action && !collapsed && (
          <button type="button" className="gallery-action" data-gallery-action onClick={() => runAction(action)}>
            {action.label}
          </button>
        )}
        <p className="gallery-hint">
          Solo disponible en dev. Cambia el estado del store; al salir se restaura el estado previo.
        </p>
      </aside>
      <main className="gallery-stage" data-gallery-stage={active?.id ?? ''}>
        {active?.connecting && <div className="reconnect-banner">{t('common', 'reconnecting')}</div>}
        <Fragment key={active?.id ?? ''}>
          <MenuFrame menu={isMenuEntry(active)}>
            <div className="screen-root">{stageOf(active)}</div>
          </MenuFrame>
        </Fragment>
        <div className="gallery-overlay-root" data-overlay-root="" />
      </main>
    </div>
  )
}
