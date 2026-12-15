import { hasArt, piece } from './art'
import * as catalog from './catalog'
import { NONE, type Expression } from './catalog'
import { bendBrows, bendEyes, bendMouth, bendMoustache, poses, type Pose } from './expressions'
import { belowBrow, makeUp } from './makeup'
import { tones } from './tones'

export interface Parts {
  /** One of `expressions` in catalog.ts. Unlike the other parts, it has no artwork. */
  expression: string
  hair: string
  beard: string
  eyes: string
  brows: string
  mouth: string
  face: string
  nose: string
  glasses: string
  /** One of `liners` in catalog.ts, drawn by makeup.ts rather than from artwork. */
  liner: string
  clothes: string
  graphic: string
  /** Any number of extras from src/art/details. */
  details: string[]
}

/** Lowercase #rrggbb. An empty beard color means "same as hair", and an empty lipstick or eyeshadow means none. */
export interface Colors {
  skin: string
  hair: string
  hat: string
  beard: string
  eyes: string
  lipstick: string
  eyeshadow: string
  clothes: string
  background: string
}

export type Frame = (typeof catalog.frames)[number][0]

export interface Avatar {
  parts: Parts
  colors: Colors
  frame: Frame
}

/** What a link means when it leaves something out. */
export const defaults: Avatar = {
  parts: {
    expression: 'neutral',
    hair: 'short-wavy',
    beard: NONE,
    eyes: 'almond',
    brows: 'natural',
    mouth: 'natural',
    face: 'oval',
    nose: 'straight',
    glasses: NONE,
    liner: NONE,
    clothes: 'shirt-crew-neck',
    graphic: 'diamond',
    details: [],
  },
  colors: {
    skin: '#d08b5b',
    hair: '#2c1b18',
    hat: '#25557c',
    beard: '',
    eyes: '#4a2f22',
    lipstick: '',
    eyeshadow: '',
    clothes: '#5199e4',
    background: '#ffe066',
  },
  frame: 'close',
}

/* ---------- Drawing ---------- */

/**
 * Artwork is drawn on a 264×280 canvas, but the head is then made bigger, so tall hair and hats
 * reach above it. Every frame leaves room for that. A close-up stops at the collar.
 */
const VIEW: Record<Frame, string> = {
  pop: '-16 -16 296 296',
  square: '-16 -16 296 296',
  close: '10 -16 250 250',
  cutout: '-16 -16 296 296',
}

/** Everything any frame shows. */
const ALL = 'x="-16" y="-16" width="296" height="296"'

export const viewBox = (frame: Frame) => VIEW[frame]

/** How much bigger the head is than it is drawn, about the chin, and how far it tilts, in degrees about the neck. */
export const GROW = 1.06
export const TILT = -4

/** The head is a little bigger than it is drawn, and tilted, so that nobody looks like a passport photo. */
const head = (inner: string) =>
  inner && `<g transform="rotate(${TILT} 132 200) translate(132 196) scale(${GROW}) translate(-132 -196)">${inner}</g>`

/**
 * Eyes are bigger than they are drawn too, each about its own middle. The left one comes first in every file.
 * An eyepatch covers it, and its lashes would show around the edge, so it is left out.
 */
function enlarge(eyes: string, brows: string, scope: string, patched: boolean): string {
  const right = eyes.lastIndexOf('<clipPath')
  const scale = 1.13
  const [leftBrow, rightBrow] = [...brows.matchAll(/ d="([^"]+)"/g)].map(([, d]) => d)
  const eye = (markup: string, x: number, brow: string) => {
    const about = (factor: number) => `translate(${x} 113.5) scale(${factor}) translate(${-x} -113.5)`
    // Undo the eye's enlargement for the clip so it follows the actual brow, 1.5 units below it.
    const id = `${scope}-shadow-${x}`
    const clip = `<clipPath id="${id}"><path transform="${about(1 / scale)} translate(0 1.5)" d="${belowBrow(brow)}"/></clipPath>`
    const clipped = markup.replace(/(<path fill="var\(--eyeshadow,[^>]+)\/>/, `$1 clip-path="url(#${id})"/>`)
    return `${clip}<g transform="${about(scale)}">${clipped}</g>`
  }
  const left = patched ? '' : eye(eyes.slice(0, right), 108, leftBrow)
  return left + eye(eyes.slice(right), 156, rightBrow)
}

/** Hair is drawn in two parts, behind the head and in front of it. */
const split = (hair: string) => (hair.includes('<!--head-->') ? hair.split('<!--head-->') : ['', hair])

/** Hung from the ear lobe, so they go over hair. Other ear details sit behind the ear. */
const earrings: ReadonlySet<string> = new Set(['studs', 'hoops'])
const onEars: ReadonlySet<string> = new Set(catalog.earDetails.map(([id]) => id))

/**
 * The person, without a background. Colors are left as CSS variables.
 *
 * Choices that don't go together are sorted out here, not by changing the avatar, so they
 * come back when they fit again. Pass a pose to show something other than their expression,
 * such as a moment on the way to it.
 */
export function figure(parts: Parts, scope: string, pose: Pose = poses[parts.expression as Expression]): string {
  const get = (category: string, id: string) => piece(category, id, scope)

  const hair = get('hair', parts.hair)
  // Stubble is too sparse to run into hair, or to change the color of lips.
  const thick = parts.beard !== 'stubble'
  const [behind, front] = split(hair)
  const beard = front.includes('<!--beard-->')
    ? get('beard', parts.beard)
        .replaceAll('<!--face-->', `<use href="#${scope}-face-shape"/>`)
        .replace(/var\(--(beard|moustache)(Line|Thin)?,/g, thick && catalog.meetsBeard.has(parts.hair) ? 'var(--$1Deep$2,' : '$&')
    : ''
  const bareMouth = bendMouth(get('mouth', parts.mouth), pose, scope)
  const [underMouth, overMouth] = beard.includes('<!--mouth-->') ? beard.split('<!--mouth-->') : [beard, '']
  // Only a moustache goes over the mouth. It has a line around it, so the lip below it needn't keep clear of it.
  const mouth = overMouth
    ? bareMouth.replaceAll('var(--lip,', 'var(--moustacheLip,')
    : beard && thick
      ? bareMouth.replace(/var\(--lip(Dark)?,/g, 'var(--beardedLip$1,')
      : bareMouth
  const frames = parts.glasses !== NONE && parts.glasses !== 'eyepatch'
  const glasses = get('glasses', parts.glasses)
  const brows = bendBrows(get('brows', parts.brows), pose, frames ? catalog.glassesTop : Infinity, catalog.browCeilings.get(parts.hair))
  const narrow = parts.eyes === 'narrow'
  const eyes = bendEyes(makeUp(get('eyes', parts.eyes), parts.liner, narrow), pose, narrow)
  // Small enough to stay inside the rim. A hijab hangs over the clothes, so there is none to draw.
  const graphic =
    parts.clothes === 'graphic-shirt' && parts.hair !== 'hijab' && hasArt('graphic', parts.graphic)
      ? `<g transform="translate(132 240) scale(.88) translate(-132 -240)">${get('graphic', parts.graphic)}</g>`
      : ''
  // Always in the same order, because they're a choice of which, and codes don't say who picked what first.
  const details = [...catalog.skinDetails, ...catalog.earDetails]
    .map(([id]) => id)
    .filter((id) => parts.details.includes(id) && !(onEars.has(id) && catalog.hidesEars.has(parts.hair)))

  return [
    head(behind),
    get('base', 'body'),
    get('clothes', parts.clothes),
    graphic,
    head(
      [
        catalog.coversEars.has(parts.hair) ? '' : get('base', 'ears'),
        get('face', parts.face),
        ...details.filter((id) => !earrings.has(id)).map((id) => get('details', id)),
        underMouth,
        mouth,
        bendMoustache(overMouth, pose),
        get('nose', parts.nose),
        enlarge(eyes, brows, scope, parts.glasses === 'eyepatch'),
        brows,
        // An eyepatch's strap goes around the head, under whatever is on it.
        frames ? '' : glasses,
        front.replace('<!--beard-->', '').replace('<!--glasses-->', () => (frames ? glasses : '')),
        ...details.filter((id) => earrings.has(id)).map((id) => {
          const earring = get('details', id)
          const touches = id === 'hoops' ? catalog.meetsHoops : catalog.meetsStuds
          return touches.has(parts.hair) ? earring.replaceAll('var(--metal', 'var(--metalOnHair') : earring
        }),
      ].join(''),
    ),
    // It fits inside the close-up frame.
    pose.bubble ? `<g opacity="${Math.round(pose.bubble * 100) / 100}">${get('base', 'thought')}</g>` : '',
  ].join('')
}

/** Everything about the person that has an outline, in white: their shape. Grow makes it that much bigger all round. */
function silhouette(parts: Parts, scope: string, grow = 0): string {
  const get = (category: string, id: string) => piece(category, id, scope, true)
  const [behind, front] = split(get('hair', parts.hair))
  const moustache = front.includes('<!--beard-->') ? get('beard', parts.beard) : ''
  return [
    head(behind + (catalog.coversEars.has(parts.hair) ? '' : get('base', 'ears')) + get('face', parts.face) + moustache + front),
    get('base', 'body'),
    get('clothes', parts.clothes),
  ]
    .join('')
    .replace(/<!--\w+-->/g, '')
    .replace(/stroke-width="([\d.]+)"/g, (_, width: string) => `stroke-width="${+width + 2 * grow}"`)
}

/**
 * A cut-out goes on whatever page it's pasted on, and on a dark one the ink line and anything black
 * would melt into it. A pale edge just outside the line keeps the person whole there.
 */
export const KEYLINE = 3.5

/**
 * A rim around the bottom of a pop-out, over the clothes, so the circle is whole whatever they
 * wear and whatever page it's on. It narrows to nothing where the head comes out, so as not to cut hair.
 */
const RIM =
  'M12 160A120 120 0 0 0 252 160C252 180 241.7 198 230.7 217A114 114 0 0 1 33.3 217C22.3 198 12 180 12 160Z'

/** The contents of an <svg> showing the person in their frame. */
export function picture(parts: Parts, frame: Frame, scope: string, pose?: Pose): string {
  const background = 'fill="var(--background, #65c9ff)"'
  // A close-up stops at the collar, where the top of a shirt's graphic would look like a stain.
  const worn = frame === 'close' ? { ...parts, graphic: NONE } : parts
  const person = `<g fill="none" fill-rule="evenodd">${figure(worn, scope, pose)}</g>`

  switch (frame) {
    case 'pop':
      // The circle holds the shoulders while the head rises out of the top.
      return (
        `<clipPath id="${scope}-pop"><path d="M12 160a120 120 0 0 0 240 0h28V-16H-16v176z"/></clipPath>` +
        `<circle cx="132" cy="160" r="120" ${background}/>` +
        `<g clip-path="url(#${scope}-pop)">${person}</g>` +
        `<path d="${RIM}" ${background}/>`
      )
    case 'square':
    case 'close':
      return `<rect ${ALL} ${background}/>${person}`
    case 'cutout':
      return `<g fill-rule="evenodd">${silhouette(parts, scope, KEYLINE)}</g>${person}`
  }
}

export function resolveColors({ colors }: Avatar): Record<string, string> {
  const all = { ...colors, beard: colors.beard || colors.hair }
  return { ...all, ...tones(all) }
}

/** Colors as a style attribute, for inline SVG on the page. */
export function colorStyle(avatar: Avatar): string {
  return Object.entries(resolveColors(avatar))
    .map(([name, hex]) => `--${name}:${hex}`)
    .join(';')
}

/**
 * The contents of a self-contained SVG file, with real colors in place of the variables. Pass a pose
 * to catch them on the way to a feeling, and a scope of its own for each copy in one file.
 */
export function paint(avatar: Avatar, scope = 'a', pose?: Pose): string {
  const colors = resolveColors(avatar)
  return picture(avatar.parts, avatar.frame, scope, pose).replace(
    /var\(--(\w+), ?(#\w+)\)/g,
    (_, name: string, fallback: string) => colors[name] ?? fallback,
  )
}

/** The start of an SVG file of a picture this many pixels across. */
export const svgTag = (frame: Frame, size: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${viewBox(frame)}">`

/** A self-contained SVG file, with no variables left in it. */
export function toSvg(avatar: Avatar, size: number): string {
  return `${svgTag(avatar.frame, size)}${paint(avatar)}</svg>`
}

/* ---------- Saving to and loading from a link ---------- */

const single = ['expression', 'hair', 'beard', 'eyes', 'brows', 'mouth', 'face', 'nose', 'glasses', 'liner', 'clothes', 'graphic'] as const
const colorKeys = Object.keys(defaults.colors) as (keyof Colors)[]
const optional: ReadonlySet<string> = new Set(['beard', 'glasses'])

function exists(key: (typeof single)[number], id: string): boolean {
  if (key === 'expression') return catalog.expressions.some(([known]) => known === id)
  if (key === 'liner') return catalog.liners.some(([known]) => known === id)
  return hasArt(key, id) || (id === NONE && optional.has(key))
}

export function encode(avatar: Avatar): string {
  const query = new URLSearchParams()
  for (const key of single) query.set(key, avatar.parts[key])
  if (avatar.parts.details.length) query.set('details', avatar.parts.details.join('.'))
  for (const key of colorKeys) {
    if (avatar.colors[key]) query.set(`${key}Color`, avatar.colors[key].slice(1))
  }
  query.set('frame', avatar.frame)
  return query.toString()
}

/**
 * Links come from anywhere and end up as markup, so nothing is taken on trust: ids must
 * name real artwork or expressions, and colors must be six hex digits. Anything else keeps its default.
 */
export function decode(text: string): Avatar {
  const query = new URLSearchParams(text)
  const avatar = structuredClone(defaults)
  for (const key of single) {
    const id = query.get(key)
    if (id && exists(key, id)) avatar.parts[key] = id
  }
  const details = query.get('details')?.split('.') ?? []
  avatar.parts.details = [...new Set(details)].filter((id) => hasArt('details', id))

  for (const key of colorKeys) {
    const hex = query.get(`${key}Color`)
    if (hex && /^[0-9a-f]{6}$/i.test(hex)) avatar.colors[key] = `#${hex.toLowerCase()}`
  }
  const frame = query.get('frame')
  avatar.frame = catalog.frames.find(([id]) => id === frame)?.[0] ?? defaults.frame
  return avatar
}
