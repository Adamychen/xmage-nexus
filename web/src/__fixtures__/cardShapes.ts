import type { CardView, GameView, PermanentView, PlayableObjectStats } from '../net/types'
import classFrame from '../../fixtures/recorded/class-level.json' with { type: 'json' }
import disguiseFrame from '../../fixtures/recorded/disguise.json' with { type: 'json' }
import mutateFrame from '../../fixtures/recorded/mutate.json' with { type: 'json' }
import dfcFrame from '../../fixtures/recorded/dfc.json' with { type: 'json' }
import phasingFrame from '../../fixtures/recorded/phasing.json' with { type: 'json' }
import { makeGameView, makePlayer } from './gameViews'

export const CARD_SHAPES_GAME_ID = 'game-card-shapes'
export const CARD_SHAPES_PLAYERS = { me: 'shapes-me', rival: 'shapes-rival' } as const

/**
 * TST-10: a permanent of the recording player, exactly as XMage sent it. Every shape that has a recording
 * comes from it, so the table cannot show a field the server never sends.
 */
export function recordedPermanent(frame: { gameView: unknown }, name: string): PermanentView {
  const found = ((frame.gameView as GameView).players ?? [])
    .flatMap((p) => Object.values(p.battlefield ?? {}))
    .find((p) => p.controlled && p.name === name)
  if (!found) throw new Error(`card shapes: ${name} is not in the recorded frame`)
  return structuredClone(found) as PermanentView
}

export const RECORDED_SHAPES = {
  classLevel: () => recordedPermanent(classFrame, 'Wizard Class'),
  faceDown: () => recordedPermanent(disguiseFrame, 'Disguise: Unyielding Gatekeeper'),
  mutated: () => recordedPermanent(mutateFrame, 'Elvish Mystic'),
  transformed: () => recordedPermanent(dfcFrame, 'Insectile Aberration'),
  phasedOut: () => recordedPermanent(phasingFrame, 'Runeclaw Bear'),
}

/**
 * The recording has the Class at level 3, its last one. Level 2 of 3 shows a level reached, the
 * current one and one still locked. The server sends the level in two places and nowhere else: the
 * hint (`ClassLevelHint`) and the card icon (`ClassReminderAbility.getIcons`). The rules list all
 * three levels at any level (`ClassLevelAbility`, `GainClassAbilitySourceEffect`).
 */
function atClassLevel(perm: PermanentView, level: number): PermanentView {
  return {
    ...perm,
    rules: (perm.rules ?? []).map((r) => (/^Class level: \d+$/.test(r) ? `Class level: ${level}` : r)),
    cardIcons: (perm.cardIcons ?? []).map((icon) => (icon.cardIconType === 'ABILITY_CLASS_LEVEL'
      ? { ...icon, text: String(level), hint: `Current class level: ${level}` }
      : icon)),
  }
}

const NO_COLOR = { white: false, blue: false, black: false, red: false, green: false }

/** The engine's `MageInt` on the wire: `base` is printed, `now` is what an effect set as the new base. */
const mageInt = (base: number, now = base) =>
  ({ baseValue: base, modifiedBaseValue: now, boostedValue: now, cardValue: String(now) }) as unknown as string

/**
 * No recording has a Room or a flip card. They are written from the Java of XMage 1.4.64 over a
 * recorded permanent, so every field the server sends is there with its neutral value.
 */
function writtenFromJava(id: string, face: Partial<PermanentView> & { name: string }, original: Partial<CardView> & { name: string }): PermanentView {
  const base = RECORDED_SHAPES.phasedOut()
  return {
    ...base,
    ...face,
    id,
    displayName: face.name,
    displayFullName: face.name,
    phasedIn: true,
    mutateView: { name: face.name, id, cards: {} },
    original: { ...base.original, displayName: original.name, displayFullName: original.name, ...original, id } as Record<string, unknown>,
  }
}

const ROOM_ID = '6d0d5c1e-3f0e-4c55-9a8e-0f7c1b7a2051'
const ROOM_REMINDER = '<i>(You may cast either half. That door unlocks on the battlefield. As a sorcery, you may pay the mana cost of a locked door to unlock it.)</i>'

/**
 * A Room with its left door unlocked. On the battlefield it is not a split card for `CardView`: the
 * name, the cost and the rules are those of the unlocked half, and the locked one is only told by the
 * unlock ability (`RoomCharacteristicsEffect`, `RoomUnlockAbility`). The two halves travel in
 * `original`, which only the controller gets.
 */
function room(): PermanentView {
  const green = { ...NO_COLOR, green: true }
  const shared: Partial<CardView> = {
    cardTypes: ['ENCHANTMENT'], subTypes: ['ROOM'], superTypes: [], color: green, power: '0', toughness: '0',
    originalPower: mageInt(0), originalToughness: mageInt(0), originalColorIdentity: '{G}',
    rarity: 'MYTHIC', expansionSetCode: 'DSK', cardNumber: '205', usesVariousArt: true,
  }
  const whole = 'Walk-In Closet // Forgotten Cellar'
  return writtenFromJava(
    ROOM_ID,
    {
      ...shared,
      name: 'Walk-In Closet',
      alternateName: whole,
      manaCostLeftStr: ['{2}', '{G}'],
      manaValue: 3,
      rules: [
        ROOM_REMINDER,
        'You may play lands from your graveyard.',
        '{3}{G}{G}: Unlock the right half. <i>(Activate only as a sorcery, and only if the right half is locked.)</i>',
      ],
    },
    {
      ...shared,
      name: whole,
      manaCostLeftStr: ['{2}', '{G}'],
      manaCostRightStr: ['{3}', '{G}', '{G}'],
      manaValue: 8,
      rules: [ROOM_REMINDER],
      isSplitCard: true,
      rotate: true,
      leftSplitName: 'Walk-In Closet',
      leftSplitCostsStr: '{2}{G}' as unknown as string[],
      leftSplitRules: ['You may play lands from your graveyard.'],
      leftSplitTypeLine: 'Enchantment - Room ',
      rightSplitName: 'Forgotten Cellar',
      rightSplitCostsStr: '{3}{G}{G}' as unknown as string[],
      rightSplitRules: ['When you unlock this door, you may cast spells from your graveyard this turn, and if a card would be put into your graveyard from anywhere this turn, exile it instead.'],
      rightSplitTypeLine: 'Enchantment - Room ',
    },
  )
}

const FLIP_ID = '2b7e4f90-8c1d-4a36-b5e2-93d1c0a4f002'

/**
 * A flip card, flipped. The permanent keeps its cost and its printing and takes the rest from the
 * flipped half (`FlipSourceEffect`, `CopyTokenEffect`), which sets the power and toughness as a new
 * base: the printed value on the wire stays the one of the unflipped half.
 */
function flippedCard(): PermanentView {
  const shared: Partial<CardView> = {
    cardTypes: ['CREATURE'], color: { ...NO_COLOR, white: true }, manaCostLeftStr: ['{W}'], manaValue: 1,
    originalColorIdentity: '{W}', rarity: 'UNCOMMON', expansionSetCode: 'CHK', cardNumber: '2', flipCard: true,
  }
  return writtenFromJava(
    FLIP_ID,
    {
      ...shared,
      name: 'Kenzo the Hardhearted',
      alternateName: 'Bushi Tenderfoot',
      flipped: true,
      superTypes: ['LEGENDARY'],
      subTypes: ['HUMAN', 'SAMURAI'],
      power: '3',
      toughness: '4',
      originalPower: mageInt(1, 3),
      originalToughness: mageInt(1, 4),
      rules: ['Double strike', 'Bushido 2  <i>(Whenever this creature blocks or becomes blocked, it gets +2/+2 until end of turn.)</i>'],
      cardIcons: [{ cardIconType: 'ABILITY_DOUBLE_STRIKE', text: '', hint: 'Double Strike' }],
    },
    {
      ...shared,
      name: 'Bushi Tenderfoot',
      alternateName: 'Kenzo the Hardhearted',
      superTypes: [],
      subTypes: ['HUMAN', 'SOLDIER'],
      power: '1',
      toughness: '1',
      originalPower: mageInt(1),
      originalToughness: mageInt(1),
      rules: ['When a creature dealt damage by {this} this turn dies, flip {this}.'],
    },
  )
}

interface Seat {
  id: string
  name: string
  controlled: boolean
}

/** Seats a permanent, untapped and past its first turn unless `extra` says otherwise. */
function seat(owner: Seat, perm: PermanentView, extra: Partial<PermanentView> = {}): PermanentView {
  return {
    ...perm,
    tapped: false,
    summoningSickness: false,
    controlled: owner.controlled,
    controllerId: owner.id,
    controllerName: owner.name,
    nameController: owner.name,
    ...extra,
  }
}

/** The same permanent under ids of its own, so two seats can hold one each. */
function withIds(perm: PermanentView, prefix: string): PermanentView {
  return JSON.parse(JSON.stringify(perm).replace(/"[0-9a-f]{8}(-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")/g, `"${prefix}$1`)) as PermanentView
}

/**
 * A rival's permanent as you see it: `PermanentView` leaves `original` out unless you control it. A
 * flipped one then keeps the name `CardView` gave as the alternate, the one it already shows.
 */
function seenFromAcross(perm: PermanentView): PermanentView {
  return { ...perm, original: null as unknown as undefined, ...(perm.flipCard ? { alternateName: perm.name } : null) }
}

/**
 * A rival's manifested card: the image name is its only name, there is no second face and no original
 * (`CardView` without `showHiddenFaceDownData`), and manifesting adds no rules
 * (`BecomesFaceDownCreatureEffect`).
 */
function rivalManifest(): PermanentView {
  const name = 'Manifest'
  return {
    ...seenFromAcross(RECORDED_SHAPES.faceDown()),
    name,
    displayName: name,
    displayFullName: name,
    alternateName: name,
    imageFileName: name,
    imageNumber: 1,
    rules: [],
    disguised: false,
    manifested: true,
    transformable: false,
    secondCardFace: null as unknown as undefined,
  }
}

const basicLand = (frame: { gameView: unknown }, name: string, n: number) => withIds(recordedPermanent(frame, name), `1a2d000${n}`)

/**
 * TST-10: a two-player table with the card shapes the Commander showcase has none of. Your side has a
 * Class on level 2, a Room with one door unlocked, a disguised card, a mutated creature, a transformed
 * double-faced card, a flipped flip card and a phased-out creature. The rival has a manifested card and
 * the last four creatures again, tapped.
 */
export function cardShapesGameView(myName = 'You'): GameView {
  const me: Seat = { id: CARD_SHAPES_PLAYERS.me, name: myName, controlled: true }
  const rival: Seat = { id: CARD_SHAPES_PLAYERS.rival, name: 'Kiko', controlled: false }

  const mine = [
    ...[1, 2].map((n) => basicLand(mutateFrame, 'Forest', n)),
    ...[3, 4].map((n) => basicLand(classFrame, 'Island', n)),
    atClassLevel(RECORDED_SHAPES.classLevel(), 2),
    room(),
    RECORDED_SHAPES.faceDown(),
    RECORDED_SHAPES.mutated(),
    RECORDED_SHAPES.transformed(),
    flippedCard(),
    RECORDED_SHAPES.phasedOut(),
  ].map((p) => seat(me, p))

  const theirs = [
    ...[5, 6].map((n) => seat(rival, seenFromAcross(basicLand(mutateFrame, 'Forest', n)))),
    ...[7, 8].map((n) => seat(rival, seenFromAcross(basicLand(classFrame, 'Island', n)))),
    seat(rival, withIds(rivalManifest(), 'b0000001')),
    ...[RECORDED_SHAPES.mutated(), RECORDED_SHAPES.transformed(), flippedCard(), RECORDED_SHAPES.phasedOut()]
      .map((p, i) => seat(rival, seenFromAcross(withIds(p, `b000001${i}`)), { tapped: true })),
  ]

  const byId = (list: PermanentView[]) => Object.fromEntries(list.map((p) => [p.id!, p]))
  const objects: Record<string, PlayableObjectStats> = {}
  for (const p of mine) if (p.cardTypes?.includes('LAND')) objects[p.id!] = { basicManaAbilities: [{ id: p.id!, value: 'Add mana' }] }

  return makeGameView({
    players: [
      makePlayer({
        playerId: me.id, name: me.name, controlled: true, isActive: true, hasPriority: true, timerActive: true,
        life: 17, libraryCount: 42, battlefield: byId(mine),
      }),
      makePlayer({ playerId: rival.id, name: rival.name, life: 14, libraryCount: 44, handCount: 3, battlefield: byId(theirs) }),
    ],
    myPlayerId: me.id,
    turn: 9,
    phase: 'PRECOMBAT_MAIN',
    step: 'PRECOMBAT_MAIN',
    activePlayerId: me.id,
    activePlayerName: me.name,
    priorityPlayerName: me.name,
    canPlayObjects: { objects },
  })
}
