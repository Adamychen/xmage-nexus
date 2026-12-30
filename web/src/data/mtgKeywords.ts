export interface MtgKeyword {
  id: string
  name: string
  type: 'ability' | 'action' | 'ability_word' | 'game_rule'
  category: 'combat' | 'evasion' | 'protection' | 'mana' | 'graveyard' | 'counters' | 'cards' | 'mechanic'
  icon: string
  ruleSnippet?: string
  parameterRegex?: RegExp
}

export const MTG_KEYWORDS: MtgKeyword[] = [
  {
    id: "adapt",
    name: "Adapt",
    type: "ability",
    category: "counters",
    icon: "🧬",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Adapt(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "affinity",
    name: "Affinity",
    type: "ability",
    category: "mana",
    icon: "⚙️",
    ruleSnippet: "CR 702.40: Affinity",
    parameterRegex: /Affinity\s+for\s+([^\n,.]+)/i,
  },
  {
    id: "affinity_for_artifacts",
    name: "Affinity For Artifacts",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "afflict",
    name: "Afflict",
    type: "ability",
    category: "combat",
    icon: "⚰️",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Afflict(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "afterlife",
    name: "Afterlife",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "aftermath",
    name: "Aftermath",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "amass",
    name: "Amass",
    type: "action",
    category: "counters",
    icon: "🧟",
    ruleSnippet: "CR 701.44: Enrolar (Amass)",
    parameterRegex: /Amass\s+([^\n,.]+)/i,
  },
  {
    id: "amplify",
    name: "Amplify",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "annihilator",
    name: "Annihilator",
    type: "ability",
    category: "combat",
    icon: "🪐",
    ruleSnippet: "CR 702.84: Annihilator 702.84a Annihilator is a triggered ability. \"Annihilator",
    parameterRegex: /Annihilator\s+(\d+)/i,
  },
  {
    id: "artifact_landcycling",
    name: "Artifact Landcycling",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "ascend",
    name: "Ascend",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "assist",
    name: "Assist",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.131: Assist",
    
  },
  {
    id: "aura_swap",
    name: "Aura Swap",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "awaken",
    name: "Awaken",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "backup",
    name: "Backup",
    type: "ability",
    category: "counters",
    icon: "🛡️",
    ruleSnippet: "CR 702.165: Backup",
    
  },
  {
    id: "banding",
    name: "Banding",
    type: "ability",
    category: "evasion",
    icon: "🛡️",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "bands_with_other",
    name: "Bands With Other",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "bargain",
    name: "Bargain",
    type: "ability",
    category: "mana",
    icon: "🤝",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "basic_landcycling",
    name: "Basic Landcycling",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "battalion",
    name: "Battalion",
    type: "ability",
    category: "combat",
    icon: "⚔️",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "battle_cry",
    name: "Battle Cry",
    type: "ability",
    category: "combat",
    icon: "📯",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "behold",
    name: "Behold",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "bestow",
    name: "Bestow",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.102: Bestow",
    
  },
  {
    id: "blight",
    name: "Blight",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "blitz",
    name: "Blitz",
    type: "ability",
    category: "mana",
    icon: "💣",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Blitz(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "bloodrush",
    name: "Bloodrush",
    type: "ability",
    category: "combat",
    icon: "💥",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "bloodthirst",
    name: "Bloodthirst",
    type: "ability",
    category: "counters",
    icon: "🩸",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "boast",
    name: "Boast",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "bounty",
    name: "Bounty",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "bushido",
    name: "Bushido",
    type: "ability",
    category: "combat",
    icon: "🥋",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Bushido(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "buyback",
    name: "Buyback",
    type: "ability",
    category: "mana",
    icon: "↩️",
    ruleSnippet: "CR 702.25: Buyback",
    parameterRegex: /Buyback(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "cascade",
    name: "Cascade",
    type: "ability",
    category: "mechanic",
    icon: "💥",
    ruleSnippet: "CR 702.84: , “Cascade.”",
    
  },
  {
    id: "cast_from_graveyard",
    name: "Cast From Graveyard",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "casualty",
    name: "Casualty",
    type: "ability",
    category: "mana",
    icon: "🩸",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Casualty(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "champion",
    name: "Champion",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.70: Champion",
    
  },
  {
    id: "changeling",
    name: "Changeling",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.71: Changeling",
    
  },
  {
    id: "channel",
    name: "Channel",
    type: "ability",
    category: "mana",
    icon: "⚡",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "class_level",
    name: "Class Level",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "class_reminder",
    name: "Class Reminder",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "cleave",
    name: "Cleave",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "cohort",
    name: "Cohort",
    type: "ability_word",
    category: "mechanic",
    icon: "✨",
    ruleSnippet: "Palabra de Habilidad oficial de MTG.",
    
  },
  {
    id: "collect_evidence",
    name: "Collect Evidence",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "commander_storm",
    name: "Commander Storm",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "companion",
    name: "Companion",
    type: "ability",
    category: "mechanic",
    icon: "🦄",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "compleated",
    name: "Compleated",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "connive",
    name: "Connive",
    type: "action",
    category: "cards",
    icon: "🕵️",
    ruleSnippet: "CR 701.47: Conspirar (Connive)",
    
  },
  {
    id: "conspire",
    name: "Conspire",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.77: Conspire",
    
  },
  {
    id: "constellation",
    name: "Constellation",
    type: "ability_word",
    category: "mechanic",
    icon: "✨",
    ruleSnippet: "Palabra de Habilidad oficial de MTG.",
    
  },
  {
    id: "convoke",
    name: "Convoke",
    type: "ability",
    category: "mana",
    icon: "🤝",
    ruleSnippet: "CR 502.46: Convoke",
    
  },
  {
    id: "craft",
    name: "Craft",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "crew",
    name: "Crew",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "cumulative_upkeep",
    name: "Cumulative Upkeep",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "cycling",
    name: "Cycling",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "dash",
    name: "Dash",
    type: "ability",
    category: "mana",
    icon: "💨",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Dash(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "daunt",
    name: "Daunt",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "daybound",
    name: "Daybound",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.145d: // Any time a player controls a permanent with daybound, if it’s neither day nor night, it becomes day.",
    
  },
  {
    id: "deathtouch",
    name: "Deathtouch",
    type: "ability",
    category: "combat",
    icon: "🗡️",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "decayed",
    name: "Decayed",
    type: "ability",
    category: "combat",
    icon: "🧟",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "defender",
    name: "Defender",
    type: "ability",
    category: "combat",
    icon: "🏰",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "delve",
    name: "Delve",
    type: "ability",
    category: "graveyard",
    icon: "⛏️",
    ruleSnippet: "CR 702.65: Delve",
    
  },
  {
    id: "demonstrate",
    name: "Demonstrate",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "dethrone",
    name: "Dethrone",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "devoid",
    name: "Devoid",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "devour",
    name: "Devour",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 502.82: Devour",
    
  },
  {
    id: "disguise",
    name: "Disguise",
    type: "ability",
    category: "mechanic",
    icon: "🥸",
    ruleSnippet: "CR 702.168: Disguise",
    parameterRegex: /Disguise(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "disturb",
    name: "Disturb",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.146: Disturb",
    
  },
  {
    id: "doctors_companion",
    name: "Doctors Companion",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "double_strike",
    name: "Double Strike",
    type: "ability",
    category: "combat",
    icon: "⚔️",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "dredge",
    name: "Dredge",
    type: "ability",
    category: "graveyard",
    icon: "🪦",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Dredge(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "echo",
    name: "Echo",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "eerie",
    name: "Eerie",
    type: "ability_word",
    category: "mechanic",
    icon: "✨",
    ruleSnippet: "Palabra de Habilidad oficial de MTG.",
    
  },
  {
    id: "embalm",
    name: "Embalm",
    type: "ability",
    category: "graveyard",
    icon: "🏺",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Embalm(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "emerge",
    name: "Emerge",
    type: "ability",
    category: "mana",
    icon: "🐙",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Emerge(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "enchant",
    name: "Enchant",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "encore",
    name: "Encore",
    type: "ability",
    category: "graveyard",
    icon: "🎭",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Encore(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "enlist",
    name: "Enlist",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "entwine",
    name: "Entwine",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.40: Entwine",
    
  },
  {
    id: "equip",
    name: "Equip",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.6c: // Equip abilities may further restrict what creatures may be chosen as legal targets.",
    
  },
  {
    id: "escalate",
    name: "Escalate",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "escape",
    name: "Escape",
    type: "ability",
    category: "graveyard",
    icon: "🔥",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "eternalize",
    name: "Eternalize",
    type: "ability",
    category: "graveyard",
    icon: "🏺",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Eternalize(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "evoke",
    name: "Evoke",
    type: "ability",
    category: "mana",
    icon: "👻",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Evoke(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "evolve",
    name: "Evolve",
    type: "ability",
    category: "counters",
    icon: "🧬",
    ruleSnippet: "CR 702.98: Evolve",
    
  },
  {
    id: "exalted",
    name: "Exalted",
    type: "ability",
    category: "combat",
    icon: "👑",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "exert",
    name: "Exert",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "exhaust",
    name: "Exhaust",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "exploit",
    name: "Exploit",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "explore",
    name: "Explore",
    type: "action",
    category: "cards",
    icon: "🧭",
    ruleSnippet: "CR 701.40: Explorar (Explore)",
    
  },
  {
    id: "extort",
    name: "Extort",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.99: Extort",
    
  },
  {
    id: "fabricate",
    name: "Fabricate",
    type: "ability",
    category: "counters",
    icon: "🏭",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "fading",
    name: "Fading",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.31: Fading",
    
  },
  {
    id: "fear",
    name: "Fear",
    type: "ability",
    category: "evasion",
    icon: "😱",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "fight",
    name: "Fight",
    type: "action",
    category: "combat",
    icon: "🥊",
    ruleSnippet: "CR 701.12: Luchar (Fight)",
    
  },
  {
    id: "firebending",
    name: "Firebending",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "first_strike",
    name: "First Strike",
    type: "ability",
    category: "combat",
    icon: "⚡",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "flanking",
    name: "Flanking",
    type: "ability",
    category: "combat",
    icon: "🐎",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "flash",
    name: "Flash",
    type: "ability",
    category: "mechanic",
    icon: "✨",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "flashback",
    name: "Flashback",
    type: "ability",
    category: "graveyard",
    icon: "🔄",
    ruleSnippet: "CR 702.32: Flashback",
    
  },
  {
    id: "flying",
    name: "Flying",
    type: "ability",
    category: "evasion",
    icon: "🦅",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "for_mirrodin",
    name: "For Mirrodin",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "forecast",
    name: "Forecast",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.56: Forecast 702.56a A forecast ability is a special kind of activated",
    
  },
  {
    id: "forestcycling",
    name: "Forestcycling",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "forestwalk",
    name: "Forestwalk",
    type: "ability",
    category: "evasion",
    icon: "🌳",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "foretell",
    name: "Foretell",
    type: "ability",
    category: "mana",
    icon: "🔮",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Foretell(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "fortify",
    name: "Fortify",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.64: public class FortifyAbility extends ActivatedAbilityImpl {",
    
  },
  {
    id: "freerunning",
    name: "Freerunning",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "gift",
    name: "Gift",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "goad",
    name: "Goad",
    type: "action",
    category: "mechanic",
    icon: "🎯",
    ruleSnippet: "CR 701.38: Incitar (Goad)",
    
  },
  {
    id: "graft",
    name: "Graft",
    type: "ability",
    category: "counters",
    icon: "🌳",
    ruleSnippet: "CR 702.56: Graft 702.56a. Graft represents both a static ability and a triggered",
    
  },
  {
    id: "grandeur",
    name: "Grandeur",
    type: "ability_word",
    category: "mechanic",
    icon: "✨",
    ruleSnippet: "Palabra de Habilidad oficial de MTG.",
    
  },
  {
    id: "gravestorm",
    name: "Gravestorm",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "harmonize",
    name: "Harmonize",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "haste",
    name: "Haste",
    type: "ability",
    category: "combat",
    icon: "🔥",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "haunt",
    name: "Haunt",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.53: Haunt",
    
  },
  {
    id: "heroic",
    name: "Heroic",
    type: "ability",
    category: "protection",
    icon: "🛡️",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "hexproof",
    name: "Hexproof",
    type: "ability",
    category: "protection",
    icon: "🔮",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "hexproof_base",
    name: "Hexproof Base",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "hexproof_from_artifacts_creatures_and_enchantments",
    name: "Hexproof From Artifacts Creatures And Enchantments",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "hexproof_from_black",
    name: "Hexproof From Black",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "hexproof_from_blue",
    name: "Hexproof From Blue",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "hexproof_from_each_color",
    name: "Hexproof From Each Color",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "hexproof_from_green",
    name: "Hexproof From Green",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "hexproof_from_instants",
    name: "Hexproof From Instants",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "hexproof_from_monocolored",
    name: "Hexproof From Monocolored",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "hexproof_from_multicolored",
    name: "Hexproof From Multicolored",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "hexproof_from_planeswalkers",
    name: "Hexproof From Planeswalkers",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "hexproof_from_red",
    name: "Hexproof From Red",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "hexproof_from_white",
    name: "Hexproof From White",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "hideaway",
    name: "Hideaway",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.74: Hideaway 702.74a Hideaway represents a static ability and a triggered",
    
  },
  {
    id: "horsemanship",
    name: "Horsemanship",
    type: "ability",
    category: "evasion",
    icon: "🐎",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "impending",
    name: "Impending",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "improvise",
    name: "Improvise",
    type: "ability",
    category: "mana",
    icon: "🔧",
    ruleSnippet: "CR 702.125: Improvise",
    
  },
  {
    id: "increment",
    name: "Increment",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "incubate",
    name: "Incubate",
    type: "action",
    category: "counters",
    icon: "🥚",
    ruleSnippet: "CR 701.51: Incubar (Incubate)",
    parameterRegex: /Incubate\s+(\d+)/i,
  },
  {
    id: "indestructible",
    name: "Indestructible",
    type: "ability",
    category: "protection",
    icon: "💠",
    ruleSnippet: "CR 700.4: If a permanent is indestructible, rules and effects can't",
    
  },
  {
    id: "infect",
    name: "Infect",
    type: "ability",
    category: "combat",
    icon: "☣️",
    ruleSnippet: "CR 702.87: Infect",
    
  },
  {
    id: "ingest",
    name: "Ingest",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "inspired",
    name: "Inspired",
    type: "ability",
    category: "mechanic",
    icon: "💡",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "intimidate",
    name: "Intimidate",
    type: "ability",
    category: "evasion",
    icon: "😈",
    ruleSnippet: "CR 702.13: Intimidate #",
    
  },
  {
    id: "investigate",
    name: "Investigate",
    type: "action",
    category: "cards",
    icon: "🔍",
    ruleSnippet: "CR 701.36: Investigar (Investigate)",
    
  },
  {
    id: "islandcycling",
    name: "Islandcycling",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "islandwalk",
    name: "Islandwalk",
    type: "ability",
    category: "evasion",
    icon: "🏝️",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "job_select",
    name: "Job Select",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "jump_start",
    name: "Jump Start",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "kicker",
    name: "Kicker",
    type: "ability",
    category: "mana",
    icon: "⚡",
    ruleSnippet: "CR 702.31: Kicker 702.31a Kicker is a static ability that functions",
    parameterRegex: /Kicker(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "kicker_with_any_number_modes",
    name: "Kicker With Any Number Modes",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "kinship",
    name: "Kinship",
    type: "ability_word",
    category: "mechanic",
    icon: "✨",
    ruleSnippet: "Palabra de Habilidad oficial de MTG.",
    
  },
  {
    id: "landwalk",
    name: "Landwalk",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "learn",
    name: "Learn",
    type: "action",
    category: "cards",
    icon: "📜",
    ruleSnippet: "CR 701.45: Aprender (Learn)",
    
  },
  {
    id: "level_up",
    name: "Level Up",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "leveler_card_builder",
    name: "Leveler Card Builder",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "leyline",
    name: "Leyline",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "lieutenant",
    name: "Lieutenant",
    type: "ability_word",
    category: "mechanic",
    icon: "✨",
    ruleSnippet: "Palabra de Habilidad oficial de MTG.",
    
  },
  {
    id: "lifelink",
    name: "Lifelink",
    type: "ability",
    category: "combat",
    icon: "💎",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "living_metal",
    name: "Living Metal",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "living_weapon",
    name: "Living Weapon",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "madness",
    name: "Madness",
    type: "ability",
    category: "graveyard",
    icon: "🤪",
    ruleSnippet: "CR 702.33: Madness",
    parameterRegex: /Madness(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "mayhem",
    name: "Mayhem",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "mayhem_land",
    name: "Mayhem Land",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "meditate",
    name: "Meditate",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "melee",
    name: "Melee",
    type: "ability",
    category: "combat",
    icon: "⚔️",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "menace",
    name: "Menace",
    type: "ability",
    category: "evasion",
    icon: "👥",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "mentor",
    name: "Mentor",
    type: "ability",
    category: "combat",
    icon: "🧑‍🏫",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "mill",
    name: "Mill",
    type: "action",
    category: "graveyard",
    icon: "☠️",
    ruleSnippet: "CR 701.13: Moler (Mill)",
    parameterRegex: /Mill\s+(\d+)/i,
  },
  {
    id: "miracle",
    name: "Miracle",
    type: "ability",
    category: "cards",
    icon: "✨",
    ruleSnippet: "CR 702.92: Miracle",
    parameterRegex: /Miracle(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "mobilize",
    name: "Mobilize",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "modular",
    name: "Modular",
    type: "ability",
    category: "counters",
    icon: "🤖",
    ruleSnippet: "CR 702.41: Modular",
    
  },
  {
    id: "monstrosity",
    name: "Monstrosity",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 701.28: Monstrosity",
    
  },
  {
    id: "more_than_meets_the_eye",
    name: "More Than Meets The Eye",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "morph",
    name: "Morph",
    type: "ability",
    category: "mechanic",
    icon: "❓",
    ruleSnippet: "CR 702.36: Morph",
    parameterRegex: /Morph(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "mountaincycling",
    name: "Mountaincycling",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "mountainwalk",
    name: "Mountainwalk",
    type: "ability",
    category: "evasion",
    icon: "⛰️",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "multikicker",
    name: "Multikicker",
    type: "ability",
    category: "mana",
    icon: "⚡",
    ruleSnippet: "CR 702.31c: Multikicker is a variant of the kicker ability. \"Multikicker [cost]\" means",
    
  },
  {
    id: "mutate",
    name: "Mutate",
    type: "ability",
    category: "mechanic",
    icon: "🧬",
    ruleSnippet: "CR 702.140: Mutate",
    parameterRegex: /Mutate(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "myriad",
    name: "Myriad",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "nightbound",
    name: "Nightbound",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.145f: // Any time a player controls a permanent that is back face up with nightbound and it’s day,",
    
  },
  {
    id: "ninjutsu",
    name: "Ninjutsu",
    type: "ability",
    category: "mechanic",
    icon: "🥷",
    ruleSnippet: "CR 702.47: Ninjutsu",
    parameterRegex: /Ninjutsu(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "offering",
    name: "Offering",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.46: Offering # 702.46a Offering is a static ability of a card that",
    
  },
  {
    id: "offspring",
    name: "Offspring",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "opus",
    name: "Opus",
    type: "ability_word",
    category: "mechanic",
    icon: "✨",
    ruleSnippet: "Palabra de Habilidad oficial de MTG.",
    
  },
  {
    id: "outlast",
    name: "Outlast",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "overload",
    name: "Overload",
    type: "ability",
    category: "mana",
    icon: "💥",
    ruleSnippet: "CR 702.94: Overload",
    parameterRegex: /Overload(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "pack_tactics",
    name: "Pack Tactics",
    type: "ability",
    category: "combat",
    icon: "🐺",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "paradigm",
    name: "Paradigm",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "partner",
    name: "Partner",
    type: "ability",
    category: "mechanic",
    icon: "🤝",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "partner_with",
    name: "Partner With",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "persist",
    name: "Persist",
    type: "ability",
    category: "graveyard",
    icon: "👻",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "phasing",
    name: "Phasing",
    type: "ability",
    category: "protection",
    icon: "👻",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "plainscycling",
    name: "Plainscycling",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "plainswalk",
    name: "Plainswalk",
    type: "ability",
    category: "evasion",
    icon: "🌾",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "plot",
    name: "Plot",
    type: "ability",
    category: "mana",
    icon: "🗺️",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Plot(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "poisonous",
    name: "Poisonous",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.69: Poisonous",
    
  },
  {
    id: "populate",
    name: "Populate",
    type: "action",
    category: "mechanic",
    icon: "🌱",
    ruleSnippet: "CR 701.30: Poblar (Populate)",
    
  },
  {
    id: "power_up",
    name: "Power Up",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "proliferate",
    name: "Proliferate",
    type: "action",
    category: "counters",
    icon: "🧪",
    ruleSnippet: "CR 701.27: Proliferar (Proliferate)",
    
  },
  {
    id: "protection",
    name: "Protection",
    type: "ability",
    category: "protection",
    icon: "🛡️",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Protection\s+from\s+([^\n,.]+)/i,
  },
  {
    id: "protection_from_each_opponent",
    name: "Protection From Each Opponent",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "protection_from_everything",
    name: "Protection From Everything",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "prototype",
    name: "Prototype",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "provoke",
    name: "Provoke",
    type: "ability",
    category: "combat",
    icon: "📢",
    ruleSnippet: "CR 702.38: Provoke 702.38a Provoke is a triggered ability. “Provoke” means",
    
  },
  {
    id: "prowess",
    name: "Prowess",
    type: "ability",
    category: "combat",
    icon: "🥋",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "prowl",
    name: "Prowl",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.74: Prowl #",
    
  },
  {
    id: "rampage",
    name: "Rampage",
    type: "ability",
    category: "combat",
    icon: "🦏",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "ravenous",
    name: "Ravenous",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "reach",
    name: "Reach",
    type: "ability",
    category: "evasion",
    icon: "🏹",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "read_ahead",
    name: "Read Ahead",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "rebound",
    name: "Rebound",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.85: Rebound",
    
  },
  {
    id: "reconfigure",
    name: "Reconfigure",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "recover",
    name: "Recover",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.58a: Recover is a triggered ability that functions only while the card",
    
  },
  {
    id: "reinforce",
    name: "Reinforce",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "renown",
    name: "Renown",
    type: "ability",
    category: "counters",
    icon: "⭐",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "repair",
    name: "Repair",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "repartee",
    name: "Repartee",
    type: "ability_word",
    category: "mechanic",
    icon: "✨",
    ruleSnippet: "Palabra de Habilidad oficial de MTG.",
    
  },
  {
    id: "replicate",
    name: "Replicate",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "retrace",
    name: "Retrace",
    type: "ability",
    category: "graveyard",
    icon: "🐾",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "riot",
    name: "Riot",
    type: "ability",
    category: "combat",
    icon: "🔥",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "ripple",
    name: "Ripple",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "saddle",
    name: "Saddle",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "scavenge",
    name: "Scavenge",
    type: "ability",
    category: "graveyard",
    icon: "🦴",
    ruleSnippet: "CR 702.95: Scavenge",
    parameterRegex: /Scavenge(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "scry",
    name: "Scry",
    type: "action",
    category: "cards",
    icon: "🔮",
    ruleSnippet: "CR 701.18: Adivinar (Scry)",
    parameterRegex: /Scry\s+(\d+)/i,
  },
  {
    id: "shadow",
    name: "Shadow",
    type: "ability",
    category: "evasion",
    icon: "👤",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "shroud",
    name: "Shroud",
    type: "ability",
    category: "protection",
    icon: "🌫️",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "skulk",
    name: "Skulk",
    type: "ability",
    category: "evasion",
    icon: "👟",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "sneak",
    name: "Sneak",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "soulbond",
    name: "Soulbond",
    type: "ability",
    category: "mechanic",
    icon: "🔗",
    ruleSnippet: "CR 702.94: Soulbond",
    
  },
  {
    id: "soulshift",
    name: "Soulshift",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.45: Soulshift",
    
  },
  {
    id: "spaceflight",
    name: "Spaceflight",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "spectacle",
    name: "Spectacle",
    type: "ability",
    category: "mana",
    icon: "🎪",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Spectacle(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "splice",
    name: "Splice",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.45: Splice",
    
  },
  {
    id: "split_second",
    name: "Split Second",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "spree",
    name: "Spree",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "squad",
    name: "Squad",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "squirrellink",
    name: "Squirrellink",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "start_your_engines",
    name: "Start Your Engines",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "station",
    name: "Station",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "station_level",
    name: "Station Level",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "storied",
    name: "Storied",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "storm",
    name: "Storm",
    type: "ability",
    category: "mechanic",
    icon: "⛈️",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "strive",
    name: "Strive",
    type: "ability_word",
    category: "mechanic",
    icon: "✨",
    ruleSnippet: "Palabra de Habilidad oficial de MTG.",
    
  },
  {
    id: "sunburst",
    name: "Sunburst",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "support",
    name: "Support",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 701.32: Support",
    
  },
  {
    id: "surge",
    name: "Surge",
    type: "ability",
    category: "mana",
    icon: "🌊",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Surge(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "surveil",
    name: "Surveil",
    type: "action",
    category: "cards",
    icon: "👁️",
    ruleSnippet: "CR 701.42: Vigilar (Surveil)",
    parameterRegex: /Surveil\s+(\d+)/i,
  },
  {
    id: "survival",
    name: "Survival",
    type: "ability_word",
    category: "mechanic",
    icon: "✨",
    ruleSnippet: "Palabra de Habilidad oficial de MTG.",
    
  },
  {
    id: "suspend",
    name: "Suspend",
    type: "ability",
    category: "mana",
    icon: "⏳",
    ruleSnippet: "CR 702.62: Suspend",
    parameterRegex: /Suspend(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "swampcycling",
    name: "Swampcycling",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "swampwalk",
    name: "Swampwalk",
    type: "ability",
    category: "evasion",
    icon: "🌲",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "teamwork",
    name: "Teamwork",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "tiered",
    name: "Tiered",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "toxic",
    name: "Toxic",
    type: "ability",
    category: "combat",
    icon: "☣️",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Toxic\s+(\d+)/i,
  },
  {
    id: "training",
    name: "Training",
    type: "ability",
    category: "combat",
    icon: "🏋️",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "trample",
    name: "Trample",
    type: "ability",
    category: "combat",
    icon: "🌀",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "trample_over_planeswalkers",
    name: "Trample Over Planeswalkers",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "transmute",
    name: "Transmute",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.52: Transmute",
    
  },
  {
    id: "tribute",
    name: "Tribute",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "umbra_armor",
    name: "Umbra Armor",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.87: Umbra Armor",
    
  },
  {
    id: "undaunted",
    name: "Undaunted",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "undying",
    name: "Undying",
    type: "ability",
    category: "graveyard",
    icon: "🧟",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "unearth",
    name: "Unearth",
    type: "ability",
    category: "graveyard",
    icon: "⛏️",
    ruleSnippet: "CR 702.82: Unearth",
    parameterRegex: /Unearth(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "unleash",
    name: "Unleash",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.96: Unleash",
    
  },
  {
    id: "vanishing",
    name: "Vanishing",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "vigilance",
    name: "Vigilance",
    type: "ability",
    category: "combat",
    icon: "🛡️",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "ward",
    name: "Ward",
    type: "ability",
    category: "protection",
    icon: "🛡️",
    ruleSnippet: "Regla oficial de MTG.",
    parameterRegex: /Ward(?:\s+([^\n,.]+))?/i,
  },
  {
    id: "warp",
    name: "Warp",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "CR 702.185: Warp",
    
  },
  {
    id: "waterbend",
    name: "Waterbend",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "web_slinging",
    name: "Web Slinging",
    type: "ability",
    category: "mechanic",
    icon: "📜",
    ruleSnippet: "Regla oficial de MTG.",
    
  },
  {
    id: "wither",
    name: "Wither",
    type: "ability",
    category: "combat",
    icon: "🥀",
    ruleSnippet: "CR 702.77: Wither",
    
  },
]
