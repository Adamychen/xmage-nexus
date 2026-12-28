import type { CategoryT } from '../i18n/types'
import { roomLabel } from '../game/dungeons'
import { RING_MAX_LEVEL, SPEED_MAX } from '../game/mechanicsState'
import type { Plaque } from './plaques'

export function plaqueTitle(plaque: Plaque, t: CategoryT<'game'>): string {
  switch (plaque.kind) {
    case 'ring': return t('game', 'mechanics_ring_title')
    case 'speed': return t('game', 'mechanics_speed_title')
    case 'blessing': return t('game', 'mechanics_blessing')
    case 'daynight': return t('game', plaque.night ? 'mechanics_night' : 'mechanics_day')
    case 'monarch': return t('game', 'mechanics_monarch')
    case 'initiative': return t('game', 'mechanics_initiative')
    default: return plaque.name
  }
}

/** What the plaque says besides its name: a level, a room, how many. Empty when there is nothing more. */
export function plaqueStatus(plaque: Plaque, t: CategoryT<'game'>): string {
  if (plaque.count > 1) return `×${plaque.count}`
  if (plaque.level != null) {
    return t('game', 'mech_ring_status', { level: plaque.level, max: plaque.kind === 'ring' ? RING_MAX_LEVEL : SPEED_MAX })
  }
  const dungeon = plaque.dungeon
  const room = dungeon?.graph?.depths.flat().find((r) => r.name === dungeon.current)
  if (!dungeon || !room || dungeon.depth == null || dungeon.depthCount == null) return ''
  const label = roomLabel(t('game', room.labelKey as Parameters<CategoryT<'game'>>[1]), room)
  return `${label} · ${t('game', 'mech_room_status', { room: dungeon.depth, total: dungeon.depthCount })}`
}

/** The general rule of a mechanic whose object carries no text of its own. */
export function plaqueGloss(plaque: Plaque, t: CategoryT<'game'>): string {
  switch (plaque.kind) {
    case 'ring': return t('game', 'mech_gloss_ring')
    case 'speed': return t('game', 'mech_gloss_speed')
    case 'blessing': return t('game', 'mech_gloss_blessing')
    case 'daynight': return t('game', 'mech_gloss_daynight')
    case 'monarch': return t('game', 'mech_gloss_monarch')
    case 'initiative': return t('game', 'mech_gloss_initiative')
    case 'dungeon': return t('game', 'mech_gloss_dungeon')
    default: return ''
  }
}
