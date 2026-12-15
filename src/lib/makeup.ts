/**
 * Eyeliner and eyeshadow, added to whichever eyes a person has. Lipstick needs no drawing: it is only
 * the color of their lips, worked out in tones.ts, so it already bends with the mouth.
 *
 * Both are made from each eye's own upper lid, a curve from the corner by the nose to the outer one, so
 * bendEyes() moves them exactly as it moves the lid: they close in a wink, widen and narrow with it.
 * They are added after art.ts outlines the artwork, so neither gets an outline or joins the keyline.
 */
import { NONE } from './catalog'

type Point = readonly [x: number, y: number]

const MIDDLE = 132
const LASH = 'var(--lash, #2A2140)'

const f = (n: number) => String(Math.round(n * 100) / 100)
const pointsIn = (d: string): Point[] => [...d.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map(([, x, y]) => [+x, +y])
const curve = ([start, ...rest]: Point[]) => `M${f(start[0])} ${f(start[1])}C${rest.map(([x, y]) => `${f(x)} ${f(y)}`).join(' ')}`

/**
 * How much wider liner makes the lid line at the outer corner, and how far a wing reaches past it.
 * Both in canvas units, before figure() makes eyes bigger.
 */
export const LINERS: Record<string, { wider: number; wing: number }> = {
  tightline: { wider: 1.6, wing: 0 },
  wing: { wider: 2.4, wing: 6 },
}

/**
 * A second lid line, raised more toward the outer corner, so the two together taper. A wing starts at a
 * fixed point by the outer corner and is drawn in relative steps, which bendEyes() leaves alone, so it
 * stays where it is when the eye closes, as a real one does.
 */
function liner(lid: Point[], width: number, style: string): string {
  const { wider, wing } = LINERS[style]
  const raised = lid.map(([x, y], i): Point => [x, y - wider * [0, 0.4, 0.75, 1][i]])
  let out = `<path d="${curve(raised)}" stroke="${LASH}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
  if (wing) {
    const [x, y] = lid[3]
    const side = x < MIDDLE ? -1 : 1
    const rise = (22 * Math.PI) / 180
    const top: Point = [x - side * 2.5, y - wider * 0.9 - width / 2 + 0.3]
    const tip: Point = [x + side * wing * Math.cos(rise), y - width / 2 - wing * Math.sin(rise)]
    const bottom: Point = [x + side * 0.6, y + width / 2 - 0.3]
    out += `<path fill="${LASH}" d="M${f(top[0])} ${f(top[1])}l${f(tip[0] - top[0])} ${f(tip[1] - top[1])}l${f(bottom[0] - tip[0])} ${f(bottom[1] - tip[1])}z"/>`
  }
  return out
}

/** Keep color below the second curve of the posed brow. Cutting out just the brow can
 * leave a speck of shadow above it, especially with Big eyes and Low brows. */
export function belowBrow(brow: string): string {
  const [, , [x, y], [cx, cy], [end, bottom]] = pointsIn(brow)
  const [outside, inside] = x < MIDDLE ? [0, 264] : [264, 0]
  return `M${outside} ${y}H${x}Q${cx} ${cy} ${end} ${bottom}H${inside}V280H${outside}Z`
}

/**
 * Color over the lid, from one corner of the eye to the other: out along a copy of the lid bent higher,
 * and back along the lid itself, so it closes with the eye in a wink and never shows below it.
 */
function shadow([corner, bend, bend2, outer]: Point[], height: number): string {
  const raised: Point[] = [corner, [bend[0], bend[1] - height], [bend2[0], bend2[1] - height], outer]
  return `<path fill="var(--eyeshadow, #C99A3A)" d="${curve(raised)}C${[bend2, bend, corner].map(([x, y]) => `${f(x)} ${f(y)}`).join(' ')}Z"/>`
}

/**
 * Eyes with eyeshadow and liner. Eyeshadow is always drawn, in a color that is none until someone
 * chooses one, because drawing never depends on colors.
 */
export function makeUp(eyes: string, style: string, narrow = false): string {
  const right = eyes.lastIndexOf('<clipPath')
  return [eyes.slice(0, right), eyes.slice(right)]
    .map((eye) => {
      const lid = eye.match(/<path d="(M[^"]+)" stroke="var\(--lash, #2A2140\)" stroke-width="([\d.]+)"[^>]*\/>/)!
      const points = pointsIn(lid[1]).slice(0, 4)
      // Under the white, which is the clipped group, and over the faint crease line drawn before it.
      const shaded = eye.replace('<g clip-path=', () => `${shadow(points, narrow ? 7 : 10)}<g clip-path=`)
      return style === NONE ? shaded : shaded.replace(lid[0], () => lid[0] + liner(points, +lid[2], style))
    })
    .join('')
}
