# Component Parity — Desktop Swing ↔ Web

Comparativa de funcionalidades por **módulo** entre el cliente desktop oficial
(`Mage.Client`, Swing) y el web (`web/src`, React). Es el tracker que responde
"¿qué tiene el desktop que el web no tiene?".

- **Granularidad**: 15 unidades modulares (§ Tabla madre). El detalle por componente
  vive en la sección de auditoría de cada unidad.
- **No duplica**: `INTERACTION_COVERAGE.md` sigue siendo el oráculo de
  callbacks/mecánicas (con guard); aquí se trackea **UI/funcionalidad por pantalla**.
  `site/content.json` es el espejo grueso para el dashboard (solo `yes/partial/no`).
- **Regla de mantenimiento**: al cerrar la auditoría de una unidad, marcar su fila
  (Estado + Evidencia + Fecha) y añadir commit propio. Ver también `web/AGENTS.md`.

Leyenda: ✅ = paridad evidenciada (guard/E2E/doc) · ⚠️ = gap conocido ·
❓ = pendiente de auditoría fina · ❌ = ausente en web · — = no aplica al web.

Inventario base (2026-09-05): desktop 292 `.java` (~65 componentes comparables;
resto MDI/Swing/DnD/RMI/descargador — ver § Exclusiones) · web 179 `.tsx`
(9 pantallas + 27 `*Dialog|*Modal`). Recuento de hoy (2026-10-09): 293 `.tsx` en
`web/src`; el detalle por pantalla sigue siendo válido, el número de ficheros no.

## Tabla madre

| # | Unidad | Desktop ref | Web ref | Estado | Evidencia | Última verif. |
|---|---|---|---|---|---|---|
| U1 | Shell / Conexión | `mage/client/MageFrame.java`, `MagePane.java`, `dialog/ConnectDialog.java`, `RegisterUserDialog.java`, `ResetPasswordDialog.java` | `src/App.tsx`, `lobby/LoginScreen.tsx` | ✅ | Login supera al desktop (presets, split proxy/servidor, avatar, i18n). Registro/reset **no aplican**: el servidor lleva `authenticationActivated=false` por defecto (`config.xml:58`, *"user need not to register"*); `Session.registerUser` responde `REGISTRATION_DISABLED_MESSAGE` y el login ignora la pass (`Session.java:88-93,246-255`; `Main.java:87` "no password check"). Solo tendrían sentido contra un servidor con auth activada. **2026-09-16**: por eso mismo, el campo Contraseña se deshabilita con aviso cuando el destino es `beta.xmage.today` (LoginScreen y SetupWizard: `passwordDisabledOnBeta`, se limpia y nunca viaja en la conexión). **2026-09-20**: ese disable aplica solo a la contraseña de **cuenta**; la de **mesa** no depende de `authenticationActivated` y sigue operativa en beta (ver U3/U4). | 2026-09-20 |
| U2 | Lobby mesas | `table/TablesPanel.java`, `TablesPane.java`, `TablesTableModel.java`, `MatchesTableModel.java` | `lobby/LobbyScreen.tsx`, `TableCard.tsx`, `TableFilterBar.tsx`, `FinishedMatchesPanel.tsx` | ✅ | Filtros desktop (rated/unrated, abierta/privada, torneo constructed/limited, ocultar ignorados con toggle OFF por defecto + aviso en join) + orden desktop-default (libres primero, recientes) con selector + búsqueda propia por texto (el desktop no la tiene) + PM/whisper/ignore + doble-clic unirse/espectar (`TableFilterBar.test.tsx` 13 tests). **En vivo 2026-09-12 (plan §§10–11)**: lobby Bo3 ("Wins: 2 Score: 0-0/0-1", pips en PlayerInfoBar) con re-espectado por partida (sin auto-follow = paridad desktop); vías de error honestas (mesa llena `[SEAT]`, password mala `[PASSWORD]`); fin de partida de espectador 100% sintético (`END_GAME_INFO` no llega a watchers — se conserva Volver-al-lobby). **Tests (sin vivo)**: deep-links `#join=`/`#watch=` — los 2 e2e `invite-link.spec` pasan (no hay lista known-broken; era coletazo del SetupWizard), `useInviteLink` cubierto por tests. **B.10 follow Bo3 en vivo 2026-09-14** (mesa `b10-follow`, 2×HUMAN): aviso «La partida cambió» + `Seguir partida` → board de la 2ª/3ª; destapó un bug de raíz (el `GAME_INIT` de la partida nueva se descartaba como stale contra la vista anterior → staging congelado) arreglado en `handleWatchGame`+`eventHandler` con 2 tests rojos→verdes. **Multiplayer history 2026-09-29**: `FinishedMatchesPanel` now parses and renders every player of a finished match (3+ player Commander pods) with wins, winner crown and quit/timeout markers, instead of only `scores[0]`/`scores[1]`; draw results parse the server's `[wins-draws-losses]` order; covered by unit tests + a 4-player pod in the fake fixture (`finished-matches.spec.ts`) | 2026-09-29 |
| U3 | Crear mesa | `dialog/NewTableDialog.java`, `table/TablePlayerPanel.java`, `NewPlayerPanel.java` | `lobby/CreateTableDialog.tsx` + `lobby/CreateTable/` | ✅ | Paridad cerrada 2026-09-06 (delta sobre §F): skill por plaza 1-10 default 2 (`seatSkills` web→`SimManager`→`SimPlayer` + skill propia) como `NewPlayerPanel.spnLevel`, bannedUsers con UI (proxy ya lo parseaba), numberRounds con UI (0=auto), range/attack por flags del servidor (`GameTypeView.useRange/useAttackOption`, fallback heurística), validación por paso (nombre+compat+ocupantes), hint vivo por plaza (cartas del mazo + aviso vacío). F11 2026-09-06: plazas HUMAN en espera (`Humano — espera rival` por plaza + chip global, como `TablePlayerPanel=HUMAN`; tipos normalizados a enum canónico). Fuera de alcance: F6 emblemas `.dck` (experimental desktop, 3 capas). **2026-09-16**: en `beta.xmage.today` el campo Contraseña (pestaña Restricciones) se deshabilita con aviso y nunca se envía (mismo criterio que U4-2 en JoinTableDialog; `useCreateTableForm.passwordDisabledOnBeta` + i18n `create_password_disabled_beta` ×9). **2026-09-20 (revertido para mesas)**: premisa falsa — el motor comprueba la password de mesa siempre (`TableController.joinTable`, `Wrong password.`), `authenticationActivated=false` solo afecta a la contraseña de cuenta; el campo vuelve a estar operativo en beta y la password viaja en `createTable`/`joinTable` (verificado en vivo: mesa privada real creada con `passworded:true`). Tests: `CreateTableDialog.test` 8/8 (incluye campo activo en beta + password en payload) + `constants.test` 4/4 + `wizard.spec.ts` 3/3 fake con aserción del frame WS | 2026-09-20 |
| U4 | Unirse / Espera / Staging | `dialog/JoinTableDialog.java`, `TableWaitingDialog.java` | `lobby/JoinTableDialog.tsx`, `SpectatorStagingScreen.tsx` | ✅ | Auditada 2026-09-06 (ver § U4): swapSeats (proxy+↑/↓ dueño en READY), torneo (bypass join sin mazo en limitado + `startTournament`), roster rico (rating limited/constructed + history + flag), start con confirm si falta ready (aviso, no bloqueo). 2026-09-07: chat por mesa U4-11 cerrado (proxy `getTableChatId` + `joinChat/leaveChat` por ciclo de sala + `ChatBox chatIdOverride` + marcas Listo a la mesa). Stretch restante: ninguno (U4-2 y U4-12 cerrados 2026-09-14; **2026-09-20**: la contraseña de mesa vuelve a estar operativa en `beta.xmage.today` — el disable de U4-2 era una generalización errónea desde la contraseña de cuenta; verificado en vivo: join con password incorrecta rechazado y con la correcta aceptado, diálogo de unión con campo activo). Tests: `TableStagingCommandsTest` 7/7 java + `store.test` 7 nuevos + `staging.spec.ts` 8/8 + `staging-chat.spec.ts` 2/2 fake + verificación real 11/11 (2 sesiones + espectador + aislamiento entre mesas). **En vivo 2026-09-12 (plan §10)**: join con contraseña + staging privada + leave/limpieza re-verificados (Fase 2B-rest); Bo3 `bo3-1` con `SIDEBOARD` entre partidas (submits por WS crudo — gap de harness, sin `submitDeck` en MCP —, bibliotecas restauradas a 55); `SideboardScreen`/`GameEndDialog` cableados con tests. **En vivo 2026-09-18 (p6-C1, `docs/history/qa/p6-live-validations.md`)**: submit de `SideboardScreen` **por UI** en Bo3 real HUMAN+SIM — partida 1 ganada (11 veneno), la web abre el banquillo, movimiento Bosque banquillo→principal (DOM `Mazo Principal 61` / `Banquillo 14/15`) y «Enviar mazo»; la partida 2 arranca con **biblioteca 54** (=61−7; 53 si el submit no hubiera llegado) → el submit llegó al servidor. Hallazgo F1: el tablero de la web se quedó congelado en la partida 1 hasta recargar (ver U11/C4). **UI polish 2026-10-16** (not a parity change): bottom banner no longer clipped under the action bar, phone stepper fixed, table-art backdrop, join/invite/all-ready motion (`reduced-motion` guarded). Evidence: `SpectatorStagingScreen.test.tsx` 24/24 + `staging.spec.ts`/`staging-chat.spec.ts`/`invite-link.spec.ts` fake 18/18 + manual check at 1440×900 and 390px | 2026-10-16 |
| U5 | Chat | `chat/ChatPanelBasic.java`, `ChatPanelSeparated.java`, `table/PlayersChatPanel.java` | `game/GameChat.tsx`, `lobby/ChatBox.tsx` | ✅ | Auditada 2026-09-07: envío/recepción sala+mesa+partida ✅, whisper `/w` (envío por parser del servidor + `WHISPER_FROM/TO` diferenciados con sonido) ✅, `/history`/`/me`/`/card`/`/list` (responden `USER_INFO` → sistema) ✅, `[Carta]` + hover ✅ (supera), split Talk/System ≈ toggle + canales ✅, usuarios (flag/rank/ping) + `UserActionModal` ✅, ventana separada ≈ `FloatingChat` arrastrable ✅. Delta: hora tenue por mensaje (U5-2, `time` del evento), propio en verde (U5-4), límite 500 con aviso i18n (U5-3, `GameChat` ya lo tenía). Diferencias declaradas: ignore solo-cliente (el desktop bloquea joins; cubrir con password/vetados), profanity fuera de alcance. Tests: `ChatBox.test` +3 + `chat.spec`/`staging-chat.spec` asserts de hora + verificación real 8/8 (whisper A↔B, `/history`, `/card`, >500 lo acepta el servidor). **En vivo 2026-09-12 (plan §11, `audit-2c3`)**: chat de partida como espectador (mensaje con hora + autor). **FloatingChat z-order resuelto (plan6 C6, 2026-09-19)**: en Mazos el chat abierto ya no tapa los botones del pie (panel a `z-index:4` con `.decks-footer` a z-6 y hueco reservado, `LobbyScreen.css:209-221`; regresión `e2e/chat-overlap.spec.ts`). **C3 2026-09-18 (`docs/history/qa/p6-live-validations.md`)**: `UserActionModal` = modal de usuario del lobby (susurro/perfil/ignorar), renderizado sólo en `LobbyScreen.tsx:381` y disparado desde chat/listado del lobby; `GameChat` no tiene `onUserClick` → **mismo flujo que U5, sin camino de juego distinto** (re-verificado en vivo con 2ª sesión + chat global). **Ping 2026-10-09**: `PingBadge` now renders only when there is a measured reading. Those ms are self-reported by each player's own client (`User.getPingInfo` = `pingInfo + connectionDuration`, and `pingInfo` arrives through `MageServer.ping`), so they are real for peers on the desktop client and still show here; our own path never produces one (the web heartbeat is answered by the proxy, and the proxy probes with `server.ping(sessionId, null)`), and the unmeasured case used to paint a grey `—` that reads exactly like a bug, while the tooltip put `(avg: 40ms)` in the connection slot. `parsePing` now anchors the reading in the head of the string and the badge returns `null` with nothing measured (guards: the three real wire formats in `PingBadge.test.tsx`). A per-seat ping inside the game — the desktop's `PlayersChatPanel` "Ping" column — is still open, and it needs a data source, not a component: see `docs/lessons.md`. **Rank HUD 2026-10-10**: ratings inside the game shipped — `PlayerInfoBar` now paints a `RankBadge` from `PlayerView.userData` (the ratings travel with every game view: verified against the 119 recorded frames), same limited/constructed pick as the staging roster via `playerRankRating`; no badge without a real rating (no fabricated 1500, same rule as the ping dash). Guards: `ranking.test.tsx` + `PlayerInfoBar.test.tsx` + `e2e/rank-hud.spec.ts` (replays real recorded frames, 1v1 + pod FFA) | 2026-10-10 |
| U6 | Editor mazos | `deckeditor/DeckEditorPanel.java`, `CardSelector.java`, `DeckArea.java`, `DeckLegalityPanel.java`, `collection/viewer/` | `decks/DeckBuilder.tsx` + `decks/*` (69 ficheros) | ✅ | Auditada 2026-09-07 (ver § U6): sort resultados (6 órdenes + dirección, U6-1), Mana Analyser completo (fuentes/básicas/distribución, U6-2), +4 formatos (Oathbreaker, PD Commander, Highlander EU/CA, U6-3), import `.dek`/`.cod`/`.o8d` + export `.dek` (U6-4/5), slider tamaño carta. Supera: sintaxis Scryfall, sample hand London + goldfish, catálogo meta + Moxfield/Archidekt, reparación de issues del servidor. No-aplica: `CollectionViewer/MageBook` (sin DB local), Open Booster, Bling, Draft Rating, LAYOUT posicional. Resto import/export (`.mwdeck/.draft/.json`) → U7. Tests: unit 883 + `decks-gallery.spec` 5/5 (nuevo test U6) + `deckvalidation` 3/3 | **UX pass 2026-09-14** (auditoría, sin mecánicas nuevas): el guardado pendiente ya no se pierde al cerrar (flush del debounce + limpieza); rejilla y tira operables por teclado (Enter/Espacio, `focus-within`, sin que los botones burbujeen a la tira); hint de papelera honesto («quitar una copia»); etiquetas claras (Cargar más/Añadir, Guardando/Guardado, Equipar/Equipado por id, pips de maná, tierras objetivo); errores de legalidad visibles al clic (popover) y búsqueda con estados (sin resultados/error+reintento); banquillo con tope por formato; curva con vacío y aria; confirmaciones al borrar copias y al sugerir tierras; preview clampada. Tests: `DeckBuilder.test` (persistencia al cerrar), `ArenaCardStrip.test` (teclado/confirmación/foco), `ArenaCardGrid.test` (teclado/no-resultados/reintento/contador), unit 1500. **Mana pies 2026-09-14**: los repartos `conic-gradient` de 38px se sustituyen por `ManaPie` (SVG con hueco de 2px entre sectores, total central y leyenda nombre/cantidad/%; `ManaPie.test` 6 casos; `COLOR_LABEL_KEYS` exportado desde `ArenaFilterBar`), unit 1506. | 2026-09-29 |
| U7 | Import / Export / Sample | `deckeditor/DeckImportClipboardDialog.java`, `DeckExportClipboardDialog.java` | `decks/DeckImportModal.tsx`, `exportDeckFile.ts`, `SampleHandModal.tsx` | ✅ | Auditada 2026-09-07 (ver § U7): import 9 ext desktop cubiertas (U7-1 `.draft`, U7-2 mtgjson `.json` con backup-restore desambiguado, U7-3 `.mwdeck` bracket/set + switch banquillo por línea vacía MTGO + comentarios `#` + cabeceras con conteo), botón pegar-portapapeles (U7-5), Commander→principal+cover y Maybeboard→banquillo (U7-6), Partner 2 coronas + unión identidad por datos oráculo (U7-7, supera: desktop sin zona). Export 4 formatos ✅ (dck_info no-aplica). Supera: URLs Moxfield/Archidekt, sample London+goldfish, badge live. Tests: unit 894 + `decks-gallery.spec` 6/6 (test U7) + `deckvalidation` 3/3 | 2026-09-07 |
| U8 | Generador mazos | `deck/generator/DeckGenerator*.java` (5), `RatioAdjustingSliderPanel.java` | — (sin equivalente en `web/src`) | ➖ | Fuera de alcance por decisión 2026-09-14 | 2026-09-14 |
| U9 | Draft | `draft/DraftPanel.java`, `DraftGrid.java` | `game/DraftScreen.tsx` | ✅ | Auditada 2026-09-08 (ver § U9): ocultar pickeadas (Hide+F9, `hiddenCards` en el pick — el proxy ya lo soportaba) U9-1, confirm quit U9-2, mesa/asientos + dirección de paso (usa `players` antes ignorado) U9-3, timer naranja ≤30s + tick audio 6s + aviso con pestaña oculta U9-4, anti-doble-pick 1.5s U9-5, descarga log `.draft` reimportable por U7-1 U9-6, sobre ordenado por rareza como desktop U9-7. Supera: hover doble-cara, imágenes Scryfall, i18n. Fix colateral: `DraftScreen`/`ConstructScreen` montados 2× (`App`+`GameScreen`) → solo `App`. Tests: unit 903 + `draft.spec` 3/3. **En vivo 2026-09-13 (plan §12, `audit-sealed-2`)**: ciclo de torneo Sellado completo contra protocolo real (create/join/start + `joinTournament` ×2 — sin esto no arranca — → `CONSTRUCT` pool 28KB M20 → auto-submit → partida 40 cartas → starting player → keeps → T1–T2 → concesión → Finished). **Límite declarado (corregido 2026-09-14)**: A.1 resuelto hoy (picks de draft con la web, local y beta); A.2 (construcción sealed vía UI, `ConstructScreen` submit 40) ya estaba verificado en vivo el 2026-09-14 con sealed desde la UI (pool 90 + sugerida de tierras + submit 40, plan3 §1.2); la nota anterior («pendiente, se usó auto-submit») era de la primera prueba de auditoría y quedó obsoleta. **2026-09-14 (fix UX + vivo)**: el cliente ignoraba la respuesta de `sendCardPick` (el proxy envía el `DraftPickView` con `picking:false`) y no había evento del server hasta que TODOS pickeaban → la UI seguía en «Tu turno», el contador corría a 0 («tiempo agotado») y las cartas seguían clicables; sin confirmación de qué carta elegiste. Ahora: acuse inmediato (banner «Has elegido {carta}» + chip «Esperando…», sin contador), `mergePickAck` sincroniza sobre/picks con guarda anti-respuesta-obsoleta, `DRAFT_UPDATE` fuerza `picking:false` (autopicks sin respuesta), anti-doble-pick por acuse, recarga en mitad del pick habilitada (DRAFT_INIT), progreso «Sobre X/N · Carta Y», texto de dirección de paso, highlight del pick nuevo y nombre resuelto por Scryfall cuando `SimpleCardView` no trae `name` (protocolo real). Tests: `draft.test` (+5), `DraftScreen.test` (+5), e2e `draft.spec` +1 (fake con silencio real + respuesta DraftPickView); unit 1516. **Vivo 2026-09-14**: draft real 2×HUMAN (`Booster Draft Elimination`, M21x1 vía WS crudo de control) — espera larga verificada (captura `draft-live-waiting.png`), rival pickea → siguiente pick re-habilita solo (`draft-live-resumed.png`); límite A.1 resuelto. **También en beta.xmage.today** (2026-09-14): misma mesa 2×HUMAN contra el server oficial (login anónimo OK, 98 online), nombres reales por Scryfall, espera y re-habilitación (`beta-draft-waiting.png`/`beta-draft-resumed.png`). **Resync tras recarga 2026-09-14**: el server no reenvía `DRAFT_INIT` a un `joinDraft` tardío, así que la web persiste la instantánea completa del draft (máx 3h) y al reconectar la re-pinta + re-une la sesión (limpieza en over/construct/quit/login/reset); vivo 2×HUMAN: retorno inmediato a la pantalla y pick aceptado desde la restaurada (`draft-live3-resync.png`) | 2026-09-14 |
| U10 | Torneo | `tournament/TournamentPanel.java`, `dialog/NewTournamentDialog.java`, `RandomPacksSelectorDialog.java` | `game/TournamentPanel.tsx`, `lobby/TournamentBracket.tsx`, `TournamentStandings.tsx` | ✅ (AUDITADA 2026-09-08, CERRADA; ver §U10) | `TOURNAMENT_*` ✅ (`tournament.spec.ts` 4/4: bracket/modal, T1 watch, T4 chat, T5 packs; Fase A `849ec37f20` + Fase B). **En vivo 2026-09-12/13**: wizard Torneo con datos reales (19 tipos Draft/Sealed/Jumpstart, sets, plazas 2–32, sobres 3/6, tiempos; plan §2 + §12, screenshot `page-2026-09-13T08-35-10`) + torneo Sealed Elimination `audit-sealed-2` de punta a punta (Finished, A Winner 3pts, ronda "Player qa-seal-A is the winner" vía `getTournament`). **Límites declarados**: picks con la web ✅ resueltos 2026-09-14 (draft real 2×HUMAN, ver U9); submit `ConstructScreen` vía UI ✅ (sealed, 2026-09-14, ver U9); staging de torneo + bracket con torneo vivo de 2 ✅ (C5, 2026-09-18; ver abajo); espectador sin auto-follow Bo3/torneo = paridad desktop (plan §10). **En vivo 2026-09-14 (`perf-sealed-1`)**: espectar un match de torneo **en vivo** desde el lobby no era posible entonces — «Ver Cuadro» solo lista partidas finalizadas y «Espectar» deja la pantalla de staging («Preparando inicio…») sin seguir el match; el watch real exige `watchTournamentTable(matchTableId)` (en ese momento sin UI fuera del `TournamentPanel` del participante). **2026-09-14 (3ª parte)**: `getTournament` de la final da `Finished`/winner/3pts, pero la mesa desaparece del lobby al terminar; y `Ver Cuadro` de una mesa AJENA pintaba el torneo propio cacheado (bug) → fix `isOwnTournament` en `useTournamentBracket.ts` + 2 tests rojos→verdes. **2026-09-14 (5ª parte)**: watch de match de torneo EN VIVO desde el lobby RESUELTO — `SHOW_TOURNAMENT` trae el tournamentId real (el server no resuelve ids de mesa en `getTournament`), el lobby lo consume y abre el cuadro con el id real; «Espectar» de la tarjeta abre el cuadro (sin staging) y el ojo del cuadro pinta el match como espectador (verificado en vivo, torneo Constructed con match Dueling); en torneos ajenos ya no aparece «Abandonar torneo» (usa el id real solo si es propio). **C5 2026-09-18 (`docs/history/qa/p6-live-validations.md`)**: torneo real de 2 (`Constructed Elimination`, Constructed-Pioneer, 2×HUMAN) — staging 2/2 Listos en la web, arranque + `joinTournament` ×2, bracket en vivo con Ronda 1 «EN PARTIDA», standings «En partida» y ojo de watch; quit por UI → FINALIZADA (c5b Winner 3pts). Nota harness MCP F2: el default `tournamentType:"Elimination"` da NPE en el server; el nombre real es `Constructed Elimination` | 2026-09-18 |
| U11 | Núcleo partida | `game/GamePanel.java`, `GamePane.java` | `game/GameScreen.tsx`, `state/eventHandler.ts`, `state/events/` | ✅ | Auditada 2026-09-05, **cerrada 2026-09-08**: G11-1 skips, G11-2 trigger-order, G11-3 auto-answers; G11-4 macros declarado no-aplica (botón vestigial sin consumidor en motor/servidor); G11-5 paradas de fase con defaults persistentes todo-marcados. **En vivo 2026-09-12 (plan §§10–11)**: skips F4–F11 por diseño (F1 no existe en web; F11 como espectador sin errores), timer sin-reloj (`priorityTimeLeftSecs=2147483647` → `isUnlimitedTime()` oculta el badge; PlayerInfoBar + `utils/timer.ts` + 3 tests, suite 1368), match Bo3 `bo3-1` (winsNeeded 2, 3 partidas 2-1, lobby "Wins: 2 Score", pips ○○→●○). **Límites**: ~~`SideboardScreen` solo con tests~~ (plan2 A.3 cerrado: submit por UI en vivo, ver U4/C1); ~~reconexión web mid-game sin verificar~~ (plan2 A.7 cerrado por p6-C4, `docs/history/qa/p6-live-validations.md`). **En vivo 2026-09-18 (p6-C1/C4)**: Bo3 real, `SideboardScreen` con submit por UI y partida 2 correcta (biblioteca 54); recarga mid-game → el proxy reenvía el último estado+prompt («has rejoined the game», `__mageScene.gameView` turno 1/biblioteca 54/exilio 2, gameId correcto) y «Pasar Prioridad» de la UI avanza el prompt del server. **F1 resuelto (plan6, 2026-09-19, `35995d0a63e`)**: en la partida 2 de un Bo3 el `GAME_INIT` nuevo se descartaba como stale; `eventHandler` ahora lo trata como switching incondicional (+3 tests en `store.test.ts`; `best-of-3`/`best-of-5` fake verdes) | 2026-09-19 |
| U12 | Zonas y jugador | `game/PlayAreaPanel.java`, `BattlefieldPanel.java`, `HandPanel.java`, `PlayerPanelExt.java`, `cards/*` | `board/*` (37: `BoardZone`, `HandBar`, `StackZone`, `CommandZone`, `Pile`…) | ✅ | Cerrada 2026-09-08 (ver § U12): G12-1 menú clic-derecho por bando + flujo permiso completo + Switch Hands (verify real 19/19), G12-2 disparadores deck/sideboard + InfoWindows auto (e2e), G12-3 `CARD_CONTEXT_ITEMS` eliminado (sin menú de carta en desktop para gameplay), G12-4 filtro `phasedIn` (unit+e2e). Supera en layouts + HandViewer. **En vivo 2026-09-12 (plan §§7–9, §11)**: fichas/auras/contadores/PW/equipos/evasión renderizados (detalle en § U12); visor de cementerio verificado (1 carta, ×/Esc); chat de espectador verificado. Exilio/UserAction-humano/FFA siguen en tests (plan2 A.5/A.6/A.8). **En vivo 2026-09-18 (p6-C2, `docs/history/qa/p6-live-validations.md`)**: visor de **exilio** interactivo verificado — `mage_cheat_setup` exilió Lightning Bolt + Counterspell, chip «Exilio: 2» abre `PileOverlay` «Exilio (2 cartas)» con ambas cartas, hover-preview Scryfall y cierre ×; el clic en carta no jugable es no-op por diseño (sólo `onClick` para jugables/objetivo). **2026-09-29 (issues #2/#3)**: visores con cartas jugables/objetivo de verdad (clic = `sendPlayerUUID`), compañero pagable {3} (visor reabre al ser jugable; segunda vía por el rayo cross-zone, cuyo match `record.id === clave` era imposible contra el wire real) | 2026-09-29 |
| U13 | Combate / Maná | `combat/CombatManager.java`, `game/ManaPool.java` | `game/feedbackModes/CombatBar.tsx`, `ManaBar.tsx`, `ResourceBar.tsx` | ✅ | Auditada 2026-09-05: G13-1 cerrado (fix 2026-09-06), resto ✅. **En vivo 2026-09-12 (plan §§7–9)**: evasión flying (Serra 20→16), vigilance (no gira), haste (Greaves), trample (Rancor, icono + badge TR), shroud positivo/negativo (→`ABILITY_HEXPROOF`; sin objetivo legal no se ofrece equip). **Quirk engine declarado (fork, fuera de alcance)**: Ballista en declare-attackers abre `GAME_CHOOSE_ABILITY` en vez de declarar (4 repros, plan §8); la web manda el mismo UUID que el desktop (paridad por construcción) y el ataque normal está cubierto (tokens + `combat.spec` real) | 2026-09-12 |
| U14 | Preguntas al jugador | `dialog/Pick*.java` (5), `ShowCardsDialog.java`, `CustomOptionsDialog.java`, `UserRequestDialog.java`, `game/FeedbackPanel.java`, `components/ability/AbilityPicker.java` | `game/feedback/*`, `game/feedbackModes/*`, `FeedbackDialog.tsx`, `UserRequestDialog.tsx` | ✅ | **Cerrada 2026-09-08**: P14-1 búsqueda en grid + teclado, P14-2 `sortData`, P14-3 `hintData`, P14-4 `choiceMemory`, P14-5 por construcción, P14-6 doble-click/Enter, `PileDialog` visual, ShowCards por combinación (ver auditoría) | 2026-09-08 |
| U15 | Sistema | `dialog/PreferencesDialog.java`, `DownloadImagesDialog.java`, `GameEndDialog.java`, `AddLandDialog.java`, `CardInfoWindowDialog.java`, `AboutDialog.java`, `WhatsNewDialog.java` | `settings/SettingsModal.tsx`, `game/GameEndDialog.tsx`, `game/HelpWikiModal.tsx`, `system/AboutModal.tsx`, `system/news.ts`, `system/gameLogs.ts` | ✅ | Auditada y cerrada 2026-09-08 (ver § U15): prefs esenciales ✅ + atajos fijos (diferencia declarada), imágenes retiradas (descarga de cartas/símbolos oculta 2026-09-10: dependía de Cache Storage, no disponible sobre HTTP), fin partida ✅ + duración + auto-log, tierras ✅ + set picker full-art, InfoWindows ✅ (U12), About ✅ + news remoto doble feed (Nexus+XMage vía GitHub releases, gratis). **En vivo 2026-09-12 (plan §§10–11)**: timer sin-reloj (`isUnlimitedTime`, badge oculto) · visor singular "Cementerio (1 carta)" (`PileOverlay` + test) · diálogo de fin ("Partida finalizada", duración, Descargar log, Volver al lobby) · feed limpio al espectar re-verificado · playmats seleccionables (7+2; ver sub-fila de esta unidad) | 2026-09-23 |

## Auditorías por unidad

### U14 — Preguntas al jugador (AUDITADA 2026-09-05)

Base web: `feedback/parse.ts` normaliza cada callback a `FeedbackPrompt`
(mode `string|integer|multiString|boolean|uuid|...` + `options/min/max/required/sourceName`);
`feedbackModes/` renderiza (`GenericDialog` genérico + `TargetBar/ManaBar/CombatBar`
dedicados + `MulliganDialog/VotingDialog/UserRequestDialog`).

| Desktop | Web | Estado |
|---|---|---|
| `PickChoiceDialog` básico (lista + Choose/Cancel, `required`, ESC) | `GenericDialog` grid de opciones + `required`/`finishOptionalTarget` | ✅ |
| `message` + `subMessage` (doble cabecera) | `message` + subtítulo `sourceName` (`options.secondMessage`, HTML strip) — `feedback.test.ts:75` | ✅ |
| Búsqueda incremental (filtrado + ↑/↓ + auto-select si queda 1) | Modo `string`: sugerencias filtradas + Enter ✅; grid `uuid/boolean`: caja de búsqueda (>7 opciones) + ↑/↓ + Enter + auto-highlight si queda 1 (`GenericDialog` + slot `search` del `DialogShell`, `grid-search.spec.ts` 2/2) | ✅ P14-1 cerrado 2026-09-08 |
| Orden custom (`sortData`) | `sortData` del `Choice` viaja por reflexión → ordenado en `parse.ts` (`choiceSortRank`, `choice-memory.spec.ts`) | ✅ P14-2 cerrado 2026-09-08 |
| Hints por ítem (popup carta / tooltip texto / dungeon / game-object al hover) | `hintData` (`value → [type, hint]`) viaja → tooltip `title` en sugerencias (`choice-memory.spec.ts`); hover-preview de carta ya existía en mulligan/piles/CardGrid | ✅ P14-3 cerrado 2026-09-08 |
| Checkbox `special` ("remember choose" — auto-responder igual la próxima vez) | `choiceMemory` solo-cliente (patrón `autoAnswers`): checkbox cuando `specialEnabled` viaja, auto-respuesta en `eventHandler`, gestión en Ajustes › Jugabilidad, persistido `mage-web-choice-memory` (tope 50). Diferencia declarada: el flag `isSpecial` del servidor no se reenvía (el auto-ask local cubre el caso de uso) | ✅ P14-4 cerrado 2026-09-08 |
| `startSelectionValue` (preselección) | No viaja por red (argumento del diálogo desktop, ausente en `ChoiceImpl`) → cubierto por construcción: Enter confirma la opción única en rama string y grid (`FeedbackDialog.test.tsx`) | ✅ P14-5 cerrado 2026-09-08 (por construcción) |
| Doble-click elige | Single-click ya enviaba en elección única; doble-click + Enter con navegación de teclado en grid (`grid-search.spec.ts`) | ✅ P14-6 cerrado 2026-09-08 |
| `PickNumberDialog` (spinner min/max, etiqueta límites, flag cancel) | Stepper `integer` + quick Mín/Máx + rango visible (`GenericDialog.tsx:144-203`) | ✅ (supera) |
| `PickMultiNumberDialog` (N spinners) | Modo `multiString` por ítem (`GenericDialog.tsx:205-241`) | ✅ |
| `PickCheckBoxDialog` (multi + search + sort) | `uuid max>1` multi + confirm con contador | ✅ básico; hereda P14-1/P14-2 |
| `PickPileDialog` (dos grids de cartas lado a lado) | `PileDialog.tsx` sobre `DialogShell`: dos columnas clicables con `CardSlot` + hover-preview + conteos (`pile-visual.spec.ts`); fallback textual si no llegan cartas | ✅ cerrado 2026-09-08 |
| `ShowCardsDialog` (revelar) | Sin callback SHOW/REVEAL en el protocolo: reveal pasivo vía `GAME_UPDATE` (bandeja Known Info) + interactivo vía `CHOOSE_CARDS` (CardGrid, Thoughtseize) | ✅ (por combinación, ver U12/reveal) |
| `AbilityPicker` (`GAME_CHOOSE_ABILITY`) | `GenericDialog` kicker ⚡ + `feedback.test.ts` | ✅ |
| `UserRequestDialog` | `UserRequestDialog.tsx` + `missing-prompts.spec.ts` | ✅ |
| `FeedbackPanel/HelperPanel` (Done/Undo) | `ActionButton` + `ManaUndoButton` (UNDO, MNA-19: `state/manaUndo.test.ts`, `e2e/mana-undo.spec.ts`) | ✅ |

Evidencia: `feedback.test.ts`, `detect.test.ts`, `FeedbackDialog.test.tsx`,
`RollbackDialog.test.tsx`, `missing-prompts.spec.ts`, `complex-costs.spec.ts`,
`grid-search.spec.ts`, `choice-memory.spec.ts`, `pile-visual.spec.ts`, `choiceMemory.test.ts`.
Veredicto: **U14 CERRADA 2026-09-08** — P14-1…P14-6 + PickPile visual + ShowCards (ver filas).
**En vivo 2026-09-12 (plan §§8–9)**: diálogo X (`GAME_GET_AMOUNT` "Announce the value for
{X}{X}", Ballista X=2 con pago {4}) · `GAME_CHOOSE_ABILITY` (Jace +2/0 con legalidad del
engine; Equip {0} con auto-target a una sola criatura) · `GAME_TARGET` a jugador (Jace +2) +
`GAME_ASK` Yes/No · orden/devolución (Brainstorm 2× put-back secuencial) · ping de Ballista
con coste (`GAME_TARGET` a jugador). **Límite**: diálogo multi-cantidad en web sin verificar
en vivo (el gang-block fue por harness MCP directo a `GAME_GET_MULTI_AMOUNT` sin prompt de
orden; plan §6) — queda en tests.

### U1 · U2 — nota (U4/U5/U6/U7/U9/U10/U15 cerradas)

### U15 — Sistema (AUDITADA 2026-09-08, CERRADA)

Base desktop: `PreferencesDialog.java` (4311 lín., 9 pestañas) · `DownloadImagesDialog.java`
(485) · `GameEndDialog.java` (330: Result + Statistics + autoguardado HTML a `gamelogs/`) ·
`AddLandDialog.java` (519: set + 5 spinners + full-art + Suggest) · `CardInfoWindowDialog.java`
(261) · `AboutDialog.java` (159) · `WhatsNewDialog.java` (407: news remoto en WebView).

| Desktop | Web | Estado |
|---|---|---|
| Prefs: Main (log-autosave, card, game) | `SettingsModal` gameplay (auto-log ON default) + tablero/sonido; log-autosave ≈ G15-3 | ✅ esenc.; sin `showCardName/tooltipDelay` (siempre visibles/instantáneo) |
| Prefs: avatar 6×4, GUI size, sounds | Avatar en login, `uiScale` presets + CJK, 3 buses + volúmenes (sin música de carpeta: sin FS) | ✅ esencial |
| Prefs: theme + fondos de mesa | `boardLayout`, `sleeveId` y playmats seleccionables (7 estáticos + 2 animados, tinte por identidad; `appearance/playmats.css`, `AppearanceSettingsModal.tsx:192`, `playmats.test.ts`) | ✅ 2026-09-23 |
| Prefs: phases 7×2 + 10 skips | `PhaseStopGrid` persistente + skips F4–F11 (G11-1/G11-5) | ✅ |
| Prefs: perfil de automatización | Presets Sencillo (estilo Arena) / Equilibrado / Manual (2026-09-29): fijan maná (`auto`/`restricted`/`smart`), confirmación de reserva, smart stops y paradas de fase en un clic; persistentes (`mage-web-gameplay-preset`) y con push al servidor en partida (`updatePreferences` + `MANA_AUTO_PAYMENT_*`). El auto-pass clásico se eliminó (smart stops es el único pase automático). La elección automática de jugador inicial nunca se toca; tocar un control pasa a personalizado | ✅ web (el desktop no tiene perfiles) |
| Prefs: 11 hotkeys custom | Atajos fijos documentados (`HelpWikiModal`) | — diferencia declarada |
| Prefs: proxy SOCKS | No-aplica navegador (proxy/servidor en login) | — no-aplica |
| Descarga imágenes | Retirada: el gestor de cartas/símbolos dependía de Cache Storage (no disponible sobre HTTP no seguro) → UI oculta (2026-09-10) | — retirada |
| Fin partida: Result + Statistics + autoguardado | Resultado + score + **duración** (`startTime/endTime` ya en contrato, G15-4) + **auto-guardado** a IndexedDB (tope 20, toggle) + botón descargar HTML (G15-3) | ✅ (vida final no viaja en contrato: declarado) |
| Añadir tierras: set + full-art | `BasicLandAdder` + **selector de set** (DMU/ZEN/BFZ/UNH/UST full-art con nºs verificados en Scryfall, G15-7) + asistente por pips | ✅ |
| CardInfo windows | `InfoWindows` (U12 G12-2) | ✅ |
| About + Novedades remoto | `AboutModal` (versión de `package.json`, créditos, links) + **news doble feed** (`system/news.ts`: releases GitHub `Adamychen/xmage-nexus` + `magefree/mage`, caché 24h, badge ●, offline-first; coste 0) | ✅ (supera: el desktop solo trae feed XMage) |

Evidencia: `news.test` 7 (caché/TTL, mapeo API, seen por repo, md-lite anti-XSS) +
`AboutModal.test` 3 + `gameLogs.test` 4 (rotación, escape HTML) + `deckUtils.test` +4
(printings verificados, fallback, suggest por set) + `store.test` +1 (autosave on/off en
`GAME_OVER`) + e2e `about.spec` (badge → feeds mockeados → badge limpiado); i18n `system.*`
×9 (`news_nexus` en whitelist por nombre propio); unit total 984.

### U10 — Torneo (AUDITADA 2026-09-08, CERRADA)

Base desktop: `TournamentPanel.java` (chat tipo TOURNAMENT: `getTournamentChatId` + `joinTournament` + `joinChat`, leave al cerrar; bracket + standings; quit con confirmación; ojo Watch por match; fechas inicio/fin; cuenta atrás de construcción; nº rondas) · `NewTournamentDialog.java` (flags skill/rated/rollback/relojes/minRating/quitRatio/vetados/single-game, `DraftOptions(TimingOption)` BEGINNER×2.0/REGULAR×1.5/PROFESSIONAL×1.0 solo tipos draft, pool `RandomPacksSelectorDialog` sobre `ExpansionRepository.getWithBoostersSortedByReleaseDate()` con shuffle+truncado `3×(jugadores+1)`/RichMan 36).
Base web: `TournamentPanel.tsx` + `TournamentBracket.tsx`/Modal/`useTournamentBracket.ts` + wizard `CreateTable`.

| Desktop | Web | Estado |
|---|---|---|
| Ojo Watch por match | Botón `bracket-watch` → `watchTournamentTable(matchTableId)` (modal lobby + panel partida; semántica = `tableManager().watchTable`, igual que desktop) | ✅ T1 |
| Flags de creación (skill/rated/rollback/relojes/minRating/quitRatio/vetados/single-game) | `tArgs` completos + `rated/bannedUsers/rollbackTurnsAllowed` en `MatchOptionsParser` + checkbox single-game i18n ×9 | ✅ T2 |
| Quit con confirm, fechas, countdown construcción, rondas solo Swiss | `confirm` i18n ×9 (lobby+partida), `tournament-dates`, cuenta atrás solo en Constructing, `numberRounds` solo tipos Swiss | ✅ T3 |
| Chat de torneo | `getTournamentChatId` + `enter/exitTournamentChat` + `<ChatBox chatIdOverride>` solo en `TournamentPanel` + allowlist `chat.ts`; salida en unmount/TOURNAMENT_OVER/lobby/disconnect | ✅ T4 |
| RandomPacksSelector | `getExpansionsWithBoosters` (proxy→`ExpansionRepository`, `[]` si la BD no está lista) + diálogo multiselector (todos marcados, all/none, shuffle+truncado desktop, `;`-join) | ✅ T5 |
| Timing de draft | Select BEGINNER/REGULAR/PROFESSIONAL (def. REGULAR) solo tipos con `Draft` + `timing` en `limitedOptions` + `DraftOptions` en el proxy (sin fork) | ✅ T6 |
| Cube From Deck / Jumpstart Custom, multi-seat bots | Fuera de alcance declarado | — |

Evidencia: `TournamentBracket.test` 12 (T1+T3), `CreateTableDialog.test` 11 (T2+T3+T6), `store.test` +5 (T4), `RandomPacksSelector.test` 7 (T5), `SimPlayerTest` 9 (+timing), `ExpansionsCommandTest` 1; `tournament.spec` 4/4 (panel/modal, T1, T4 chat con eco, T5 diálogo→input).

### U11 — Núcleo partida (AUDITADA 2026-09-05)

Base desktop: `GamePanel.java` (tablero + skips F2–F11 + macros + trigger-order +
botones concede/replay) · `FeedbackPanel.java` (OK/Undo/Special, coloreado por fase) ·
`HelperPanel.java` (auto-answers, aviso sonoro) · `GamePane.java` (modos show/watch/replay).
Base web: `GameScreen.tsx` + `ActionButton` + `RollbackDialog` + `GameEndDialog`.

| Desktop | Web | Estado |
|---|---|---|
| Skips F4/F9 one-shot (pasar turno / hasta mi turno) | `Pasar ▾` + teclas F4/F9 (`skips.ts`, `PassMenu.tsx`) | ✅ |
| Skips F5 (hasta end step), F7 (hasta próxima main), F10 (saltar pila), F11 (end previo a mi turno), F3 (cancelar skips), F2 (confirmar) + botones con borde activo. Sin F6: el propio desktop lo tiene desactivado (`GamePanel.java:2897-2904`) | `Pasar ▾` split-button (`ActionButton` + `PassMenu`: 6 skips + F3 cancela solo con skip activo) + atajos F4/F5/F7/F9/F10/F11/F3 (`GameScreen.tsx`); skip activo con borde dorado + sublabel `skip_active_to` leído de los flags `passed*` del contrato; `e2e/skips.spec.ts` dual (fake: teclas+clics+DOM; real local: ok proxy a las 7 acciones + eco `passedAllTurns` + limpieza F3). Nota: F10 con pila vacía es no-op en el servidor (`PlayerImpl`) | ✅ G11-1 cerrado 2026-09-05 |
| Trigger order: menú first/last/name + prefs `TRIGGER_AUTO_ORDER_*` | Diálogo dedicado `TriggerOrderDialog` (ruta `isTriggerOrder` en `FeedbackDialog`): 1 fila por trigger (arte+regla) con Elegir + ⏫/⏬ por carta o por texto + alcance carta/texto + ↺ reset; `sendTriggerAutoOrder` en `commands.ts`; proxy convierte data String→UUID en `TRIGGER_AUTO_ORDER_ABILITY_*` (`JsonArgs.parseActionData`, `JsonArgsTest` 5); reset también en Ajustes › Jugabilidad durante la partida (SET-18) ; desde 2026-11-11 (PRM-14) cada fila muestra además la carta objetivo/relacionada en su zona actual con preview, toque e inspector (Swing solo la nombra en "Related objects") | ✅ G11-2 cerrado 2026-09-05, ampliado 2026-11-11 |
| Auto-answers (reemplazos, yes/no por texto) `automaticConfirmsMenu` | Solo-cliente (sin servidor): reglas `{texto→Sí/No}` en `game/autoAnswers.ts` (match exacto normalizado), persistidas `mage-web-auto-answers` vía slice `settings`; intercepción en `prompts.ts handleGameAsk` (nunca mulligan/voting/starting, rastro `auto:` en log); creación con checkbox en `GenericDialog` boolean; gestión en Ajustes › Jugabilidad (lista+badge+✕+borrar todas) | ✅ G11-3 cerrado 2026-09-05 |
| Macros `T` (grabar/repetir) | Sin equivalente | — no-aplica (2026-09-08: botón vestigial — envía `TOGGLE_RECORD_MACRO` (`GamePanel.java:2855`) que nada consume: 0 referencias a `Macro` en el motor `Mage/` y el servidor `Mage.Server/`; el caso de uso ya lo cubren skips G11-1 + auto-pass + auto-respuestas G11-3) |
| Paradas de fase (click en barra: propio/rival) + defaults persistentes | `PhaseBar` (click/shift+derecho, sesión) + rejilla en Ajustes › Jugabilidad (SET-11) + defaults todo-marcados en ajustes lobby/Jugabilidad (`mage-web-phase-stops`); seed en `GAME_INIT` + push al login desde settings | ✅ G11-5 cerrado 2026-09-08 |
| Concede game/match, stop watching, hold priority Ctrl+click, rollback votado 0-3, Undo (solo con pila vacía) | `concedeGame/concedeMatch/stopWatching`, `state/ownPlay` (SET-20), `RollbackDialog` (menú ⋯ `GameMenu`), UNDO (`ManaUndoButton` beside the floating mana, MNA-19) | ✅ |
| Replay (play/next/prev/skip10/stop) | Entrada desde `FinishedMatchesPanel` («Watch Replay» → `replayGame`, el `REPLAY_UPDATE` abre el tablero); sin controles de transporte — aplazado por decisión 2026-09-14 (el server trae `saveGameActivated="false"`, `config.xml:53`) | ⚠️ parcial |
| Reloj chess + aviso <5min + sonido si app inactiva | Timer prioridad + buffer en header + `timer-low` + tick ≤10s (`GameScreen/PlayerInfoBar`) | ✅ |
| Coloreado feedback por fase, textos fase/paso/turno, GUI scale | `ActionButton` por estados + `PhaseBar` + `uiScale`/sleeves | ✅ |
| Fin partida auto-cierre 8s | `GameEndDialog` manual (decisión UX, no gap) | — |
| Cheat solo testMode | Sin equivalente (solo dev; no aplica a release) | — |

Veredicto: ~~priorizar **G11-1** (skips), luego G11-2/G11-3. G11-4 menor.~~ **G11-1 cerrado 2026-09-05** (skips + rediseño pantalla: `GameMenu`, `PassMenu`, header de estado); **G11-2 cerrado 2026-09-05** (diálogo trigger order); **G11-3 cerrado 2026-09-05** (auto-respuestas solo-cliente); **G11-4 declarado no-aplica 2026-09-08** (macro desktop vestigial sin consumidor en motor/servidor; caso de uso cubierto por G11-1+G11-3). **U11 CERRADA**.

### U12 — Zonas y jugador (AUDITADA 2026-09-05)

Base desktop: `PlayAreaPanel.java` (menú contextual jugador: skips/maná/concede/visores/permisos) ·
`BattlefieldPanel.java` (render + `phasedIn` + sonidos invocación/muerte) ·
`HandPanel.java` · `PlayerPanelExt.java` (avatar targeteable, bordes estado, pool maná,
cementerio/exilio jugables, contadores) · `CardInfoWindowDialog` (cementerio/exilio/reveal/
looked-at/companion/top-library/sideboard) · `GamePanel#displayStack/showRevealed`.

| Desktop | Web | Estado |
|---|---|---|
| Tablero por jugador (one Arena layout since 2026-11-23, with or without the main board side panel; duel, pod, 5+ and spectator), agrupación tierras, auras/mutate anidadas, overlay derrotado, anillo orden | `board/*`: `ArenaBoard/SpotlightBoard` sobre `BoardShell+BoardZone`, `HandBar/HandZone`, `CommandZone`, `PileOverlay`, `TurnOrderRing` | ✅ (supera en layouts) |
| Bordes estado jugador (verde/rojo/amarillo: prioridad/turno/target) + avatar targeteable | Glow prioridad + glow turno `is-turn` + etiqueta (`PlayerInfoBar`) + click target en barra | ✅ |
| Pool maná en panel jugador + cementerio/exilio resaltados si jugables | `ResourceBar` (desglose WUBRGC + dot jugable) + `CrossZoneOverlay` | ✅ |
| Contadores (vida/veneno/energía/exp/rad/ticket + counts biblioteca/cementerio/exilio/mano) | `PlayerInfoBar` + `ResourceBar` | ✅ |
| Stack con orden invertido + activar/targetear en pila | `StackZone` (rail #N, tipos, controlador, resolver) + auto-pestaña | ✅ |
| Permisos de mano: pedir/ver/autorizar/revocar + Switch Hands (Mindslaver) | Cerrado en U12 abajo (menú por bando + comandos + Switch Hands cuando el servidor envía manos). **Control total estilo Mindslaver cerrado 2026-09-17** (actuar por el otro): helper `state/control.ts` (`opponentHands` + `priorityPlayerName`), `canPass`/`ActionButton` habilitados con "Controlas el turno de {name}" (`game.controlling_turn` ×9), Switch Hands por store alimentando la `handBar` del shell (GameBoard/Arena/TwoHeads), zona del controlado interactiva (playables + combate con `handleCardClick`) y guarda anti auto-pass; unit (`control.test.ts`, `ActionButton.control.test.tsx`, `GameBoard.control.test.tsx`, `BoardZone.handSwitch.test.tsx`) + e2e `control.spec.ts` (`@control`, fake, incluye la ventana de combate). **Verificado en vivo 2026-09-17** (MCP+navegador, partida real, web attachada a la sesión MCP): el pase desde el botón avanza el prompt del servidor; el Switch Hands muestra la mano del controlado; el clic en su Isla jugable la gira (`tapped:true` + `manaPool blue:1`). Sin cambios Java (el server ya enruta `sendPlayerBoolean`/`sendPlayerUUID` del controlador) | ✅ G12-1 (ver U12) |
| Visores: looked-at, companion dedicada, top-library, sideboard solo-ver | Cerrado en U12 abajo (`InfoWindows` + disparadores + `LimitedDeckDialog`) | ✅ G12-2 (ver U12) |
| Menú contextual botón derecho sobre jugador | Cerrado en U12 abajo: no existe en desktop para gameplay → `CARD_CONTEXT_ITEMS` eliminado del código; el gesto vive a nivel jugador | ✅ G12-3 (ver U12, veredicto: no-aplica) |
| Filtro `phasedIn` (oculta faseados) | Cerrado en U12 abajo: filtro `p.phasedIn !== false` en `BoardZone.tsx:230` + test | ✅ G12-4 (ver U12) |
| Hover carta grande, flechas targeting/combate, sonidos tablero | `FloatingCardPreview` + `CombatArrowsOverlay` + 15 sfx | ✅ |

Veredicto: sin gaps abiertos (U12 cerrada 2026-09-08; Mindslaver total cerrado en cliente 2026-09-17 — `state/control.ts` + `@control`).

### U13 — Combate / Maná (AUDITADA 2026-09-05)

Base desktop: `CombatManager.java` (flechas atacante→defensor rojo/gris si bloqueado,
bloqueadora→atacante azul, sonidos, show/hide) · `PlayerPanelExt#btnManaActionPerformed`
(pago manual por color) + `ManaPool.java` legacy · prefs auto-pay/restricted/first-ability/
confirm-empty-pool.

| Desktop | Web | Estado |
|---|---|---|
| Declarar atacantes/bloqueadores + `Atacar con todo` + confirmar | `CombatBar` + selección en campo + `ActionButton` (`combat*.spec.ts` ✅) | ✅ |
| Flechas combate con colores por estado | `CombatArrowsOverlay` (roja/cian, curva SVG) | ✅ |
| Pago manual por color WUBRG+C | `ManaBar` (botones pool + special + cancelar) + clicks en tablero en modo maná (`complex-costs.spec.ts` ✅) | ✅ |
| Prefs auto-pago on/off, restringido (no usar flotante), primera habilidad al girar, confirmar vaciar pool | Grupo *"Pago de maná"* en Ajustes › Jugabilidad (3 checks = `PlayAreaPanel.java:227-274` + confirmar pool); toggles 1-3 → `sendPlayerAction` (`MANA_AUTO_PAYMENT_*`, `USE_FIRST_MANA_ABILITY_*`, `data=null`) + re-emisión al `GAME_INIT`; confirmar pool → `updatePreferences {confirmEmptyManaPool}` (vive en `UserData`, aplica en vivo vía `update()` in-place; el servidor pregunta con `GAME_ASK` en `HumanPlayer.passWithManaPoolCheck`); pips del pool propio clicables → `sendPlayerManaType` | ✅ G13-1 cerrado 2026-09-05 (fix 2026-09-06: eliminado diálogo local duplicado, la confirmación la emite el servidor) |
| Highlight cementerio/exilio jugables | Dot jugable + cross-zone (`ResourceBar`) | ✅ |

Veredicto: un solo gap, **G13-1** (prefs maná en ajustes + respetarlas en `ManaBar`).

### U12 — Zonas y jugador (AUDITADA 2026-09-05, CERRADA 2026-09-08)

Base desktop: `PlayAreaPanel.java` (menú clic-derecho por jugador) · `BattlefieldPanel.java`
(`phasedIn` se salta, `:149`) · `GamePanel.java` (botón Switch Hands + ventanas
`lookedAt`/`companion`/`sideboardWindows` vivas por `GameView`) · `MageFrame.sendUserReplay`
(Accept envía `relatedUserId` como `data`, `:1856-1859`).

| Desktop | Web | Estado |
|---|---|---|
| Menú jugador: pedir/ver/autorizar/revocar mano + ver mazo/sideboard (`PlayAreaPanel.java:403-481`) | `PlayerInfoBar onContextMenu` → `PlayerContextMenu` (portal) + `playerMenu.ts` puro por bando (self: allow-toggle/revoke/deck/sideboard; rival: request; espectador: request; IA: +deck/sideboard) | ✅ G12-1/G12-2-menú |
| `PERMISSION_REQUESTS_ALLOWED_ON/OFF` (checkbox, default ON) + `REQUEST/REVOKE/ADD_PERMISSION_*` | `commands.ts` (5 wrappers) + `allowHandRequests` en settings (persistido `mage-web-hand-requests`, default true) + `UserRequestDialog` envía `relatedUserId` como `data` | ✅ G12-1 |
| Switch Hands al controlar otro turno (`GamePanel.java:1118`) | Toggle ⟲ en la zona propia cuando `opponentHands` trae manos (`handSwitch.ts` + `BoardZone`, badge con el nombre). **2026-09-17**: el estado vive en el store (`switchedHandKey` + `setSwitchedHandKey`, poda en `eventHandler`) y alimenta la `handBar` del shell (la mano cambiada sustituye a la propia en standard/arena/pod, `switchedHandCards` normaliza `id`+`faceDown:false`); botón montado por portal como hijo del `.board-shell` (la zona crea su propio contexto de apilamiento y ningún `z-index` interno gana al abanico; verificado en vivo 2026-09-17: clicable con la mano llena); click envía el UUID del controlado. Unit `BoardZone.handSwitch.test.tsx`/`GameBoard.control.test.tsx` + e2e `control.spec.ts` | ✅ G12-1 |
| Ventanas looked-at/companion vivas + ver mazo/sideboard bajo demanda | `InfoWindows.tsx` (auto por presencia en la vista) sobre `PileOverlay`; `VIEW_SIDEBOARD/VIEW_LIMITED_DECK` ya pintaban (`LimitedDeckDialog`) — faltaban los disparadores. **2026-09-29 (issues #2/#3)**: las cartas de los visores son jugables/objetivo como en el `CardInfoWindowDialog` del desktop (`playableIds`/`onPlayCard`+targets desde `GameScreen`/`GenericDialog`), el visor de compañero reabre al entrar su carta en `canPlayObjects` (edge-triggered, cerrarlo de nuevo mientras sigue pagable se respeta) y el rayo cross-zone deja de exigir `record.id === clave` (clave = id de carta, record = habilidad) | ✅ G12-2 |
| Menú contextual sobre carta | No existe en desktop para gameplay → `CARD_CONTEXT_ITEMS` (tap/destruir… sin respaldo en protocolo) eliminado; el gesto vive a nivel jugador. **2026-09-30**: el clic derecho abre un inspector de solo lectura (`CardInspector`: arte `large` + nombre/tipo/reglas localizados de Scryfall con fallback al motor; Esc/clic fuera cierra) para leer artes ilegibles (p. ej. la impresión Tengwar de The One Ring) — no es un menú ni envía acciones (`e2e/card-inspector.spec.ts`). **2026-10-26**: the inspector also shows the live battlefield state the printed card cannot (changed P/T, damage, counters, loyalty, statuses, attachments as links, controller/owner), a Front/Back switch usable by touch, loyalty abilities as cost badges, the keyword glossary, rarity and printing, and a bottom sheet at phone width (`docs/specs/cards.md` CRD-1…5) | ✅ G12-3 (veredicto: no-aplica) |
| `phasedIn` (oculta faseados) | Filtro `p.phasedIn !== false` en `BoardZone` (ausente = dentro, como el motor) | ✅ G12-4 |

Fixes colaterales del cierre (todos con test que los caza): (1) el proxy enviaba
`allowRequestShowHandCards=false` (`getDefaultUserDataView`; desktop default true) → el
servidor rechazaba de oficio los requests (`ProxyClient.java`, 1 línea); (2) `JsonArgs`
solo convertía String→UUID para `TRIGGER_*` y el servidor exige `instanceof UUID` en las
4 acciones de mano/visores (verificado en real: sin esto el grant es no-op silencioso);
(3) `useStore` casero exige snapshots cacheados — `?? []` DENTRO del selector = loop
infinito (`InfoWindows`, "Maximum update depth exceeded" en e2e); (4) `ContextMenu.css`
existía pero nadie lo importaba (menú como tira sin estilos al fondo del body) + clamp
del menú al viewport (`clampMenuPos`, corrección post-paint desde el cursor).

Evidencia: `JsonArgsTest` +3, `SimPlayerTest` intacto (java 167); `playerMenu.test` 8,
`UserRequestDialog.test` 2, `handSwitch.test` 3, `BoardZone.handSwitch.test` 3,
`BoardZone.phased.test` 3, `InfoWindows.test` 5, `eventHandler.test` +1; e2e
`player-menu.spec` 2/2 + `info-windows.spec` 1/1 (fake); `verify-hand-permission.mjs`
**19/19 real ×2** (request→diálogo con `relatedUserId`→concede→`watchedHands` 7 cartas,
`VIEW_SIDEBOARD`+`VIEW_LIMITED_DECK`); i18n 7 claves ×9 (`player_menu_*`, `switch_hand`,
`looked_at/companion_window`).

**En vivo 2026-09-12 (plan §§7–9, §§10–11)**: fichas (`tokens-1`: `Dragon Fodder ORI:140` →
2× Goblin 1/1 `isToken`/`TOKEN`, daño 20→19→17) · auras (`aura-1`: `Elvish Mystic m14:169` +
`Rancor M13:185`, auto-objetivo con una sola criatura legal, 3/1+trample y 5/1 doble,
`attachments[]`/`attachedTo`, icono `ABILITY_TRAMPLE`, badge TR) · contadores
(`counters-1`: `Walking Ballista 2XM:306` X=2, 2/2 con 2×+1/+1, ping con coste T7
20→19, +1 contador T9, `counters` + icono `OTHER_COST_X x=2`, badge `+2` + chip `x=2`) ·
planeswalkers (`pw-1`: `Jace, the Mind Sculptor WWK:31`, lealtad 3→5 con +2, Brainstorm 0
con 2× put-back secuencial) · equipos/evasión (`equip-1`: Greaves T4 + Boots T6 + `Serra
LEA:39` T10, Equip auto-target, Flying/Vigilance/Haste/Shroud — shroud→`ABILITY_HEXPROOF`
en engine —, ataque 20→16 con vigilance sin girar; shroud negativo: sin objetivo legal no
se ofrecen en `playableIds`) · visor de **cementerio** (`audit-2c3`: abre/pinta/cierra
con ×/Esc, singular "(1 carta)", arte M10) · chat de partida como espectador. **Actualizado
2026-09-18 (p6, `docs/history/qa/p6-live-validations.md`)**: visor de **exilio** verificado en vivo
(2 cartas exiliadas con `cheat_setup`, overlay «Exilio (2 cartas)», hover-preview, cierre ×) —
plan2 A.5 cerrado; `UserActionModal` = modal de usuario del lobby (mismo flujo que U5, ver
U5/C3), sin camino de juego distinto — plan2 A.6 cerrado como "mismo flujo";
3+ jugadores FFA sigue cubierto por plan4 §3.11 (pod/commander/ffa-six).

### U3 — Crear mesa (AUDITADA 2026-09-04, CERRADA 2026-09-06)

Ver `../docs/history/lobby_roadmap.md` §F (tablas F1–F10, U1–U8 + delta 2026-09-06). F6 emblemas declarado fuera de alcance.

### U4 — Unirse / Espera / Staging (AUDITADA 2026-09-06, CERRADA)

Base desktop: `JoinTableDialog.java` (158 lín., nombre bloqueado, mazo `.dck`+Generate, password recordada, skill oculto=1, sin validación, bypass torneo limitado sin password) · `TableWaitingDialog.java` (461 lín., roster Seat/Loc/Name/Rating/Type/History, Move Up/Down dueño en READY, Start dueño en READY, chat por mesa, polling 1 s + sonidos, sin ready-toggle, sin cambio de mazo, sin kick).
Base web: `JoinTableDialog.tsx` (galería+import+pre-validación `validateDeck`) · `SpectatorStagingScreen.tsx` (modos player/spectator, toggle Listo, cambio de mazo en vivo, re-entrada "Ir a la mesa").

| Desktop | Web | Estado |
|---|---|---|
| Join: nombre fijo, skill 1, HUMAN fijo, sin validación | Idéntico + pre-validación viva del mazo | ✅ (supera) |
| Join: password siempre visible + recordada | Solo si `passworded`, sin caché; activa también en `beta.xmage.today` (el motor comprueba la password de mesa siempre) | ✅ U4-2 cerrado 2026-09-14 (`JoinTableDialog`); **2026-09-20**: disable en beta revertido para mesas (verificado en vivo con 2 cuentas + UI) |
| Join: mazo `.dck` + Generate | Galería + import inline | ✅ (Generate cae en U8) |
| Join: bypass torneo limitado sin password | `isDirectTournamentJoin` en `lobbyUtils` + `joinTournamentDirect` | ✅ U4-4 cerrado 2026-09-06 |
| Espera: roster con Rating/History/Loc | Rating (limited?limited:constructed) + history + `CountryFlag` por asiento (`RankBadge` compact) | ✅ U4-7 cerrado 2026-09-06 (ratings añadidos al contrato `SeatView`) |
| Espera: Move Up/Down (`swapSeats`, dueño, READY) | Acción proxy `swapSeats` + botones ↑/↓ por asiento ocupado | ✅ U4-8 cerrado 2026-09-06 |
| Espera: Start dueño en READY, sin ready-toggle | Start habilitado en READY; sin readys → `confirm` (aviso, no bloqueo) | ✅ U4-9 cerrado 2026-09-06 (decisión: no bloquear) |
| Espera: `startTournament` en torneo | Acción proxy `startTournament`; `startStagedMatch` elige por `isTournament`/`flag` de `JOINED_TABLE` | ✅ U4-10 cerrado 2026-09-06 |
| Espera: chat por mesa | Chat propio de la mesa en la sala (`tableChatId` + `joinChat` al entrar, `leaveChat` al salir; `ChatBox` con `chatIdOverride`; marcas Listo van a la mesa) | ✅ U4-11 cerrado 2026-09-07 (proxy `getTableChatId` + inyección `chatId` en `CHATMESSAGE`, veredicto: el `ChatMessage` real no trae chatId — solo el `objectId` del envelope) |
| Espera: polling + sonidos join/leave/start | Broadcast lobby + sonidos join/leave (`player_join`/`player_leave`); start ya sonaba (`game_start`) | ✅ U4-12 cerrado 2026-09-14 (`stagingSounds.ts` + diff de asientos en `eventHandler`, sinte nueva) |
| Espera: sin cambio de mazo, sin kick | Cambio de mazo en vivo (dueño recrea con confirm) | ✅ (supera; kick tampoco existe en desktop) |

Evidencia: `Mage.Proxy/TableStagingCommandsTest.java` 7/7 + `SpectatorStagingScreen.test.tsx` 17/17 + `lobbyUtils.test.ts` 4/4 + `staging.spec.ts` 8/8 + `staging-chat.spec.ts` 2/2 fake (swap round-trip, confirm accept/dismiss, bypass torneo, chat de mesa + marcas Listo).

### U8 — Generador mazos (fuera de alcance por decisión 2026-09-14)

Sin equivalente web. Declarado fuera de alcance.

### U9 — Draft (AUDITADA 2026-09-08, CERRADA)

Base desktop: `DraftPanel.java` (mesa 16 asientos + dirección ←/→ por nº de sobre, progreso por sobre, timer MM:SS naranja ≤30s/rojo ≤10s + audio 6s + tray-ping, protección anti-doble-pick 1.5s, ocultar pickeadas Hide/F9 enviadas en `sendCardPick`, log `.draft` opt-in, quit con confirmación) · `DraftGrid.java` (sobre ordenado por rareza, clic=mark, doble-clic=pick) · `DraftPane.java` (contenedor MDI) · `DraftPickLogger.java` (formato `------ SET ------` / `Pack X pick Y:` / `--> pick`).
Base web: `DraftScreen.tsx` (grid + bandeja picks, timer, pick 1 clic, mark clic-derecho, hover doble-cara, Scryfall, i18n).

| Desktop | Web | Estado |
|---|---|---|
| Ocultar pickeadas (Hide + F9 + viajan en el pick) | Botón 👁 por pick + F9 + enlace "N ocultas" + clic-derecho en zona; `hiddenCards` en `sendCardPick` (el proxy/commands ya lo aceptaban) | ✅ U9-1 |
| Quit con confirmación | `confirm` i18n ×9 | ✅ U9-2 |
| Mesa/asientos + dirección de paso | Tira `draft-table` con `players` del contrato (antes ignorado) + flecha ←/→ por paridad del sobre | ✅ U9-3 |
| Naranja ≤30s + audio 6s + tray-ping inactivo | Clase `warn` + `timer_tick` 1× por ventana + flash de título/`Notification` con pestaña oculta | ✅ U9-4 |
| Protección 1.5s anti-doble-pick | `lastPickAt`, ignora picks <1500ms | ✅ U9-5 |
| Log `.draft` a fichero (opt-in prefs) | `draftLog.ts` + botón descarga (siempre disponible; formato idéntico, reimportable por `parseDraftLog` U7-1, test roundtrip) | ✅ U9-6 (supera) |
| Sobre ordenado por rareza | Orden cliente por `rarity` Scryfall (mismo ranking `Rarity.getSorting()`); el servidor no ordena (`SimpleCardView` sin rareza) | ✅ U9-7 |
| Contenedor MDI/temas, tray nativo, `SortSettingDraft` (sin UI en desktop) | No-aplica (tray ≈ U9-4) | — |

Fix colateral: `DraftScreen`+`ConstructScreen` montados 2× (`App.tsx:97` + `GameScreen.tsx:362`) → solo `App` (doble timer, doble `setBoosterLoaded`, e2e ambiguo).

Evidencia: `DraftScreen.test` 6→14 (hide+hiddenCards, F9, confirm, mesa, warn+tick, protección, rareza), `draftLog.test` 2 (roundtrip), `draft.spec` test U9 (mesa/ocultar/F9/log).

### U7 — Import / Export / Sample (AUDITADA 2026-09-07, CERRADA)

Base desktop: `DeckImportClipboardDialog.java` (ejemplos MTGO/MTGA-moxfield-archidekt, pre-relleno con portapapeles, botón Pegar, detección `MtgaImporter.isMTGA`, modos nuevo/añadir) · `DeckExportClipboardDialog.java` (combo 4 formatos `DeckFormats`: dck/dck_info/dek/mtga + preview + copiar) · `DeckImporter.getDeckImporter` (9 ext: dec/mwdeck/txt/dck/dek/cod/o8d/json/draft/mtga) · `TxtDeckImporter` (switch a banquillo por primera línea vacía, `SB:`, comentarios `#` deckstats, ignora categorías) · `MtgaImporter` (Commander/Maybeboard→banquillo) · `MWSDeckImporter` (`N [SET] Nombre`) · `DraftLogImporter` (`------ SET ------` + `--> pick`) · `MtgjsonDeckImporter` (`data.mainBoard/sideBoard/commander`) · exportadores sin cabeceras, ext `.mtga`.
Base web: `DeckImportModal.tsx` (modos añadir/reemplazar, drag&drop, badge live) + `parseDck.ts` (`parseAnyDeck`) + `downloadDeckFile` (descarga Y copia) + `SampleHandModal` + `onlineDeckService` (URLs).

| Desktop | Web | Estado |
|---|---|---|
| Fichero 9 ext + clipboard nuevo/añadir + botón Pegar SO | Modal añadir/reemplazar + pickers 10 ext (U7-4: +`.mtga/.mwdeck/.draft/.json`) + botón pegar-portapapeles `readText` con fallback (U7-5) + drag&drop | ✅ |
| Detección MTGA-vs-texto, errores en diálogo, auto-fix fichero | Parseo uniforme por contenido + badge live + normalización básicas | ✅ equivalente |
| `.draft` log → principal con set | `parseDraftLog` (agrupa picks, setCode por sección) | ✅ U7-1 |
| mtgjson `.json` (commander→banquillo) | `parseMtgjson` (commander→principal en cabeza, U7-6; `.json` en galería desambigua backup vs mazo) | ✅ U7-2 |
| `.mwdeck` `N [SET] Nombre`, `SB:`, `//` | Variante bracket + `SB:` + `//` + comentarios `#` (U7-3) | ✅ |
| `.txt` switch banquillo por línea vacía | `hasExplicitSideboardMark` + primera línea vacía (U7-3; reimporta bien el propio `.dek`; tolera `Sideboard (15)` y categorías `Creatures (10)`) | ✅ |
| `Commander/Maybeboard`→banquillo | Commander→principal **en cabeza** (=`coverCard`→zona 👑, la web SÍ muestra zona y el desktop no) + Maybeboard→banquillo (U7-6) | ✅ (divergencia justificada) |
| Sin zona comandante / sin Partner | Dos plazas de comandante con pareja legal data-driven (Partner, Partner with, variantes, Doctor's companion, Choose a Background + Background), corona por plaza, drop designa 1º/2º y `commanders[]` baja ambos al banquillo que XMage espera (U7-7 + 2026-09-11) | ✅ (supera; sin mantenimiento manual ante cartas/reglas nuevas; verificado en partida real con 2 comandantes) |
| Export fichero dck/dck_info/dek/mtga; export clipboard con preview | Footer dck/arena/txt/dek (descarga+copia) + `.dek` (U6-5); `dck_info` no-aplica; Arena con cabeceras (compatible) | ✅ |
| Import URL / sample hand — no existen | Moxfield/Archidekt por URL, London mulligan + goldfish T1–T3 | ✅ (supera) |

Evidencia: `parseDck.test` +7 (draft, mtgjson, bracket, blank-switch, roundtrip `.dek`, commander/maybeboard, categorías), `deckUtils.test` (parejas Partner/partner-with/trasfondo/doctor + derivación), `formatRules.test` (unión identidad + pareja ilegal), `DeckImportModal.test` +1 (pegado), `decks-gallery.spec` test U7 (commander/maybeboard/`.draft`/botón pegar) + test de pareja Partner (dos plazas), `DeckJsonTest` (proxy mueve 1-2 comandantes al banquillo), verificado real con 2 comandantes en la zona de mando.

### U6 — Editor mazos (AUDITADA 2026-09-07, CERRADA)

Base desktop: `DeckEditorPanel.java` (1706 lín., modos FREE/LIMITED/SIDEBOARD, botones NEW/Generate/LOAD/Import/SAVE/Export/SUBMIT/Lands/Validate/Exit + timer) · `CardSelector.java` (1686, filtros color/tipo/rareza/set + sintaxis AND + SortBy + Piles + Open Booster) · `DeckArea.java` (2 `DragCardGrid` main/side + card-size) · `DeckLegalityPanel.java` (15 formatos + semáforo + clic-selecciona-ilegales) · `ManaPieChart/ManaBarChart` (4 gráficos) · importers (`dec/mwdeck/txt/dck/dek/cod/o8d/json/draft/mtga`) / exporters (`dck/dck_info/dek/mtga`) · `AddLandDialog` (spinners + Suggest) · `collection/viewer` (MageBook).
Base web: `DeckBuilder.tsx` + `decks/*` (69 ficheros: Scryfall full-syntax, `CurveChart`, `SampleHandModal`, `DeckImportModal`, catálogo meta + Moxfield/Archidekt, validación local + servidor con reparación).

| Desktop | Web | Estado |
|---|---|---|
| Búsqueda AND + `"frase"` + ámbito Names/Types/Rules + Unique | Sintaxis Scryfall (`t:/c:/o:""/pow/set/f:`, 24 keywords, 9 idiomas) | ✅ (supera) |
| Filtros color/tipo/rareza/set + Penny + multiselect | `ArenaFilterBar` (WUBRGC, 8 tipos, CMC, rarezas, keywords, P/T, set + QUICK_SETS) | ✅ |
| SortBy (Type/Cost/Color/Identity/Name/Rarity/Unsorted/EDH) + Piles | Selector 6 órdenes (Coste/Nombre/Rareza/Color/EDHREC/Lanzamiento) + ↑/↓ (`order`+`dir` Scryfall) | ✅ U6-1 (Type/Identity/Unsorted sin soporte servidor — documentado) |
| Vista lista/imágenes + slider tamaño 0.5–2.0x | Grid + tira + lista V/H + preview flotante + slider 90–240px (0–150%) | ✅ U6-1 (slider añadido; rango ampliado 2026-09-29) |
| Añadir (doble-clic, botones, DnD, SET_NUMBER, Hide/Duplicate) + `Lands...` + Suggest | Click Arena, DnD search→mazo y main↔side, `BasicLandAdder` + auto-reparto | ✅ |
| Contadores main/side, counts por tipo, CMC default | Totales, side n/15, categorías bilingües, ⚠ por carta | ✅ |
| Validate 15 formatos + semáforo + clic-selecciona | 15 formatos (11 + Oathbreaker/PD Commander/Highlander EU/CA) + banner servidor **reparable** | ✅ U6-3 (CanLander puntos y firma Oathbreaker no validables — documentado) |
| Mana Analyser 4 gráficos (pips, básicas, fuentes, distribución) | `CurveChart` + **donuts SVG reales `ManaPie` (sectores, total central, leyenda con nombre/cantidad/%)** + 3 bloques (fuentes tierras/no-tierras, básicas por color, barras apiladas pips×CMC) | ✅ U6-2 (`oracleText` añadido al meta; heurística fuentes documentada en `deckUtils`; donuts reescritos 2026-09-14) |
| Sample hand — no existe | `SampleHandModal` (mano 7, London mulligan, goldfish T1–3) | ✅ (supera) |
| Sugerencias EDHREC — no existe | Pestaña Sugerencias: JSON público de EDHREC por comandante (proxy sin CORS, caché 24 h + IndexedDB), **página completa resuelta** (todos los cardviews, batches de 75 en paralelo, caché por nombre memoria + IndexedDB 7 días), sinergia, añadir/drag; **barra Arena completa filtrada en cliente** (chips + sintaxis Scryfall de texto), orden por sección y tamaño de carta compartido con Buscar | ✅ (supera; filtros 2026-09-29) |
| Import 10 formatos + clipboard + drag SO | `.dck`/Arena/txt + **`.dec`(=.txt)/`.dek`(XML MTGO)/`.cod`/`.o8d`** + clipboard + drag + online | ✅ U6-4 (resto `.mwdeck/.draft/.json` → U7) |
| Export `dck/dck_info/dek/mtga` + clipboard | `.dck`/Arena/txt + **`.dek`** + clipboard + backup JSON | ✅ U6-5 (`dck_info` = metadatos internos, no-aplica) |
| Nombre editable, NEW/LOAD/SAVE local | Input nombre + IndexedDB + galería + backup/restore | ✅ |
| `CollectionViewer/MageBook`, Open Booster, Bling, Draft Rating, LAYOUT posicional, Generate | Sin equivalente | — no-aplica (DB local / grid posicional; Generate → U8) |

Evidencia: `scryfallSearch.test` +3 (U6-1, incl. fix doble-fetch pág≥2 con idioma), `deckUtils.test` +2, `CurveChart.test` +1, `formatRules.test` +3, `parseDck.test` +6, `decks-gallery.spec` test U6 (sort/slider/`.cod`/`.dek`) y U8 (filtros/orden/tamaño en Sugerencias), `filterMatch.test` (12, matcher cliente), `SuggestionsPanel.test` +4, `edhrec.test` (slug DFC), `DeckBuilder.css` 4 botones/fila (el 7º botón rompía el hover del e2e).

## Exclusiones (no aplican al web)

MDI/look&feel/bandeja Swing (`MageJDesktop`, `MageDesktopManager`, `MageTray`,
`MageSynstStyleFactory`); DnD nativo (`CardDraggerGlassPane`, `DragCardSource/Target`);
red RMI (`remote/CallbackClientImpl`, `XmageURLConnection` — sustituido por proxy WS);
`MagePreferences` (en web es `localStorage`); framework de descarga
(`plugins/card/dl/beans`, `dl/sources` — web usa caché HTTP); motor de render
`card/arcane` (web lo sustituye por DOM/Canvas + imágenes; solo el concepto aplica);
diálogos `dialog/Test*` (solo test); constantes/comparadores/layout puros.
