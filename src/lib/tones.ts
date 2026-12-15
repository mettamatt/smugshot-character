/** Shadows, lips and highlights, worked out from the chosen colors. */

import { apart, distance, firstClear, hairApart, mix, nudge, oklab, shade, tint, value } from './color'

interface Base {
  skin: string
  hair: string
  beard: string
  hat: string
  clothes: string
  background: string
  /** Empty for none. */
  lipstick: string
  eyeshadow: string
}

/** How far each color must stay from what it touches. Hair the color of skin looks like no hair at all. */
export const GAP = { ink: 0.18, bare: 0.15, hair: 0.1, brow: 0.12, line: 0.16, lip: 0.07, shirt: 0.07, frame: 0.14, tee: 0.1, beard: 0.08, mouth: 0.12, tongue: 0.2, beardedLip: 0.12, lipstick: 0.15, eyeshadow: 0.14, mark: 0.07, metal: 0.12, band: 0.12, wire: 0.18 }

/** The line around every shape. A dark plum, which is kinder than black next to skin. */
export const INK = '#2a2140'

/** How much darker hair is than skin, from 0 to 1. Where it isn't, hair cut this short hardly shows. */
const showsThrough = (hair: string, skin: string) => Math.max(0, Math.min(1, (oklab(skin)[0] - oklab(hair)[0]) / 0.3))

/**
 * The shadow under stubble, which only shows if the beard is darker than the skin. A lighter one
 * would look like a different skin, so fair stubble is just the hairs.
 */
const shadow = (beard: string, skin: string) => mix(skin, beard, showsThrough(beard, skin))

/**
 * Hair with no line around it and some skin showing through, such as a short beard, drawn as it looks
 * over the skin. Without a line it needs more room from the skin than other hair. Pale hair on pale skin
 * can't get that much lighter, and making it dark would be another color, so there it is the hair's own.
 */
function thin(hair: string, skin: string, skinShows: number, others: readonly (readonly [string, number])[] = []): string {
  const seen = mix(hair, skin, skinShows)
  const all = [[skin, GAP.bare], ...others] as const
  const darker = (hex: string) => oklab(hex)[0] < oklab(skin)[0]
  const clear = hairApart(seen, all)
  if (darker(clear) === darker(hair)) return clear
  // Close calls go darker, but hair that is lighter than the skin may have room to go lighter.
  const along = apart(seen, skin, GAP.bare, darker(hair))
  return all.every(([other, gap]) => distance(along, other) >= gap) ? along : hair
}

/** Single hairs in a beard, lighter than a dark one and darker than a pale one. */
const hairs = (beard: string) => (oklab(beard)[0] > 0.6 ? shade(beard, 0.24) : mix(beard, '#ffffff', 0.28))

const EARRINGS = ['#e0ac3f', '#a06a12', '#f4f6f8', '#7d8a94']

/**
 * Thin metal glasses. In a small picture the metal and its fine ink edge blur into one color, about
 * a third ink, so that blend is what has to stand apart from skin, or the frames are lost.
 */
const METALS = ['#e0ac3f', '#a06a12', '#c4ccd2', '#5e6a73']
export const blurredWire = (metal: string) => mix(metal, INK, 0.36)
const wire = (skin: string) =>
  METALS.find((metal) => distance(blurredWire(metal), skin) >= GAP.wire && distance(metal, skin) >= GAP.metal) ??
  METALS.reduce((best, metal) => (distance(blurredWire(metal), skin) > distance(blurredWire(best), skin) ? metal : best))

/**
 * The color of brows under this hair. Hair grows from red through brown to blonde, or gray, and brows
 * follow it. Hair of any other color was dyed, which leaves brows their own color, so they are brown.
 */
function browsUnder(hair: string): string {
  const [, a, b] = oklab(hair)
  const hue = (Math.atan2(b, a) * 180) / Math.PI
  return Math.hypot(a, b) < 0.04 || (hue >= 25 && hue <= 100) ? hair : '#5a3a2c'
}

/**
 * Brows a little darker than the hair. On skin about as dark they go deeper into the same brown, because
 * only darkening red leaves nothing but red, which looks like blood.
 */
function browOn(skin: string, hair: string, gap: number): string {
  const brow = (dark: number) => mix(browsUnder(hair), '#2a1a16', dark)
  if (oklab(brow(0.35))[0] < oklab(skin)[0] + 0.04) {
    for (let dark = 0.35; dark <= 1; dark += 0.05) if (distance(brow(dark), skin) >= gap) return brow(dark)
  }
  return apart(brow(0.35), skin, gap)
}

export function tones({ skin, hat, clothes, background, lipstick, eyeshadow, ...chosen }: Base) {
  // People do have hair and skin this close, so draw it a little differently instead of ruling it out.
  const hair = hairApart(chosen.hair, [[skin, GAP.hair]])
  const beard = hairApart(chosen.beard, [[skin, GAP.hair]])
  // Shadows on skin lean red, because plain gray looks lifeless.
  // Darker skin needs rosier lips, or the mouth disappears.
  // On the darkest, brows and mouths need more still, or small pictures lose the expression.
  const deep = Math.max(0, Math.min(1, (0.4 - oklab(skin)[0]) / 0.08))
  const rosy = 0.1 + 0.4 * (1 - value(skin)) + 0.22 * deep
  const plainLip = apart(mix(tint(skin, 0.86, 0.68, 0.66), '#c25a62', rosy), skin, GAP.lip)
  // Around an open mouth on paler skin, lips that are only darker skin look like a moustache, so they are pinker.
  const fair = Math.max(0, Math.min(1, (oklab(skin)[0] - 0.5) / 0.2))
  const ownLip = apart(mix(plainLip, '#e0606c', 0.45 * fair), skin, GAP.lip)
  const lipLine = mix(tint(skin, 0.5, 0.3, 0.3), '#4a1418', 0.35)
  // Inside an open mouth, which is dark even on the darkest skin.
  const mouth = apart(mix(lipLine, '#14050a', 0.5), skin, GAP.mouth)
  const print = oklab(clothes)[0] > 0.85 ? '#262e33' : '#ffffff'
  const hatDark = tint(hat, 0.8, 0.8, 0.82)
  const skinShade = tint(skin, 0.87, 0.77, 0.74)
  // Pale hair clipped this short would look like light shining on the skin, so it shows as shadow.
  const fade = mix(skinShade, hair, showsThrough(hair, skin))
  // Under long hair, a beard of the same color would close up around the face like a balaclava.
  const beardDeep = hairApart(beard, [[skin, GAP.hair], [hair, GAP.beard]])
  const beards = [[beard, GAP.beardedLip], [beardDeep, GAP.beardedLip]] as const
  /**
   * Lipstick is the color they chose, made only as much lighter or darker as it takes to show on their
   * skin and against an open mouth, and in a beard. The upper lip is a little darker, as on a real mouth.
   */
  const painted = (others: readonly (readonly [string, number])[]) => nudge(lipstick, [[skin, GAP.lipstick], [mouth, GAP.mouth], ...others])
  const lip = lipstick ? painted([]) : ownLip
  const lipDark = lipstick ? shade(lip, 0.14) : mix(lip, lipLine, 0.22 - 0.12 * fair)
  const beardedLip = lipstick ? painted(beards) : nudge(mix(lip, '#a8323f', 0.5), [[skin, GAP.lip], ...beards])
  const beardedLipDark = lipstick ? shade(beardedLip, 0.14) : mix(beardedLip, lipLine, 0.22)
  const metal = firstClear(EARRINGS, [background, skin], GAP.metal)
  const metalOnHair = firstClear(EARRINGS, [background, skin, hair], GAP.metal)
  const frameMetal = wire(skin)
  const skinLine = apart(tint(skin, 0.6, 0.45, 0.42), skin, GAP.line)
  // Lines on a face are drawn in ink too, except on the darkest skin, where it would be lost.
  const inkGap = distance(INK, skin)
  const inked = inkGap >= GAP.ink
  // The thin line around a moustache fades before a full ink line does. Give dark whiskers
  // the same room as a short beard there, without darkening a light moustache.
  const moustache = (color: string) =>
    inkGap < 0.2 && oklab(color)[0] < oklab(skin)[0] ? apart(color, skin, GAP.bare, true) : color
  return {
    ink: INK,
    /** The upper lid. */
    lash: inked ? INK : '#120b10',
    noseLine: inked ? INK : skinLine,
    hair,
    beard,
    moustache: moustache(beard),
    moustacheDeep: moustache(beardDeep),
    skinShade,
    skinLine,
    skinLight: mix(skin, '#ffffff', 0.35),
    lip,
    lipDark,
    /** The little of a lip that shows below a moustache, which looks like a tongue if it's any pinker. */
    moustacheLip: lipstick ? lip : plainLip,
    /** Lips in the middle of a beard, which they must not match. */
    beardedLip,
    beardedLipDark,
    /** Between the lips. */
    lipLine: inked ? INK : lipLine,
    mouth,
    tongue: apart(mix(ownLip, '#d9606a', 0.6), mouth, GAP.tongue),
    lipstick: lipstick ? lip : 'none',
    /** Painted over the lids, or not at all: it is always drawn, so drawing never depends on colors. */
    eyeshadow: eyeshadow ? nudge(eyeshadow, [[skin, GAP.eyeshadow]]) : 'none',
    brow: browOn(skin, hair, GAP.brow + 0.05 * deep),
    /** The thinner hair at the temples of short coils. */
    hairThin: thin(hair, skin, 0.14),
    hairDark: shade(hair, 0.2),
    hairLight: mix(hair, '#ffffff', 0.22),
    beardLine: hairs(beard),
    beardDeep,
    beardDeepLine: hairs(beardDeep),
    /** A short beard. */
    beardThin: thin(beard, skin, 0.18),
    beardDeepThin: thin(beardDeep, skin, 0.18, [[hair, GAP.beard]]),
    fade,
    /** Shaved sides has only the shadow at the temples. Curly top also has a taper in the hair color. */
    fadeDeep: apart(fade, skin, 0.21, true),
    stubble: shadow(beard, skin),
    hatDark,
    /** Pom-poms, which stick out over whatever is behind the picture, so not white. */
    hatLight: oklab(hat)[0] > 0.8 ? hatDark : mix(hat, '#ffffff', 0.45),
    /** A headband. */
    band: apart(hat, hair, GAP.band),
    /**
     * Glasses. Dark frames go near black before gray: light frames on dark skin are a bar across the eyes
     * at chat size, the strongest thing on the face, and they hide the brows and lids that show expressions.
     */
    frameDark: firstClear(['#252c2f', '#0e1214', '#8a979e'], [skin], GAP.frame),
    frameLight: firstClear(['#d6eaf2', '#6f9bb0'], [skin], GAP.frame),
    frameMetal,
    frameMetalLight: mix(frameMetal, '#ffffff', 0.5),
    /** A clear lens catches a darker reflection where 55% white disappears into pale skin. */
    lensEdge: distance(mix(skin, '#ffffff', 0.55), skin) < 0.07 ? mix(skin, INK, 0.36) : '#ffffff',
    /** Folds and seams in clothes, and the light along the shoulders. */
    clothesDark: tint(clothes, 0.8, 0.8, 0.82),
    clothesLight: mix(clothes, '#ffffff', 0.3),
    /** The shirt under a blazer. */
    tee: firstClear(['#262e33', '#e6e6e6', '#8f989d'], [clothes, skin], GAP.tee),
    /** The dress shirt under a blazer, collar and all. */
    dress: firstClear(['#f2f2f2', '#b9d3ea', '#3c4f5c'], [clothes, skin], GAP.shirt),
    /** Whatever is printed on a shirt. */
    print,
    /** The shirt under overalls. */
    shirt: apart(mix(clothes, print, 0.9), skin, GAP.shirt),
    /** Earrings, gold unless that would be lost. */
    metal,
    metalLight: mix(metal, '#ffffff', 0.5),
    metalOnHair,
    metalOnHairLight: mix(metalOnHair, '#ffffff', 0.5),
    patch: firstClear(['#28354b', '#62759a'], [skin], GAP.frame),
    freckle: apart(mix(skin, '#5b2c12', 0.42), skin, GAP.mark),
    mark: apart(mix(skin, '#3a2016', 0.85), skin, 2 * GAP.mark),
  }
}
