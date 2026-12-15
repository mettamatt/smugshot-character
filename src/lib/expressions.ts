/**
 * Expressions bend a person's own eyes, brows and mouth, so they still look like themselves.
 *
 * Each one is only numbers, so a face can move smoothly from one to another. They work because
 * pieces of a kind are all drawn the same way, with points in the same order. The tests check that.
 */
import type { Expression } from './catalog'

/** How far things move, on the same canvas as the artwork. Down is positive. */
export interface Pose {
  /** Takes out the mouth's own curve: 0 keeps it and 1 makes it straight. */
  level: number
  corners: number
  /** How many times as wide. */
  width: number
  /** Raises the right side of the mouth and lowers the left. */
  tilt: number
  /** How far the lips part: the upper one up, and the lower one down. */
  lift: number
  drop: number
  /** 0 leaves the corners of the mouth sharp. 1 makes an open mouth an oval. */
  round: number
  /** How much of an open mouth these fill, from 0 to 1. */
  teeth: number
  tongue: number

  /** The middle of each lid. The corners of the eye stay put. */
  upper: number
  upperIn: number
  upperOut: number
  lower: number
  /** How much of the pose is Side-eye, including on the way to another expression. */
  sideEye: number
  gazeX: number
  gazeY: number
  /**
   * Closes the right eye, from 0 to 1, by bringing its upper lid down onto the lower one. Right,
   * because an eyepatch covers the left.
   */
  wink: number
  /** Closes both eyes, from 0 to 1, the way a wink closes one. Something that moves sets it, not an expression. */
  blink: number

  /** How much a thought bubble shows, from 0 to 1. Looking up without one reads as rolling your eyes. */
  bubble: number

  /** "In" is the end by the nose. */
  browIn: number
  browMid: number
  browOut: number
  /** Added to the right brow only. */
  browRight: number
  /** How strongly the lines between the brows show, from 0 to 1. */
  frown: number
}

const rest: Pose = {
  level: 0, corners: 0, width: 1, tilt: 0, lift: 0, drop: 0, round: 0, teeth: 0, tongue: 0,
  upper: 0, upperIn: 0, upperOut: 0, lower: 0, gazeX: 0, gazeY: 0, wink: 0, blink: 0,
  sideEye: 0,
  browIn: 0, browMid: 0, browOut: 0, browRight: 0, frown: 0, bubble: 0,
}

export const poses: Record<Expression, Pose> = {
  neutral: rest,
  // Well past the slight curve many mouths are drawn with, or it looks like neutral.
  smile: { ...rest, corners: -5, width: 1.14, lower: -2.4, browMid: -1.5 },
  happy: { ...rest, corners: -4, width: 1.12, lift: 0.5, drop: 5, round: 0.3, teeth: 1, lower: -2.4, browMid: -1.5 },
  laughing: {
    ...rest, corners: -4, width: 1.15, lift: 2, drop: 12, round: 0.5, teeth: 0.4, tongue: 0.45,
    upper: 1.5, lower: -5, browIn: -2, browMid: -4, browOut: -2,
  },
  // One corner up and the other level, which is where corners and tilt cancel out.
  smirk: {
    ...rest, level: 0.7, corners: -3.2, width: 1.05, tilt: 4.4,
    upper: 0.6, lower: -1.6, gazeX: -1.5, browIn: 0.8, browRight: -6.5,
  },
  // The winking cheek lifts its own lid further in bendEyes.
  wink: {
    ...rest, level: 0.6, corners: -3, width: 1.04, tilt: 3,
    lower: -1.6, wink: 1, browIn: -1, browMid: -1.5, browOut: -1, browRight: 5.5,
  },
  // Heavy lids, a flat mouth and a slightly raised brow. Heavy lids alone look sleepy.
  unimpressed: {
    ...rest, level: 1, corners: 1.6, width: 0.8, tilt: 1.5,
    upper: 3.4, lower: -0.5, gazeX: -1, browIn: 1.5, browMid: 1.5, browOut: 1.5, browRight: -2.5,
  },
  'side-eye': { ...rest, level: 1, corners: 1, width: 0.85, gazeX: 5, upper: 2.2, lower: -1, sideEye: 1, browIn: 1, browRight: -3 },
  // Wide eyes keep it from looking like laughing, and the smile from looking like surprised.
  omg: {
    ...rest, corners: -3.5, width: 1.05, lift: 3, drop: 12, round: 0.65, teeth: 0.4, tongue: 0.35,
    upper: -3.8, lower: 1, browIn: -6, browMid: -8.5, browOut: -5.5,
  },
  // Open eyes under brows raised in the middle, and a small tight frown. Drooping lids read as sleepy,
  // and a wide frown as angry, at chat size.
  sad: {
    ...rest, level: 1, corners: 6.5, width: 0.75,
    upper: -0.5, upperIn: -1, upperOut: 1.5, lower: -1.5, gazeY: 1.5, browIn: -8, browMid: -2.5, browOut: 3,
  },
  worried: {
    ...rest, level: 1, corners: 4, width: 1, lift: 2.5, drop: 3, round: 0.4, teeth: 1,
    upper: -2, lower: 0.5, browIn: -6, browMid: -3, browOut: 0,
  },
  // A flat, tight mouth. Turned down, it reads as sad when small.
  angry: {
    ...rest, level: 1, corners: -0.5, width: 1.12,
    upper: 0.2, upperIn: 5.5, browIn: 6.5, browMid: 0.5, browOut: -6, frown: 1,
  },
  surprised: {
    ...rest, level: 1, corners: 3, width: 0.7, lift: 4, drop: 11, round: 1, teeth: 0.2,
    upper: -3, lower: 1.5, browIn: -6, browMid: -8, browOut: -5,
  },
  skeptical: {
    ...rest, level: 0.6, corners: 1, width: 0.8, tilt: 3,
    gazeX: 4, gazeY: -2.4, browIn: -2, browMid: -3, browOut: -1, browRight: -5,
  },
  // Looking up at the bubble.
  thinking: {
    ...rest, level: 1, corners: 1.5, width: 0.72, tilt: -1.5,
    upper: -1.5, gazeX: 3, gazeY: -4.5, browIn: -3, browMid: -3, browOut: -1.5, browRight: -2, bubble: 1,
  },
}

/** A moment on the way from one pose to another, `t` of the way there, from 0 to 1. Every number moves evenly. */
export function between(from: Pose, to: Pose, t: number): Pose {
  return Object.fromEntries(Object.entries(to).map(([key, end]) => [key, from[key as keyof Pose] + (end - from[key as keyof Pose]) * t])) as unknown as Pose
}

/* ---------- Paths ---------- */

type Point = readonly [x: number, y: number]

/** The middle of the face. */
const MIDDLE = 132
/** As low as a lip can go and stay on the smallest chin. */
const CHIN = 180.5
const PAIR = /(-?[\d.]+)[ ,](-?[\d.]+)/g

const round = (n: number) => Math.round(n * 100) / 100 || 0
const pair = ([x, y]: Point) => `${round(x)} ${round(y)}`
const pointsIn = (d: string): Point[] => [...d.matchAll(PAIR)].map(([, x, y]) => [+x, +y])
const pathsIn = (markup: string) => [...markup.matchAll(/ d="([^"]+)"/g)].map(([, d]) => d)

/** `end` is the end of the curve that a handle shapes. Other points are ends themselves. */
type Move = (point: Point, index: number, end?: Point) => Point

/** Replaces each point of a path. Lowercase commands follow whatever comes before them. */
function movePoints(d: string, move: Move): string {
  let index = 0
  let last: Point
  return d.replace(/([MLCQ])([^A-Za-z]+)/g, (_, command: string, numbers: string) => {
    const points = pointsIn(numbers)
    const ends = command === 'C' ? [last, points[2]] : []
    last = points[points.length - 1]
    return command + points.map((point, i) => pair(move(point, index++, ends[i]))).join(' ')
  })
}

const movePaths = (markup: string, move: (d: string) => string) =>
  markup.replace(/ d="([^"]+)"/g, (_, d: string) => ` d="${move(d)}"`)

/* ---------- Bending ---------- */

export function bendEyes(markup: string, pose: Pose, narrow = false): string {
  const { upperIn, upperOut, gazeX, gazeY, wink, blink } = pose
  // On Narrow eyes keep enough white to see the sideways glance. Reduce only Side-eye's
  // share of the motion by a quarter, before closing the lids for a blink or wink.
  const ease = narrow ? pose.sideEye / 4 : 0
  const upper = pose.upper - ease * poses['side-eye'].upper
  const lowerAtRest = pose.lower - ease * poses['side-eye'].lower
  const onRight = (points: Point[]) => points[0][0] > MIDDLE
  // The white of each eye, from its corner by the nose: corner, upper lid, corner, lower lid.
  const whites = pathsIn(markup).map(pointsIn).filter((points) => points.length === 7)
  const lids = movePaths(markup, (d) => {
    const points = pointsIn(d)
    const fromNose = (i: number) => Math.abs(points[i][0] - MIDDLE)
    const right = onRight(points)
    const white = whites.find((own) => onRight(own) === right)
    // A wink squeezes the eye into an arch. Both lids have to meet on that same curve.
    const lower = lowerAtRest - (right ? wink * 6.6 : 0)
    const shut = right ? Math.max(wink, blink) : blink
    return movePoints(d, ([x, y], i) => {
      // Every lid is a curve from one corner of the eye to the other: corner, bend, bend, corner.
      const step = i % 3
      if (step === 0) return [x, y]
      const [[x1, y1], [x2, y2]] = [points[i - step], points[i - step + 3]]
      const outward = fromNose(i - step) < fromNose(i - step + 3)
      // Lower lids run back toward the nose and sag. A curve back that bends up, such as the lower edge of
      // eyeshadow, runs along an upper lid, and moves with it.
      const above = y < y1 + ((y2 - y1) * (x - x1)) / (x2 - x1)
      if (!outward && !above) return [x, y + lower]
      // Which bend of the upper lid this is, counted from the nose.
      const bend = outward ? step : 3 - step
      const open = y + upper + (bend === 1 ? upperIn : upperOut)
      if (!shut || !white) return [x, open]
      // The white runs out along the upper lid and back along the lower, so each bend meets the one across from it.
      const [fromX, fromY] = white[bend]
      const [toX, toY] = white[6 - bend]
      return [x + (toX - fromX) * shut, open + (toY + lower - fromY - (open - y)) * shut]
    })
  })
  return lids.replace(/cx="([\d.]+)" cy="([\d.]+)"/g, (_, x, y) => `cx="${round(+x + gazeX)}" cy="${round(+y + gazeY)}"`)
}

/** The highest point of a brow, whose top edge is its first curve. */
function browTop(d: string): number {
  const [start, bend, end] = pointsIn(d).map(([, y]) => y)
  return Math.min(start, end, (start + 2 * bend + end) / 4)
}

/** More than the edge of any hair or hat goes up and down over the brows, so one put under it can't show anywhere. */
const UNEVEN = 8

const browBottom = (d: string) => Math.max(...pointsIn(d).map(([, y]) => y))

/**
 * Brows rise no higher than the ceiling, such as bangs, and sink no lower than the floor, the top of a
 * pair of glasses, so as not to be hidden. Where there's no room between the two, they go all the way
 * under the hair, because a sliver of brow between a hat and a frame looks like a mistake.
 */
export function bendBrows(markup: string, pose: Pose, floor = Infinity, ceiling = -Infinity): string {
  const { browIn, browMid, browOut, browRight, frown } = pose
  const shifts = [browIn, browMid, browOut, browMid, browIn, browIn, browIn]
  const bend = (d: string) => {
    const right = pointsIn(d)[0][0] > MIDDLE ? browRight : 0
    return movePoints(d, ([x, y], i) => [x, y + shifts[i] + right])
  }
  // Both shift by the same amount, so that one still looks higher than the other.
  const most = (amount: (d: string) => number) => Math.max(0, ...pathsIn(markup).map(amount))
  // Above the floor at rest, and moving from there, so that raised brows still look raised.
  const rest = most((d) => browBottom(d) - floor)
  let up = rest + most((d) => browBottom(bend(d)) - rest - floor)
  let down = most((d) => Math.min(ceiling, browTop(d)) - (browTop(bend(d)) - up))
  if (pathsIn(markup).some((d) => browBottom(bend(d)) - up + down > floor + 0.01)) {
    up = most((d) => browBottom(bend(d)) - ceiling + UNEVEN)
    down = 0
  }
  const brows = movePaths(markup, (d) => movePoints(bend(d), ([x, y]) => [x, y - up + down]))
  if (!frown) return brows
  return (
    brows +
    `<path stroke="var(--skinLine, #8E533A)" stroke-width="1.6" stroke-linecap="round" stroke-opacity="${frown}" d="M128.5 ${95 - up + down}l1 7M135.5 ${95 - up + down}l-1 7"/>`
  )
}

/** Mouths are an upper lip, a lower lip, and the line between them, which parts to open the mouth. */
export function bendMouth(markup: string, pose: Pose, scope: string): string {
  const [line, d] = markup.match(/<path stroke="var\(--lipLine,[^>]* d="([^"]+)"\/>/)!
  const [[left, cornerY], , , [, middleY]] = pointsIn(d)
  const half = MIDDLE - left
  /**
   * `part` is how far this goes with the lower lip, or if negative, the upper one. As a mouth gets
   * rounder, lips grow a little wider than the opening, from a corner at `reach` to go around it.
   */
  const at = (part: number, reach = half, grow = 1): Move => ([x, y], _, end) => {
    const across = (from: number, by: number) => (from - MIDDLE) / by
    const n = across(x, half)
    const own = across(x, reach)
    const curve = (pose.corners + pose.level * (middleY - cornerY)) * n * n

    const atCorner = end && Math.abs(across(end[0], reach)) > 0.5
    // Handles by the middle keep up with it, or the lip would come to a point there.
    const follow = end && !atCorner ? end[0] : x
    const sharp = Math.max(0, 1 - across(follow, half) ** 2)
    // On an oval, curves leave the corner straight up or down, and run level past the middle.
    const oval = atCorner ? 0.55 : Math.sqrt(Math.max(0, 1 - across(follow, reach) ** 2))
    const spread = !end ? own : Math.sign(own) * (atCorner ? 1 : Math.sqrt(Math.abs(own)))

    const blend = (from: number, to: number) => from + (to - from) * pose.round
    return [MIDDLE + blend(n, spread * grow) * half * pose.width, y + curve - pose.tilt * n + part * blend(sharp, oval)]
  }
  const { lift, teeth, tongue } = pose
  const lowest = Math.max(...pathsIn(markup).flatMap(pointsIn).map(([, y]) => y))
  const drop = Math.min(pose.drop, CHIN - lowest)
  /** The line between the lips, some way from the upper one at 0 to the lower one at 1. */
  const edge = (amount: number) => movePoints(d, at(amount * (lift + drop) - lift))
  const backAlong = (amount: number) => {
    const back = pointsIn(edge(amount)).reverse().map(pair)
    return `L${back[0]}C${back.slice(1, 4).join(' ')}C${back.slice(4).join(' ')}Z`
  }
  const opening = (amount: number) => edge(0) + backAlong(amount)
  const open = lift + drop > 0

  const upperLip = (lip: string) => {
    const moved = movePoints(lip, at(-lift, half, 1.12))
    // Its own lower edge would leave a gap.
    return open ? moved.split('L')[0] + backAlong(0) : moved
  }
  const lowerLip = (lip: string) => {
    const moved = movePoints(lip, at(drop, MIDDLE - pointsIn(lip)[0][0], 1.12))
    if (!open) return moved
    // Its own upper edge, the first two curves, would too.
    const corner = pointsIn(moved)[6]
    return `${edge(1)}L${pair(corner)}C${moved.split('C').slice(3).join('C')}`
  }
  const withLips = markup
    .replace(/(--lipDark,[^>]*) d="([^"]+)"/, (_, start: string, lip: string) => `${start} d="${upperLip(lip)}"`)
    .replace(/(--lip,[^>]*) d="([^"]+)"/, (_, start: string, lip: string) => `${start} d="${lowerLip(lip)}"`)
  if (!open) return withLips.replace(d, edge(0))

  const id = `${scope}-mouth-inside`
  const height = tongue * (lift + drop)
  const inside = [
    `<clipPath id="${id}"><path d="${opening(1)}"/></clipPath>`,
    `<g clip-path="url(#${id})">`,
    `<path fill="var(--mouth, #3B1216)" d="${opening(1)}"/>`,
    tongue && `<ellipse cx="${MIDDLE}" cy="${round(middleY + drop)}" rx="${round(half * pose.width * 0.6)}" ry="${round(height)}" fill="var(--tongue, #C8565A)"/>`,
    teeth && `<path fill="#fffaf5" d="${opening(teeth)}"/>`,
    '</g>',
    `<path stroke="var(--lipLine, #2A2140)" stroke-width="2" stroke-linejoin="round" d="${opening(1)}"/>`,
  ]
    .filter(Boolean)
    .join('')
  return withLips.replace(line, () => inside)
}

/** A moustache goes with the mouth, and speaks for it when it hides it. */
export function bendMoustache(markup: string, { corners, tilt, lift }: Pose): string {
  // All of it bends as one, so the hairs drawn on it stay where they are on it.
  const half = Math.max(...pathsIn(markup).flatMap((d) => pointsIn(d).map(([x]) => Math.abs(x - MIDDLE))))
  return movePaths(markup, (d) =>
    movePoints(d, ([x, y]) => {
      const n = (x - MIDDLE) / half
      return [x, y + 1.4 * corners * n * n - tilt * n - 0.4 * lift]
    }),
  )
}
