import { describe, expect, it } from 'vitest'
import { cardDesignations, chosenModeOf, classLevelOf, evidenceCounts, gainedDesignations, pairedPartnerName, protectorName } from './designations'
import { readableEngineText } from '../utils/textRefs'

describe('cardDesignations', () => {
  it('detecta monstrous desde la hint en vivo del motor', () => {
    expect(cardDesignations(['Flying', 'ICON_GOOD{this} is monstrous'])).toEqual(['monstrous'])
  })

  it('detecta renowned', () => {
    expect(cardDesignations(['<br/><hintstart/>', 'ICON_GOOD{this} is renowned'])).toEqual(['renowned'])
  })

  it('la rama negativa no da badge', () => {
    expect(cardDesignations(["ICON_BAD{this} isn't monstrous"])).toEqual([])
    expect(cardDesignations(["ICON_BAD{this} isn't renowned"])).toEqual([])
  })

  it('el texto recordatorio estático no da badge', () => {
    expect(cardDesignations([
      '{X}{X}{G}: Monstrosity X. <i>(If this creature isn\'t monstrous, put X +1/+1 counters on it and it becomes monstrous.)</i>',
    ])).toEqual([])
  })

  it('detecta suspected desde la línea info del motor (con tags)', () => {
    expect(cardDesignations(["<font color = 'blue'>Suspected (has menace and can't block)</font>"]))
      .toEqual(['suspected'])
  })

  it('conviven varias designaciones sin duplicados', () => {
    expect(cardDesignations(['ICON_GOOD{this} is monstrous', "Suspected (has menace and can't block)", 'ICON_GOOD{this} is monstrous']))
      .toEqual(['monstrous', 'suspected'])
  })

  it('detecta pareja soulbond y extrae el nombre sin tags ni hash', () => {
    const line = "Paired with <font color='#B0C4DE'>Consul's Lieutenant [d4e]</font>"
    expect(cardDesignations(['Flying', line])).toEqual(['paired'])
    expect(pairedPartnerName(['Flying', line])).toBe("Consul's Lieutenant")
    expect(pairedPartnerName(['Flying'])).toBeNull()
  })

  it('el reminder estático de soulbond no da badge', () => {
    expect(cardDesignations(['Soulbond (You may pair this creature with another unpaired creature when either enters.)']))
      .toEqual([])
  })

  it('detecta nivel de clase y lo extrae', () => {
    expect(cardDesignations(['Level 1 — ability one.', 'Level 2 — ability two.', 'Class level: 2']))
      .toEqual(['classlevel'])
    expect(classLevelOf(['Class level: 2'])).toBe(2)
    expect(classLevelOf(['Level 2 — ability two.'])).toBeNull()
    expect(classLevelOf([])).toBeNull()
  })

  it('detecta Case solved solo en la rama positiva', () => {
    expect(cardDesignations(['ICON_GOODCase is solved.'])).toEqual(['casesolved'])
    expect(cardDesignations(['ICON_BADCase is unsolved.'])).toEqual([])
    expect(cardDesignations(['ICON_BADCase is unsolved.  Case will be solved at the end step.'])).toEqual([])
  })

  it('detecta harnessed solo en la rama positiva', () => {
    expect(cardDesignations(['ICON_GOOD{this} is harnessed'])).toEqual(['harnessed'])
    expect(cardDesignations(["ICON_BAD{this} isn't harnessed"])).toEqual([])
  })

  it('detecta Evidence usada y extrae need/can collect', () => {
    const used = 'ICON_GOODEvidence was used (need: 6, can collect: 9)'
    expect(cardDesignations([used])).toEqual(['evidence'])
    expect(evidenceCounts([used])).toEqual({ need: 6, canCollect: 9 })
    expect(evidenceCounts(['Flying'])).toBeNull()
    expect(cardDesignations(['ICON_BADEvidence was used (need: 6, can collect: 3)'])).toEqual([])
    expect(evidenceCounts(['ICON_BADEvidence was used (need: 6, can collect: 3)'])).toBeNull()
  })

  it('detecta Prepared desde la línea info del motor (con tags)', () => {
    expect(cardDesignations(["<font color = 'blue'>Prepared</font>"])).toEqual(['prepared'])
    expect(cardDesignations(['Prepared'])).toEqual(['prepared'])
    expect(cardDesignations(['Prepared creature with flying'])).toEqual([])
  })

  it('detecta protector y extrae el nombre', () => {
    expect(cardDesignations(['Protected by Grizzly Bears'])).toEqual(['protector'])
    expect(protectorName(['Protected by Grizzly Bears'])).toBe('Grizzly Bears')
    expect(protectorName(['Flying'])).toBeNull()
  })

  it('sin rules no hay designaciones', () => {
    expect(cardDesignations(undefined)).toEqual([])
    expect(cardDesignations([])).toEqual([])
  })
})

describe('gainedDesignations', () => {
  const NOT_MONSTROUS = "ICON_BAD{this} isn't monstrous"
  const MONSTROUS = 'ICON_GOOD{this} is monstrous'
  const SUSPECTED = "Suspected (has menace and can't block)"

  it('reports monstrous when the card becomes monstrous', () => {
    expect(gainedDesignations([NOT_MONSTROUS], [MONSTROUS])).toEqual(['monstrous'])
  })

  it('reports nothing when the rules are unchanged', () => {
    expect(gainedDesignations([MONSTROUS], [MONSTROUS])).toEqual([])
  })

  it('reports classlevel only when the class level increases', () => {
    expect(gainedDesignations(['Class level: 1'], ['Class level: 2'])).toEqual(['classlevel'])
    expect(gainedDesignations(['Class level: 2'], ['Class level: 2'])).toEqual([])
    expect(gainedDesignations(['Class level: 2'], ['Class level: 1'])).toEqual([])
  })

  it('reports a designation added to a card that had none', () => {
    expect(gainedDesignations(undefined, [SUSPECTED])).toEqual(['suspected'])
  })

  it('reports nothing for a lost designation', () => {
    expect(gainedDesignations([MONSTROUS], [NOT_MONSTROUS])).toEqual([])
  })
})

describe('readableEngineText', () => {
  it('sustituye {this} por el nombre y los marcadores ICON por ✓/✗', () => {
    expect(readableEngineText('ICON_GOOD{this} is monstrous', { name: 'Polukranos, World Eater' }))
      .toBe('✓ Polukranos, World Eater is monstrous')
    expect(readableEngineText("ICON_BAD{this} isn't renowned", { name: 'Consul\'s Lieutenant' }))
      .toBe("✗ Consul's Lieutenant isn't renowned")
  })

  it('sustituye todas las ocurrencias', () => {
    expect(readableEngineText('{this} deals damage. {this} attacks.', { name: 'Bear' }))
      .toBe('Bear deals damage. Bear attacks.')
  })
})

describe('the mode a permanent was given', () => {
  const MODE = "<font color = 'blue'>Chosen mode: Mardu</font>"

  it('BRD-61: reads the engine info line and names the mode', () => {
    expect(chosenModeOf([MODE])).toBe('Mardu')
    expect(cardDesignations([MODE])).toContain('chosenmode')
  })

  it('BRD-61: a card that chose nothing carries no mode', () => {
    expect(chosenModeOf(['Flying', 'When this enters, choose Mardu or Jeskai.'])).toBeNull()
    expect(cardDesignations(['When this enters, choose Mardu or Jeskai.'])).not.toContain('chosenmode')
  })
})

