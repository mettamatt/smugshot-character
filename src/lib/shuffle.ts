import { defaults, resolveColors, type Avatar, type Colors, type Frame, type Parts } from './avatar'
import * as catalog from './catalog'
import { NONE, type Expression, type Swatch } from './catalog'
import { firstClear, room } from './color'

/** Colors closer than this run together where they meet. */
export const CLEAR = 0.1

/** Backgrounds for people who ask for them. Nobody wants gray by surprise. */
const plain: ReadonlySet<string> = new Set(['#e6e6e6', '#262e33'])

/** Expressions for someone new, who may well end up as a profile picture. Attitude, from the first second. */
export const attitudes: readonly Expression[] = ['smile', 'smirk', 'wink', 'side-eye', 'unimpressed', 'omg']

// Keep standalone moustaches rare. Pick once so later choices for a seed stay the same.
const beardWeights = {
  stubble: 35,
  'beard-short': 30,
  'beard-full': 18,
  'beard-long': 10,
  'moustache-thick': 5,
  'moustache-curled': 2,
} satisfies Record<Exclude<typeof catalog.beards[number][0], typeof NONE>, number>
const beards = Object.entries(beardWeights).flatMap(([id, weight]) => Array<string>(weight).fill(id))

/**
 * The same random numbers every time for the same text, so that any text can name a person. Not for
 * secrets. (FNV-1a for the text, then Mulberry32.)
 */
export function seeded(text: string): () => number {
  let state = 2166136261
  for (const char of text) state = Math.imul(state ^ char.codePointAt(0)!, 16777619)
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Choices already made, which shuffle keeps. */
export interface Given {
  parts?: Partial<Parts>
  colors?: Partial<Colors>
}

/** A believable person with some attitude, as a starting point. */
export function shuffle(frame: Frame = defaults.frame, random: () => number = Math.random, given: Given = {}): Avatar {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]
  const chance = (p: number) => random() < p

  /** A color that stands out from all of these, or the nearest there is to one. */
  function clearOf(others: string[], swatches: readonly Swatch[]): string {
    const hexes = swatches.map(([hex]) => hex)
    const clear = hexes.filter((hex) => room(hex, others) >= CLEAR)
    return clear.length ? pick(clear) : firstClear(hexes, others, CLEAR)
  }

  // Nothing picked here should hide something that was asked for.
  const wantsBeard = (given.parts?.beard ?? NONE) !== NONE
  const wantsClothes = Boolean(given.parts?.clothes || given.parts?.graphic || given.colors?.clothes)
  const wantsEars = catalog.earDetails.some(([id]) => given.parts?.details?.includes(id))
  const styles = catalog.hairGroups
    .flatMap((group) => group.choices.map(([id]) => id as string))
    .filter((id) => !((wantsBeard || wantsClothes) && id === 'hijab') && !(wantsEars && catalog.hidesEars.has(id)))

  const hair = given.parts?.hair ?? pick(styles)
  const wearsHat = catalog.covered.has(hair)
  const bald = hair === 'no-hair'
  const bearded = hair !== 'hijab' && chance(0.22)
  const earring = !catalog.hidesEars.has(hair) && chance(0.2) ? [pick(['studs', 'hoops'])] : []

  const avatar: Avatar = {
    parts: {
      expression: pick(attitudes),
      hair,
      beard: bearded ? pick(beards) : NONE,
      eyes: pick(catalog.eyes)[0],
      brows: pick(catalog.brows)[0],
      mouth: pick(catalog.mouths)[0],
      face: pick(catalog.faces)[0],
      nose: pick(catalog.noses)[0],
      glasses: chance(0.3) ? pick(['light-frames', 'dark-frames', 'round', 'thin-frames', 'thin-round', 'half-rim']) : NONE,
      liner: NONE,
      clothes: given.parts?.graphic ? 'graphic-shirt' : pick(catalog.clothes)[0],
      graphic: pick(catalog.graphics)[0],
      details: [...catalog.skinDetails.map(([id]) => id).filter(() => chance(0.1)), ...earring],
      ...given.parts,
    },
    colors: {
      ...defaults.colors,
      // Any hair can go with any skin. The drawing keeps them apart, so nobody is ruled out.
      skin: pick(catalog.skinColors)[0],
      // With no hair to see, dye would only show as oddly colored eyebrows.
      hair: wearsHat || bald || chance(0.88) ? pick(catalog.naturalHairColors)[0] : pick(catalog.hairColors)[0],
      eyes: pick(catalog.eyeColors)[0],
      ...given.colors,
    },
    frame,
  }

  /**
   * Makeup, for anyone: nothing else picked decides it. About one person in four wears some, usually one
   * or two kinds. It comes last, so that the same random numbers still make the same people as before it
   * existed.
   */
  const madeUp = () => {
    if (!chance(0.25)) return avatar
    let kinds = [chance(0.45), chance(0.5), chance(0.35)]
    if (!kinds.includes(true)) kinds = kinds.map((_, i) => i === Math.floor(random() * 3))
    const [liner, lipstick, eyeshadow] = kinds
    if (liner && given.parts?.liner === undefined) avatar.parts.liner = pick(catalog.liners.slice(1))[0]
    if (lipstick && given.colors?.lipstick === undefined) avatar.colors.lipstick = pick(catalog.lipstickColors)[0]
    if (eyeshadow && given.colors?.eyeshadow === undefined) avatar.colors.eyeshadow = pick(catalog.eyeshadowColors)[0]
    return avatar
  }

  const { colors } = avatar
  // Everything has a line around it, so white clothes show on a white page, and need no rule.
  const around = [colors.skin, ...(given.colors?.background ? [colors.background] : [])]
  if (!given.colors?.hat) colors.hat = clearOf(around, catalog.fabricColors)
  // A hijab covers the clothes, so the two never meet.
  const over = catalog.onClothes.has(hair) ? [resolveColors(avatar).hair] : []
  if (!given.colors?.clothes) colors.clothes = clearOf([...around, ...over], catalog.fabricColors)
  if (given.colors?.background) return madeUp()
  // The background comes last, because nobody minds which one they get.
  const drawn = resolveColors(avatar)
  const onHead = wearsHat ? [drawn.hat] : bald ? [] : [drawn.hair]
  const sleeves = avatar.parts.clothes === 'overalls' ? [drawn.shirt] : []
  const fields = catalog.backgroundColors.filter(([hex]) => !plain.has(hex))
  colors.background = clearOf([drawn.skin, drawn.clothes, ...sleeves, ...onHead], fields)
  return madeUp()
}
