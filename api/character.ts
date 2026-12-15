/**
 * Characters at an address, feeling something:
 *
 *   /v1/character/<id>/emotion/<feeling>             a still picture
 *   /v1/character/<id>/emotion/<feeling>/animate     moving there from another feeling
 *   /v1/character/<code>/emotion/<feeling>           the same, for someone's short code
 *   /v1/character/seed/<any text>/emotion/<feeling>  the same, for whoever that text makes up
 *   /v1/<any text>.svg?expression=<feeling>          the same again, short, and moving if it has ?from=
 *
 * An id is the character's choices written as a link is, such as `hair=short-pixie&skinColor=ae5d29`. A code, from
 * `code.ts`, is the same choices in about 20 characters. The address holds everything, so nothing is stored. Like any link, an address can end up
 * in caches and logs. POST /v1/avatars keeps someone's choices out of them.
 *
 * Everything here comes from an address and ends up as markup. The id is checked like a request, and
 * anything wrong with it is refused, because a wrong id would quietly draw someone else. Everything else
 * falls back to a default, because a picture in an <img> can't show an error.
 */
import { paint, svgTag, type Avatar, type Frame } from '../src/lib/avatar'
import * as catalog from '../src/lib/catalog'
import { NONE, type Expression } from '../src/lib/catalog'
import { isCode, MARK, readCode } from '../src/lib/code'
import { between, poses, type Pose } from '../src/lib/expressions'
import { seeded } from '../src/lib/shuffle'
import { animate } from './animate'
import { feeling } from './feelings'
import { readAvatar, writeAvatar, type Problem } from './options'

export const CHARACTER = '/v1/character/'
/** One name, and nothing else in the path that could be mistaken for another address. */
const SHORT = /^\/v1\/([^/]+)\.svg$/
export const isPicture = (pathname: string) => pathname.startsWith(CHARACTER) || SHORT.test(pathname)

/** How a picture is drawn, from the address's query. Each has a default, used for anything that isn't valid. */
export const DEFAULTS = { strength: 1, frame: 'close' as Frame, size: 256, duration: 0.6, loop: false }

/** Seconds. A face in a picture that has just appeared holds still a moment, so the move is seen. */
const DELAY = 0.5
/** How long a loop rests at each end. */
const REST = 1.2
/** Frames in a move, besides the first. Between them, everything moves evenly. */
const STEPS = 12

/** Starts slowly and ends slowly, as a face does. */
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

/**
 * How far inside the move its ends are drawn. Some things are left out entirely at zero, such as the
 * inside of a closed mouth, and every frame must have the same elements to move between. This is far too
 * small to see: drawings round to hundredths.
 */
const EDGE = 1e-6

/* ---------- Ids ---------- */

/** Everything about a character but how they feel and how they're framed, which the address says. */
export function writeId(avatar: Avatar): string {
  const id = new URLSearchParams()
  for (const [key, value] of Object.entries(writeAvatar(avatar))) {
    if (key === 'expression' || key === 'frame') continue
    if (key === 'details') id.set(key, (value as string[]).join('.') || NONE)
    else id.set(key, value as string)
  }
  return id.toString()
}

type Read = { avatar: Avatar } | { problems: Problem[] }

/**
 * The character an id or a code names. Anything an id leaves out is made up from the id itself, so the same
 * id is always the same character, until the artwork changes. Ids that `writeId` writes leave nothing out.
 */
export function readId(id: string): Read {
  if (isCode(id)) {
    const read = readCode(id)
    return 'avatar' in read ? read : { problems: [{ option: 'code', message: read.problem }] }
  }
  // Without a prototype, so that "__proto__" is just another option that doesn't exist.
  const wanted: Record<string, unknown> = Object.create(null)
  const problems: Problem[] = []
  for (const [option, value] of new URLSearchParams(id)) {
    if (option in wanted) problems.push({ option, message: 'Must be given only once' })
    else if (option === 'expression') problems.push({ option, message: 'Give the feeling after /emotion/ instead' })
    else if (option === 'frame') problems.push({ option, message: 'Give the frame as ?frame= instead' })
    else wanted[option] = option === 'details' ? (value === NONE ? [] : value.split('.')) : value
  }
  const result = readAvatar(wanted, seeded(id))
  if ('problems' in result) problems.push(...result.problems)
  return problems.length ? { problems } : result
}

/** Whoever a text makes up. Any text will do, except a code, which means somebody already. */
export function readSeed(seed: string): Read {
  if (!isCode(seed)) return readAvatar({}, seeded(seed))
  return { problems: [{ option: 'seed', message: `This is a code, or starts with ${MARK} like one. Use it where a character's id goes instead` }] }
}

/* ---------- Addresses ---------- */

export interface Look {
  feeling: Expression
  /** From 0, neutral, to 1, the feeling as it is. A move keeps it from start to end. */
  strength: number
  /** Where an animated picture starts. */
  from: Expression
  animated: boolean
  loop: boolean
  /** Seconds. */
  duration: number
  frame: Frame
  size: number
  /** Whether every word for a feeling was one we know. */
  known: boolean
}

/** Percent-decoded, or as it is if it can't be. */
function decoded(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/** A number from the query, kept within bounds, or the default if it isn't a number at all. */
function numberIn(query: URLSearchParams, name: string, fallback: number, min: number, max: number, places: number): number {
  const text = query.get(name)?.trim()
  const n = text ? Number(text) : NaN
  if (!Number.isFinite(n)) return fallback
  const scale = 10 ** places
  return Math.round(Math.min(max, Math.max(min, n)) * scale) / scale
}

function readLook(word: string, animated: boolean, query: URLSearchParams): Look {
  const to = feeling(word)
  const from = feeling(query.get('from') ?? 'neutral')
  const loop = query.get('loop')
  return {
    feeling: to.id,
    strength: numberIn(query, 'strength', DEFAULTS.strength, 0, 1, 3),
    from: animated ? from.id : 'neutral',
    animated,
    loop: animated && loop !== null && !['0', 'false', 'no'].includes(loop.toLowerCase()),
    duration: numberIn(query, 'duration', DEFAULTS.duration, 0.1, 10, 2),
    frame: catalog.frames.find(([id]) => id === query.get('frame'))?.[0] ?? DEFAULTS.frame,
    size: numberIn(query, 'size', DEFAULTS.size, 16, 2048, 0),
    known: to.known && (!animated || from.known),
  }
}

/** The address that always gives this picture: with a full id, feeling ids and only what isn't a default. */
export function addressOf(avatar: Avatar, look: Look): string {
  const query = new URLSearchParams()
  if (look.strength !== DEFAULTS.strength) query.set('strength', String(look.strength))
  if (look.animated && look.from !== 'neutral') query.set('from', look.from)
  if (look.loop) query.set('loop', '')
  if (look.animated && look.duration !== DEFAULTS.duration) query.set('duration', String(look.duration))
  if (look.frame !== DEFAULTS.frame) query.set('frame', look.frame)
  if (look.size !== DEFAULTS.size) query.set('size', String(look.size))
  const end = look.animated ? '/animate' : ''
  const rest = query.toString().replace(/=(?=&|$)/g, '')
  return `${CHARACTER}${writeId(avatar)}/emotion/${look.feeling}${end}${rest ? `?${rest}` : ''}`
}

/* ---------- Pictures ---------- */

/** The face at this strength of a feeling. At full strength, exactly the expression. */
const poseFor = (feeling: Expression, strength: number): Pose =>
  strength === 1 ? poses[feeling] : between(poses.neutral, poses[feeling], strength)

/** The SVG file of a still or moving picture. */
export function draw(character: Avatar, look: Look): string {
  const avatar: Avatar = { ...character, parts: { ...character.parts, expression: look.feeling }, frame: look.frame }
  const end = poseFor(look.feeling, look.strength)
  if (!look.animated) return `${svgTag(look.frame, look.size)}${paint(avatar, 'a', end)}</svg>`

  // Strength holds through a move, so turning a feeling down turns down the next one too.
  const start = poseFor(look.from, look.strength)
  const frames = Array.from({ length: STEPS + 1 }, (_, i) =>
    paint(avatar, 'a', between(start, end, Math.min(1 - EDGE, Math.max(EDGE, ease(i / STEPS))))),
  )
  const moving = animate(frames, { delay: look.loop ? 0 : DELAY, duration: look.duration, loop: look.loop, rest: REST })
  // For anyone who asks their computer for less motion, the end of it, holding still.
  return (
    svgTag(look.frame, look.size) +
    '<style>.still{display:none}@media (prefers-reduced-motion:reduce){.moving{display:none}.still{display:inline}}</style>' +
    `<g class="moving">${moving}</g><g class="still">${paint(avatar, 'b', end)}</g></svg>`
  )
}

export interface Drawn {
  svg: string
  look: Look
  /** The address that always gives this picture. */
  address: string
}

/**
 * The picture at a character's address, nothing if no picture could be there, or what's wrong
 * with its id.
 */
export function drawAddress(url: URL): Drawn | { problems: Problem[] } | undefined {
  const short = url.pathname.match(SHORT)
  if (short) {
    const query = url.searchParams
    return drawn(readSeed(decoded(short[1])), query.get('expression') ?? 'neutral', query.has('from'), query)
  }
  let segments = url.pathname.slice(CHARACTER.length).split('/')
  const bySeed = segments[0] === 'seed'
  if (bySeed) segments = segments.slice(1)
  const [name, ...rest] = segments
  if (!name) return undefined
  const word = rest.length ? rest[1] : 'neutral'
  const animated = rest.length === 3 && rest[2] === 'animate'
  if (rest.length && (rest[0] !== 'emotion' || (rest.length !== 2 && !animated))) return undefined

  // An id has its own way of escaping things. A code has nothing to escape, but some programs escape its ~ anyway.
  const id = isCode(decoded(name)) ? decoded(name) : name
  return drawn(bySeed ? readSeed(decoded(name)) : readId(id), decoded(word), animated, url.searchParams)
}

function drawn(character: Read, word: string, animated: boolean, query: URLSearchParams): Drawn | { problems: Problem[] } {
  if ('problems' in character) return character
  const look = readLook(word, animated, query)
  return { svg: draw(character.avatar, look), look, address: addressOf(character.avatar, look) }
}
