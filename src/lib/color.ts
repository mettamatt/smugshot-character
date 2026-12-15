/** Color math. Hex colors are #rrggbb; comparisons use OKLab, where distance matches what eyes see. */

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const join = (rgb: number[]) => '#' + rgb.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')

/** The brightest channel, from 0 to 1. */
export const value = (hex: string) => Math.max(...channels(hex)) / 255
export const tint = (hex: string, r: number, g: number, b: number) => join(channels(hex).map((v, i) => v * [r, g, b][i]))
export const mix = (from: string, to: string, amount: number) => join(channels(from).map((v, i) => v + (channels(to)[i] - v) * amount))

type Lab = [lightness: number, a: number, b: number]

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const fromLinear = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)

export function oklab(hex: string): Lab {
  const [r, g, b] = channels(hex).map((v) => toLinear(v / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function toHex([lightness, a, b]: Lab): string {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
  return join(rgb.map((v) => fromLinear(clamp(v, 0, 1)) * 255))
}

/** How different two colors look. Below about 0.1, shapes that touch run together. */
export function distance(one: string, other: string): number {
  const [x, y] = [oklab(one), oklab(other)]
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])
}

/** How different a color looks from whichever of these is most like it. */
export const room = (hex: string, others: readonly string[]) => Math.min(...others.map((other) => distance(hex, other)))

/** The first of these that stands out from everything it touches, or the nearest there is to one. */
export function firstClear(options: readonly string[], others: readonly string[], gap: number): string {
  return (
    options.find((hex) => room(hex, others) >= gap) ??
    options.reduce((best, hex) => (room(hex, others) > room(best, others) ? hex : best))
  )
}

/**
 * The color itself if it stands out from its neighbor, or else the same hue, just darker or
 * lighter enough to. Close calls go darker, which looks more natural for hair on dark skin.
 * Where it can't get there, it is returned as it was.
 */
export function apart(hex: string, neighbor: string, gap: number, darker = defaultDarker(hex, neighbor, gap)): string {
  if (distance(hex, neighbor) >= gap) return hex
  const [lightness, a, b] = oklab(hex)
  // Small steps, because very dark and very light colors lose some of their hue on the way back to hex.
  for (let step = 0.01; step < 1; step += 0.01) {
    const moved = toHex([clamp(lightness + (darker ? -step : step), 0, 1), a, b])
    if (distance(moved, neighbor) >= gap) return moved
  }
  return hex
}

function defaultDarker(hex: string, neighbor: string, gap: number): boolean {
  const from = oklab(neighbor)[0]
  return oklab(hex)[0] < from + 0.04 ? from - gap > 0.05 : from + gap > 0.97
}

/** The least darker or lighter a color can be and still stand out from several others at once. Ties go darker. */
export function nudge(hex: string, others: readonly (readonly [hex: string, gap: number])[]): string {
  const [lightness, a, b] = oklab(hex)
  for (let step = 0; step < 1; step += 0.01) {
    for (const shift of [-step, step]) {
      const moved = step ? toHex([clamp(lightness + shift, 0, 1), a, b]) : hex
      if (others.every(([other, gap]) => distance(moved, other) >= gap)) return moved
    }
  }
  return hex
}

/** The same color in shadow. Pale colors get warmer, where darkening alone would turn blonde hair gray. */
export function shade(hex: string, amount: number): string {
  const [lightness, a, b] = oklab(hex)
  const warmth = 0.8 + clamp(lightness - 0.55, 0, 0.3)
  return toHex([lightness * (1 - amount), a * warmth, b * warmth])
}

/** What blonde hair gets more like as it darkens. */
const HONEY = '#a87433'

/**
 * Hair kept apart from what it touches. Darkening blonde hair makes it look like dust, so it
 * gets lighter instead, or a deeper gold when that takes less.
 */
export function hairApart(hex: string, others: readonly (readonly [hex: string, gap: number])[]): string {
  const clear = (color: string) => others.every(([other, gap]) => distance(color, other) >= gap)
  if (clear(hex)) return hex
  const [lightness, a, b] = oklab(hex)
  if (lightness > 0.7 && b > 0.03 && b > 2 * Math.abs(a)) {
    for (let step = 0.005; step < 0.25; step += 0.005) {
      const lighter = toHex([Math.min(0.97, lightness + step), a, b])
      if (clear(lighter)) return lighter
      const deeper = mix(hex, HONEY, 4 * step)
      if (clear(deeper)) return deeper
    }
  }
  return others.length > 1 ? nudge(hex, others) : apart(hex, ...others[0])
}
