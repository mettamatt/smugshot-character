import { describe, expect, it } from 'vitest'
import { FINE, hasArt, LINE, piece, THIN } from './art'
import { decode, defaults, encode, figure, GROW, KEYLINE, resolveColors, TILT, toSvg, viewBox, type Avatar, type Parts } from './avatar'
import * as catalog from './catalog'
import { NONE, type Choice } from './catalog'
import { distance, mix, oklab } from './color'
import { attitudes, CLEAR, shuffle } from './shuffle'
import { bendBrows, bendEyes, bendMoustache, bendMouth, between, poses } from './expressions'
import { makeUp } from './makeup'
import { blurredWire, GAP, INK } from './tones'

const lists: Record<string, readonly Choice[]> = {
  hair: catalog.hairGroups.flatMap((group) => [...group.choices] as Choice[]),
  beard: catalog.beards,
  eyes: catalog.eyes,
  brows: catalog.brows,
  mouth: catalog.mouths,
  face: catalog.faces,
  nose: catalog.noses,
  glasses: catalog.glasses,
  clothes: catalog.clothes,
  graphic: catalog.graphics,
  details: [...catalog.skinDetails, ...catalog.earDetails],
}

/** An affine transform, as in SVG's matrix(a b c d e f). */
type Matrix = number[]

const multiply = ([a, b, c, d, e, f]: Matrix, [A, B, C, D, E, F]: Matrix): Matrix => [
  a * A + c * B,
  b * A + d * B,
  a * C + c * D,
  b * C + d * D,
  a * E + c * F + e,
  b * E + d * F + f,
]

function rotation(degrees: number, x = 0, y = 0): Matrix {
  const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)]
  return multiply(multiply([1, 0, 0, 1, x, y], [cos, sin, -sin, cos, 0, 0]), [1, 0, 0, 1, -x, -y])
}

function transform(text = ''): Matrix {
  let matrix = [1, 0, 0, 1, 0, 0]
  for (const [, name, args] of text.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const n = args.split(/[\s,]+/).filter(Boolean).map(Number)
    const step = {
      translate: () => [1, 0, 0, 1, n[0], n[1] ?? 0],
      scale: () => [n[0], 0, 0, n[1] ?? n[0], 0, 0],
      rotate: () => rotation(n[0], n[1], n[2]),
      matrix: () => n,
    }[name]
    if (!step) throw new Error(`No ${name} transform yet`)
    matrix = multiply(matrix, step())
  }
  return matrix
}

/** Points along a path, close enough together to tell how far it reaches. */
function along(d: string): number[][] {
  const points: number[][] = []
  let at = 0
  const skip = () => {
    const next = d.slice(at).search(/[^\s,]/)
    return (at = next < 0 ? d.length : at + next)
  }
  const number = () => {
    skip()
    const [text] = d.slice(at).match(/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i)!
    at += text.length
    return +text
  }
  // Arc flags are one digit each, and may be written with nothing between them.
  const flag = () => (skip(), +d[at++])
  let [x, y, startX, startY] = [0, 0, 0, 0]
  let command = ''
  // The last control point, which S and T mirror.
  let [lastX, lastY] = [0, 0]
  const curve = (controls: number[][], to: number[]) => {
    const all = [[x, y], ...controls, to]
    for (let i = 1; i <= 12; i++) {
      const t = i / 12
      // De Casteljau: blend neighbors until one point is left.
      let row = all
      while (row.length > 1) row = row.slice(1).map((p, j) => [row[j][0] + (p[0] - row[j][0]) * t, row[j][1] + (p[1] - row[j][1]) * t])
      points.push(row[0])
    }
    ;[lastX, lastY] = controls.at(-1)!
    ;[x, y] = to
  }
  const mirrored = (curves: string) => (curves.includes(previous.toUpperCase()) ? [2 * x - lastX, 2 * y - lastY] : [x, y])
  let previous = ''
  while (skip() < d.length) {
    if (/[a-z]/i.test(d[at])) command = d[at++]
    const relative = command === command.toLowerCase()
    const point = () => [number() + (relative ? x : 0), number() + (relative ? y : 0)]
    switch (command.toUpperCase()) {
      case 'M':
        ;[x, y] = [startX, startY] = point()
        command = relative ? 'l' : 'L'
        break
      case 'L':
        ;[x, y] = point()
        break
      case 'H':
        x = number() + (relative ? x : 0)
        break
      case 'V':
        y = number() + (relative ? y : 0)
        break
      case 'C':
        curve([point(), point()], point())
        break
      case 'S':
        curve([mirrored('CS'), point()], point())
        break
      case 'Q':
        curve([point()], point())
        break
      case 'T':
        curve([mirrored('QT')], point())
        break
      case 'A': {
        // The arc's center, by SVG's implementation notes (F.6.5), then points around it.
        let [rx, ry] = [Math.abs(number()), Math.abs(number())]
        const angle = (number() * Math.PI) / 180
        const [large, sweep] = [flag(), flag()]
        const [toX, toY] = point()
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
        const [dx, dy] = [(x - toX) / 2, (y - toY) / 2]
        const [x1, y1] = [cos * dx + sin * dy, -sin * dx + cos * dy]
        const scale = Math.max(1, Math.sqrt((x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)))
        ;[rx, ry] = [rx * scale, ry * scale]
        const square = (rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1) / (rx * rx * y1 * y1 + ry * ry * x1 * x1)
        const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, square))
        const [cx1, cy1] = [(k * rx * y1) / ry, (-k * ry * x1) / rx]
        const [cx, cy] = [cos * cx1 - sin * cy1 + (x + toX) / 2, sin * cx1 + cos * cy1 + (y + toY) / 2]
        const start = Math.atan2((y1 - cy1) / ry, (x1 - cx1) / rx)
        let turn = Math.atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx) - start
        if (sweep && turn < 0) turn += 2 * Math.PI
        if (!sweep && turn > 0) turn -= 2 * Math.PI
        for (let i = 1; i <= 24; i++) {
          const a = start + (turn * i) / 24
          const [ex, ey] = [rx * Math.cos(a), ry * Math.sin(a)]
          points.push([cos * ex - sin * ey + cx, sin * ex + cos * ey + cy])
        }
        ;[x, y] = [toX, toY]
        break
      }
      case 'Z':
        ;[x, y] = [startX, startY]
        break
      default:
        throw new Error(`No ${command} in paths yet`)
    }
    previous = command
    points.push([x, y])
  }
  return points
}

const attributes = (text: string) => Object.fromEntries([...text.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]))

/** Points around a shape, before any transform. */
function around(tag: string, a: Record<string, string>): number[][] {
  const n = (name: string) => +(a[name] ?? 0)
  const ring = (rx: number, ry: number) =>
    Array.from({ length: 48 }, (_, i) => [n('cx') + rx * Math.cos((i * Math.PI) / 24), n('cy') + ry * Math.sin((i * Math.PI) / 24)])
  if (tag === 'path') return along(a.d)
  if (tag === 'circle') return ring(n('r'), n('r'))
  if (tag === 'ellipse') return ring(n('rx'), n('ry'))
  if (tag === 'rect') return [[n('x'), n('y')], [n('x') + n('width'), n('y') + n('height')]]
  if (tag === 'polygon') return a.points.trim().split(/[\s,]+/).map(Number).flatMap((v, i, all) => (i % 2 ? [] : [[v, all[i + 1]]]))
  throw new Error(`No ${tag} yet`)
}

/**
 * How high each shape of a silhouette reaches, where its line ends, once placed by a matrix.
 * The silhouette's shapes may only point at the full piece's, which has the ids.
 */
function outline(full: string, silhouette: string, placed: Matrix): number[] {
  const stack = [{ matrix: placed, width: 0 }]
  const reach: number[] = []
  for (const [, closing, tag, text, selfClosing] of silhouette.matchAll(/<(\/?)(\w+)((?:[^>"]|"[^"]*")*?)(\/?)>/g)) {
    if (closing) {
      stack.pop()
      continue
    }
    const a = attributes(text)
    const { matrix, width } = stack.at(-1)!
    const here = { matrix: multiply(matrix, transform(a.transform)), width: +(a['stroke-width'] ?? width) }
    if (tag === 'g') {
      if (!selfClosing) stack.push(here)
      continue
    }
    const [, shape, own] =
      tag === 'use' ? full.match(new RegExp(`<(\\w+)((?:[^>"]|"[^"]*")*\\bid="${a.href.slice(1)}"(?:[^>"]|"[^"]*")*)>`))! : [, tag, text]
    const [, b, , d, , f] = here.matrix
    for (const [x, y] of around(shape, attributes(own))) reach.push(b * x + d * y + f - here.width / 2)
  }
  return reach
}

const withPart = (category: string, id: string): Avatar => ({
  ...defaults,
  parts: {
    ...defaults.parts,
    ...(category === 'graphic' ? { clothes: 'graphic-shirt' } : {}),
    [category]: category === 'details' ? [id] : id,
  } as Parts,
})

/** Colors that may be fixed. Add one only if it shows up on anything it might touch. */
const FIXED = new Set([
  ...['#17100e', '#2a1410', '#f9f1e9', '#fffaf5'], // eyes and teeth
  ...['#e6e6e6', '#f2f2f2', '#f4f4f4'], // collars, buttons and fur
  ...['#42bc53', '#5dd362', '#ed8824', '#f7d30c', '#fdb599', '#ff7398'], // flowers
  ...['#3d4a54', '#8fa3b0'], // the hearing aid
  ...['#2f383b'], // white shades
  ...['#f0476a'], // blush
])

describe('artwork', () => {
  it('has a menu entry for every file, and a file for every menu entry', () => {
    const files = Object.keys(import.meta.glob('../art/*/*.svg'))
      .map((path) => path.split('/').slice(-2).join('/').replace('.svg', ''))
      .filter((path) => !path.startsWith('base/'))
    const listed = Object.entries(lists).flatMap(([category, choices]) =>
      choices.filter(([id]) => id !== NONE).map(([id]) => `${category}/${id}`),
    )
    expect(listed.sort()).toEqual(files.sort())
  })

  // Editors strip comments, which would silently lose a layer.
  it.each(lists.hair.map(([id]) => id))('%s keeps its glasses and, unless it covers the chin, its beard', (id) => {
    const bare = withPart('hair', id).parts
    const draw = (parts: Partial<Parts>) => figure({ ...bare, ...parts }, 'a')
    expect(draw({ glasses: 'round' })).toContain(piece('glasses', 'round', 'a'))
    expect(draw({ beard: 'beard-full' }).includes('a-beard-')).toBe(id !== 'hijab')
  })

  it.each(lists.beard.map(([id]) => id))('%s leaves one mouth, under a moustache but over a beard', (beard) => {
    /** Lips change color in a beard, but not shape. */
    const mouth = piece('mouth', 'full', 'a').match(/<path stroke.*?>/)![0]
    const moustache = piece('beard', beard, 'a').split('<!--mouth-->')[1]
    for (const hair of ['short-flat', 'hijab']) {
      const drawn = figure({ ...defaults.parts, mouth: 'full', hair, beard }, 'a')
      expect(drawn.split(mouth)).toHaveLength(2)
      if (moustache && hair !== 'hijab') expect(drawn.indexOf(moustache)).toBeGreaterThan(drawn.indexOf(mouth))
    }
    expect(Boolean(moustache)).toBe(beard.startsWith('moustache'))
  })

  it.each(lists.hair.map(([id]) => id))('%s goes under earrings, or covers them', (hair) => {
    for (const [id, touches] of [['hoops', catalog.meetsHoops], ['studs', catalog.meetsStuds]] as const) {
      const drawn = figure({ ...defaults.parts, hair, details: [id] }, 'a')
      if (catalog.hidesEars.has(hair)) {
        expect(drawn).not.toContain('var(--metal')
        continue
      }
      // The last thing on the head, with a different metal only where hair reaches it.
      expect(drawn.includes('var(--metalOnHair,')).toBe(touches.has(hair))
      expect(drawn.replaceAll('--metalOnHair', '--metal').endsWith(`${piece('details', id, 'a')}</g>`)).toBe(true)
    }
  })

  it('only lists real hair as having something special about it', () => {
    const { hidesEars, coversEars, meetsBeard, meetsStuds, meetsHoops, wearsFabric, hidesHair, onClothes } = catalog
    for (const id of [hidesEars, coversEars, meetsBeard, meetsStuds, meetsHoops, wearsFabric, hidesHair, onClothes].flatMap((ids) => [...ids])) expect(hasArt('hair', id), id).toBe(true)
  })

  it.each(lists.hair.map(([id]) => id))('%s can be colored by what it is made of', (id) => {
    const drawn = piece('hair', id, 'a')
    expect(/--(hat|hatDark|band),/.test(drawn)).toBe(catalog.wearsFabric.has(id))
    expect(/--hair,/.test(drawn)).toBe(!catalog.hidesHair.has(id) && id !== 'no-hair')
  })

  // The back of the hair is darker, and would look like a stray edge if any of it showed above the front.
  it.each(lists.hair.map(([id]) => id))('%s keeps the dark back of the hair below the crown', (id) => {
    const art = piece('hair', id, 'a')
    const back = art.includes('<!--head-->') ? art.split('<!--head-->')[0] : ''
    for (const [, d] of back.matchAll(/fill="var\(--hairDark,[^>]* d="M[\d.]+ ([\d.]+)/g)) expect(+d).toBeGreaterThanOrEqual(id.includes('bangs') ? 20 : 40)
  })

  // A nose is only lines and shade, which a moustache would show through.
  it.each(lists.nose.map(([id]) => id))('a %s nose has skin under its tip', (id) => {
    expect(piece('nose', id, 'a').trim()).toMatch(/^<path fill="var\(--skin,/)
  })

  it.each(lists.hair.map(([id]) => id))('%s has no ears poking through if it covers them', (id) => {
    expect(figure({ ...defaults.parts, hair: id }, 'a').includes(piece('base', 'ears', 'a'))).toBe(!catalog.coversEars.has(id))
  })

  const cases = Object.entries(lists).flatMap(([category, list]) => list.map(([id]) => [category, id] as const))
  it.each(cases)(
    '%s/%s exports with unique ids, no dangling references and no variables',
    (category, id) => {
      const svg = toSvg(withPart(category, id), 100)
      const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1])
      const refs = [...svg.matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g)].map((m) => m[1] ?? m[2])
      expect(new Set(ids).size).toBe(ids.length)
      for (const ref of refs) expect(ids).toContain(ref)
      expect(svg).not.toContain('var(')
      expect(svg).not.toContain('<!--')
      expect(svg).not.toContain('data-line')
    },
  )

  // A color that isn't a variable can't be kept apart from whatever skin or clothes it lands on.
  it.each(cases)('%s/%s has no fixed colors but known ones', (category, id) => {
    const { parts } = withPart(category, id)
    const colors = figure(parts, 'a').replace(/var\([^)]*\)/g, '').match(/#[0-9a-f]{3,6}(?=")/gi) ?? []
    const fixed = new Set(colors.map((hex) => hex.toLowerCase()).filter((hex) => !/^#(0{3}|0{6}|f{3}|f{6})$/.test(hex)))
    expect([...fixed].filter((hex) => !FIXED.has(hex))).toEqual([])
  })

  it('puts an eyepatch under hair and hats, so its strap does not cross them', () => {
    const patch = piece('glasses', 'eyepatch', 'a')
    for (const [hair] of lists.hair) {
      const front = piece('hair', hair, 'a').split('<!--head-->').at(-1)!.replace('<!--beard-->', '').replace('<!--glasses-->', '')
      const layers = figure({ ...defaults.parts, hair, beard: NONE, glasses: 'eyepatch' }, 'a').split(patch)
      expect(layers, hair).toHaveLength(2)
      expect(layers[1], hair).toContain(front)
    }
  })

  // A misspelled name would quietly keep the artwork's own color, whatever the person chose.
  it('colors artwork only with colors that are worked out', () => {
    const known = new Set(Object.keys(resolveColors(defaults)))
    const pieces = [...Object.entries(lists).flatMap(([category, list]) => list.map(([id]) => [category, id])), ...['body', 'ears', 'thought'].map((id) => ['base', id])]
    for (const [category, id] of pieces) {
      for (const [, name] of piece(category, id, 'a').matchAll(/var\(--(\w+),/g)) expect(known, `${category}/${id}`).toContain(name)
    }
  })

  // tones.ts keeps these colors apart from skin as they are. Drawn see-through, the skin under them
  // pulls them back toward it: a short beard at 82% once vanished on dark skin of the same lightness.
  it('draws hair, beards and brows solid, so they keep the room they are given from skin', () => {
    const keptApart = /fill="var\(--(hair|hairThin|beard|beardThin|beardDeep|beardDeepThin|moustache|moustacheDeep|brow),/
    const pieces = [...Object.entries(lists).flatMap(([category, list]) => list.map(([id]) => [category, id])), ...['body', 'ears', 'thought'].map((id) => ['base', id])]
    for (const [category, id] of pieces) {
      const open: string[] = []
      for (const [, close, attributes, selfClosing] of piece(category, id, 'a').matchAll(/<(\/?)[\w:]+([^>]*?)(\/?)>/g)) {
        if (close) open.pop()
        else {
          if (keptApart.test(attributes)) expect([...open, attributes].join(' '), `${category}/${id}`).not.toMatch(/(^|\s)(fill-)?opacity=/)
          if (!selfClosing) open.push(attributes)
        }
      }
    }
  })

  // Pictures are outlined by drawing each shape again underneath, a little bigger, in ink.
  const outlined = ['base', 'face', 'hair', 'clothes'].flatMap((category) =>
    category === 'base' ? [['base', 'body'], ['base', 'ears']] : lists[category].map(([id]) => [category, id]),
  )
  it.each(outlined)('%s/%s has a line around it, and a shape for its keyline', (category, id) => {
    const [drawn, shape] = [piece(category, id, 'a'), piece(category, id, 'a', true)]
    const lines = drawn.split('<g fill="var(--ink, #2A2140)"').length - 1
    // Thinning hair fades into the scalp, so it has no edge to draw.
    expect(lines).toBeGreaterThanOrEqual(id === 'no-hair' || id === 'short-balding' ? 0 : 1)
    // The same shapes in white, and nothing else, so that a cut-out's keyline follows exactly the person.
    expect(shape.split('<g fill="#fff"').length - 1).toBe(lines)
    expect(shape).not.toMatch(/var\(|url\(|\bid=/)
    expect(shape.match(/fill="[^"]*"/g)?.every((fill) => fill === 'fill="#fff"') ?? true).toBe(true)
  })

  it('leaves the line off whatever is see-through, clipped or a line already', () => {
    for (const [category, id] of outlined) {
      const drawn = piece(category, id, 'a')
      for (const [inked] of drawn.matchAll(/<g fill="var\(--ink, #2A2140\)"[^>]*>.*?<\/g>/g)) expect(inked, id).not.toMatch(/opacity|clip-path|mask=|filter=/)
    }
    // Eyes, brows, noses and mouths are lines themselves.
    for (const category of ['eyes', 'brows', 'nose', 'mouth']) for (const [id] of lists[category]) expect(piece(category, id, 'a')).not.toContain('--ink')
  })

  // Glasses are drawn to fit the eyes as they are drawn, and brows rise above them, so the frames never cover brows.
  const frames = lists.glasses.map(([id]) => id).filter((id) => id !== NONE && id !== 'eyepatch')
  it.each(frames)('%s glasses have a line, and stay below where brows go', (id) => {
    const drawn = piece('glasses', id, 'a')
    expect(drawn).toContain('<g fill="var(--ink, #2A2140)"')
    expect(drawn).not.toMatch(/transform=|filter=/)
    // Every y, control points included, which are never closer to the edge than the curve.
    const ys = [...drawn.matchAll(/ d="([^"]+)"/g)].flatMap(([, d]) =>
      [...d.matchAll(/([MLCV])([^A-Za-z]*)/g)].flatMap(([, command, args]) => {
        const numbers = args.trim().split(/[\s,]+/).map(Number)
        return command === 'V' ? numbers : numbers.filter((_, i) => i % 2)
      }),
    )
    expect(drawn).not.toMatch(/ d="[^"]*[a-zAQST]/)
    expect(Math.min(...ys) - THIN).toBeGreaterThanOrEqual(catalog.glassesTop)
  })

  // The curls below the ears need to clear the jaw and its ink, even on the widest face.
  it('leaves hair showing on both sides of the jaw under the flower crown', () => {
    const back = piece('hair', 'long-flower-crown', 'a').split('<!--head-->')[0]
    const curls = along(back.match(/fill="var\(--hair,[^>]* d="([^"]+)"/)![1])
    for (const [face] of lists.face) {
      const jaw = along(piece('face', face, 'a').match(/id="a-face-shape" d="([^"]+)"/)![1])
      for (const side of [-1, 1]) {
        const reach = (points: number[][]) =>
          Math.max(...points.filter(([, y]) => y >= 155 && y <= 165).map(([x]) => side * (x - 132)))
        expect(reach(curls) - reach(jaw), face).toBeGreaterThan(2 * LINE)
      }
    }
  })

  // A full ink line each side would make thin frames as heavy as the others.
  it.each(['thin-frames', 'thin-round', 'half-rim'])('%s glasses are thin, with only a fine edge', (id) => {
    const drawn = piece('glasses', id, 'a')
    expect(drawn).toContain(`stroke-width="${2 * FINE}"`)
    expect(drawn).not.toContain(`stroke-width="${2 * THIN}"`)
    expect(drawn).toContain('var(--frameMetal,')
  })

  // Shade is where skin turns from the light, not a shape. With a line, the shadow under the chin was a choker.
  it('draws no line around shade on skin', () => {
    for (const [category, id] of [...outlined, ...lists.beard.map(([id]) => ['beard', id])]) {
      expect(piece(category, id, 'a'), id).not.toMatch(/<\/g><\w+ fill="var\(--skinShade,/)
    }
  })

  // Hair with a back and a front is one head of hair. A line around the front drew a hood inside an afro.
  it.each([...catalog.coversEars].filter((id) => !catalog.hidesEars.has(id)))('%s has a line around all of it, and none inside', (id) => {
    const [behind, front] = piece('hair', id, 'a').split('<!--head-->')
    expect(behind).toContain('<g fill="var(--ink, #2A2140)"')
    for (const [inked] of front.matchAll(/<g fill="var\(--ink, #2A2140\)"[^>]*>.*?<\/g><\w+ [^>]*>/g)) expect(inked).not.toContain('var(--hair,')
  })

  // Eyes are made bigger than they are drawn, so a cheek line that starts level with them runs into their corners.
  it.each(lists.beard.map(([id]) => id).filter((id) => piece('beard', id, 'a').includes('id="a-beard-edge"')))('the line around %s starts below the eyes', (id) => {
    const [, top] = piece('beard', id, 'a').match(/id="a-beard-edge" d="M[\d.]+ ([\d.]+)/)!
    expect(+top).toBeGreaterThanOrEqual(113.5 + 6)
  })

  // Hair, hats and beards are drawn to fit one head. A face shape may change the jaw, never the skull.
  it.each(lists.face.map(([id]) => id))('the %s face keeps the head\'s skull, so hair and hats fit it', (id) => {
    const d = piece('face', id, 'a').match(/id="a-face-shape" d="([^"]+)"/)![1]
    expect(d.startsWith('M76 92A56 56 0 0 1 188 92C188 106 ')).toBe(true)
    expect(d.endsWith(' 76 106 76 92Z')).toBe(true)
    // The ends of its curves, which the curves pass through, stay between the ears and above the collar.
    const ends = [...d.matchAll(/C(?:[\d.]+ [\d.]+ ){2}([\d.]+) ([\d.]+)/g)].map(([, x, y]) => [+x, +y])
    for (const [x, y] of ends) {
      expect(x).toBeGreaterThanOrEqual(75)
      expect(x).toBeLessThanOrEqual(189)
      expect(y).toBeLessThanOrEqual(196)
    }
  })

  // Four people with the same hair looked like one person while every eye, brow, mouth and nose was within a
  // few units of the others. The pieces of each kind must stay far enough apart to tell people apart.
  it('offers eyes, brows, mouths and noses far enough apart to tell lookalikes apart', () => {
    const points = (d: string) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [+x, +y])
    const span = (values: number[]) => Math.max(...values) - Math.min(...values)
    const spread = (category: string, size: (art: string) => number) => {
      const sizes = lists[category].map(([id]) => size(piece(category, id, 'a')))
      return Math.max(...sizes) / Math.min(...sizes)
    }
    const path = (art: string, n: number) => [...art.matchAll(/ d="([^"]+)"/g)].at(n)![1]
    // How tall the white of the eye is, how thick a brow is by the nose, how wide a mouth is, and how tall a nose's tip.
    expect(spread('eyes', (art) => span(points(art.match(/fill="#f9f1e9" d="([^"]+)"/)![1]).map(([, y]) => y)))).toBeGreaterThan(2)
    expect(spread('brows', (art) => { const p = points(path(art, 0)); return p[4][1] - p[0][1] })).toBeGreaterThan(3)
    expect(spread('mouth', (art) => span(points(path(art, -1)).map(([x]) => x)))).toBeGreaterThan(1.5)
    expect(spread('nose', (art) => span(points(path(art, 0)).map(([, y]) => y)))).toBeGreaterThan(1.6)
  })

  it.each(lists.eyes.map(([id]) => id))('%s eyes are drawn left one first, so each can be made bigger about its own middle', (id) => {
    const eyes = piece('eyes', id, 'a').split('<clipPath')
    expect(eyes).toHaveLength(3)
    const middles = eyes.slice(1).map((eye) => [...eye.matchAll(/cx="([\d.]+)" cy="([\d.]+)" r="[\d.]+" fill="var\(--eyes,/g)].map(([, x, y]) => [+x, +y]))
    expect(middles.map((irises) => irises.length)).toEqual([1, 1])
    // What they grow about, in avatar.ts.
    for (const [i, x] of [108, 156].entries()) {
      expect(Math.abs(middles[i][0][0] - x)).toBeLessThanOrEqual(1)
      expect(Math.abs(middles[i][0][1] - 113.5)).toBeLessThanOrEqual(1)
    }
  })

  // Both once grew about the right eye's middle, which pushed the left one out toward the ear.
  it.each(lists.eyes.map(([id]) => id))('%s eyes are each made bigger about their own middle', (id) => {
    const irises = (eye: string) => [...eye.matchAll(/cx="([\d.]+)" cy="[\d.]+" r="[\d.]+" fill="var\(--eyes,/g)].map(([, x]) => +x)
    for (const [expression] of catalog.expressions) {
      const [, left, right] = figure({ ...defaults.parts, eyes: id, expression }, 'a').split(/<g transform="translate\(\d+ 113\.5\) scale[^"]*">/)
      expect(irises(left)).toHaveLength(1)
      expect(Math.abs(irises(left)[0] - 108)).toBeLessThan(8)
      expect(irises(right)).toHaveLength(1)
      expect(Math.abs(irises(right)[0] - 156)).toBeLessThan(8)
    }
  })

  it.each(lists.eyes.map(([id]) => id))('%s eyes leave out the one under an eyepatch, so it never shows around the edge', (id) => {
    for (const [expression] of catalog.expressions) {
      const drawn = figure({ ...defaults.parts, eyes: id, glasses: 'eyepatch', expression }, 'a')
      const irises = [...drawn.matchAll(/cx="([\d.]+)" cy="[\d.]+" r="[\d.]+" fill="var\(--eyes,/g)].map(([, x]) => +x)
      expect(irises).toHaveLength(1)
      expect(irises[0]).toBeGreaterThan(132)
    }
  })

  it('leaves room in every frame for tall hair, which reaches above the canvas, and fills it with background', () => {
    for (const [frame] of catalog.frames) {
      const [left, top, width, height] = viewBox(frame).split(' ').map(Number)
      expect(top, frame).toBeLessThanOrEqual(-16)
      expect(width).toBe(height)
      if (frame === 'cutout') continue
      const svg = toSvg({ ...defaults, frame }, 100)
      // A pop-out's background is its circle. The others are filled edge to edge.
      if (frame === 'pop') expect(svg).toContain(`<circle cx="132" cy="160" r="120" fill="${defaults.colors.background}"/>`)
      else {
        const [, x, y, w, h] = svg.match(/<rect x="(-?\d+)" y="(-?\d+)" width="(\d+)" height="(\d+)" fill="#/)!.map(Number)
        expect(x).toBeLessThanOrEqual(left)
        expect(y).toBeLessThanOrEqual(top)
        expect(x + w).toBeGreaterThanOrEqual(left + width)
        expect(y + h).toBeGreaterThanOrEqual(top + height)
      }
    }
  })

  // A cut-out's pale edge was cut off by every frame. site.test.ts keeps the hair picker at least as tall.
  it('keeps the top of every hair and hat inside every frame, line and pale edge included', () => {
    const top = Math.max(...catalog.frames.map(([frame]) => +viewBox(frame).split(' ')[1]))
    const onHead = multiply(rotation(TILT, 132, 200), [GROW, 0, 0, GROW, 132 - 132 * GROW, 196 - 196 * GROW])
    for (const [id] of lists.hair) {
      const reach = Math.min(...outline(piece('hair', id, 'a'), piece('hair', id, 'a', true), onHead))
      expect(reach - KEYLINE, id).toBeGreaterThanOrEqual(top)
    }
  })

  // A wide brim fit the canvas, but not the close-up once the head was enlarged and tilted.
  it('keeps hair and hats inside a close-up, as the head is drawn', () => {
    const [left, , width] = viewBox('close').split(' ').map(Number)
    const turn = (TILT * Math.PI) / 180
    const onHead = ([x, y]: number[]) => {
      const [sx, sy] = [132 + (x - 132) * GROW, 196 + (y - 196) * GROW]
      return 132 + (sx - 132) * Math.cos(turn) - (sy - 200) * Math.sin(turn)
    }
    let checked = 0
    for (const [id] of lists.hair) {
      const drawn = piece('hair', id, 'a')
      if (drawn.includes('transform=')) continue
      // Paths of absolute lines and curves, whose points, control points included, can be read off directly.
      for (const [, d] of drawn.matchAll(/ d="([MLCQZ\d.\s-]+)"/g)) {
        const numbers = d.match(/-?[\d.]+/g)!.map(Number)
        for (let i = 0; i < numbers.length; i += 2) {
          const x = onHead([numbers[i], numbers[i + 1]])
          expect(x - LINE, id).toBeGreaterThanOrEqual(left)
          expect(x + LINE, id).toBeLessThanOrEqual(left + width)
        }
        checked++
      }
    }
    expect(checked).toBeGreaterThan(40)
  })

  it.each(lists.graphic.map(([id]) => id))('shows the %s print in every frame except a close-up', (graphic) => {
    const parts = { ...defaults.parts, clothes: 'graphic-shirt', graphic }
    // Its shapes, since a saved picture has real colors in place of the artwork's variables.
    const [, shape] = piece('graphic', graphic, 'a').match(/ d="([^"]+)"/)!
    for (const [frame] of catalog.frames) expect(toSvg({ ...defaults, parts, frame }, 100).includes(shape), frame).toBe(frame !== 'close')
  })

  it('draws a pale edge around a cut-out, and nowhere else, so it shows on a dark page', () => {
    for (const [frame] of catalog.frames) {
      const svg = toSvg({ ...defaults, frame }, 100)
      const edge = svg.match(/<g fill="#fff" stroke="#fff" stroke-width="([\d.]+)"/)
      expect(Boolean(edge && +edge[1] > 2 * LINE + 4), frame).toBe(frame === 'cutout')
    }
    // It goes under the person.
    const cutout = toSvg({ ...defaults, frame: 'cutout' }, 100)
    expect(cutout.indexOf('stroke="#fff"')).toBeLessThan(cutout.indexOf(defaults.colors.skin))
  })

  it('draws a rim over the clothes in a pop-out, and nowhere else', () => {
    for (const [frame] of catalog.frames) {
      const rim = toSvg({ ...defaults, frame }, 100).endsWith(`fill="${defaults.colors.background}"/></svg>`)
      expect(rim, frame).toBe(frame === 'pop')
    }
  })
})

describe('expressions', () => {
  // Expressions move points by their order, so a piece drawn any other way would come out mangled.
  const shape = (category: string, id: string) =>
    [...piece(category, id, 'a').matchAll(/ d="([^"]+)"/g)].map(([, d]) => d.replace(/[^A-Za-z]/g, ''))
  const [eyes, mouths] = [lists.eyes, lists.mouth].map((list) => list.map(([id]) => id))

  it.each(eyes)('can bend %s eyes', (id) => {
    for (const path of shape('eyes', id)) expect(path).toMatch(/^MC(l|CZ)?$/)
  })
  it.each(lists.brows.map(([id]) => id))('can bend %s brows', (id) => {
    expect(shape('brows', id)).toEqual(['MQQQZ', 'MQQQZ'])
  })
  it.each(mouths)('can bend a %s mouth', (id) => {
    expect(shape('mouth', id)).toEqual(['MCQCLCZ', 'MCCCCZ', 'MCC'])
  })

  // Liner and eyeshadow are copies of the lid, so they must move exactly as it does, however the eye moves.
  it.each(eyes)('move liner and eyeshadow on %s eyes with the lid, and leave a wing where it is', (id) => {
    const points = (d: string) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].slice(0, 4).map(([, x, y]) => [+x, +y])
    const strokes = (markup: string, color: string) => [...markup.matchAll(new RegExp(` d="([^"]+)" stroke="var\\(--${color},`, 'g'))].map(([, d]) => points(d))
    // Eyeshadow runs out along a raised copy of the lid and back along the lid, so its last four points are the lid's, reversed.
    const shades = (markup: string) => [...markup.matchAll(/fill="var\(--eyeshadow, #C99A3A\)" d="([^"]+)"/g)].map(([, d]) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [+x, +y]))
    const wings = (markup: string) => [...markup.matchAll(/fill="var\(--lash, #2A2140\)" d="([^"]+)"/g)].map(([, d]) => d)
    const moved = (from: number[][], to: number[][]) => to.map(([x, y], i) => [x - from[i][0], y - from[i][1]])
    // Points are rounded to hundredths once bent, so two moves can differ by that much.
    const same = (one: number[][], other: number[][]) => one.every((point, i) => point.every((n, j) => Math.abs(n - other[i][j]) <= 0.02))
    for (const style of ['tightline', 'wing']) {
      const made = makeUp(piece('eyes', id, 'a'), style, id === 'narrow')
      // A lid and its liner, then the other eye's.
      const [lids, shadows] = [strokes(made, 'lash'), shades(made)]
      expect(lids).toHaveLength(4)
      expect(shadows).toHaveLength(2)
      const drawn = shades(figure({ ...defaults.parts, eyes: id, liner: style }, 'a', poses.neutral))
      expect(drawn).toEqual(shadows)
      for (const shadow of shadows) expect(shadow[5][1] - shadow[1][1]).toBeCloseTo(id === 'narrow' ? 7 : 10)
      expect(wings(made)).toHaveLength(style === 'wing' ? 2 : 0)
      for (const [expression, pose] of Object.entries(poses)) {
        for (const wink of [0, 1]) {
          const bent = bendEyes(made, { ...pose, wink }, id === 'narrow')
          const [bentLids, bentShadows] = [strokes(bent, 'lash'), shades(bent)]
          for (const eye of [0, 1]) {
            const lid = moved(lids[2 * eye], bentLids[2 * eye])
            expect(same(moved(lids[2 * eye + 1], bentLids[2 * eye + 1]), lid), `${expression} liner`).toBe(true)
            expect(same(moved(shadows[eye].slice(0, 4), bentShadows[eye].slice(0, 4)), lid), `${expression} shadow`).toBe(true)
            // Its lower edge is the lid itself, so no skin shows between the two, and no color below the eye.
            expect(bentShadows[eye].slice(3).reverse(), expression).toEqual(bentLids[2 * eye])
          }
          expect(wings(bent), expression).toEqual(wings(made))
        }
      }
    }
  })

  it('keeps shadow clear of the actual brows, including under bangs, in motion and with one eye patched', () => {
    for (const [hair, glasses] of [['no-hair', NONE], ['long-straight-bangs', 'round'], ['short-flat', 'eyepatch']]) {
      for (const pose of [poses.neutral, poses.angry, between(poses.sad, poses['side-eye'], 0.4)]) {
        const parts = { ...defaults.parts, eyes: 'big', brows: 'low', liner: 'wing', hair, glasses }
        const drawn = figure(parts, 'check', pose)
        const brows = bendBrows(piece('brows', parts.brows, 'check'), pose, glasses === 'round' ? catalog.glassesTop : Infinity, catalog.browCeilings.get(hair))
        const paths = [...brows.matchAll(/ d="([^"]+)"/g)].slice(0, 2).map(([, d]) => d)
        const clips = [...drawn.matchAll(/<clipPath id="(check-shadow-[^"]+)"><path transform="([^"]+)" d="([^"]+)"/g)]
        const visible = glasses === 'eyepatch' ? paths.slice(1) : paths
        expect(clips).toHaveLength(visible.length)
        clips.forEach(([, id, undo, d], i) => {
          const lower = visible[i].split('Q')[2]
          expect(d).toContain(`Q${lower}H`)
          const enlargement = drawn.split(`id="${id}"`)[1].match(/<g transform="([^"]+)"/)![1]
          const combined = multiply(transform(enlargement), transform(undo))
          expect(combined.map((n) => Math.round(n * 100) / 100 || 0)).toEqual([1, 0, 0, 1, 0, 1.5])
          const shadow = drawn.match(/<path fill="var\(--eyeshadow,[^>]+>/g)![i]
          expect(shadow).toContain(`clip-path="url(#${id})"`)
        })
      }
    }
  })

  it('eases only Side-eye on Narrow eyes, including during a transition and blink', () => {
    const side = poses['side-eye']
    const eased = { ...side, upper: side.upper * 0.75, lower: side.lower * 0.75 }
    for (const [expression, pose] of Object.entries(poses)) {
      expect(pose.sideEye).toBe(expression === 'side-eye' ? 1 : 0)
    }
    for (const id of eyes) {
      const parts = { ...defaults.parts, eyes: id, liner: 'wing' }
      for (const t of [0.5, 1]) {
        for (const blink of [0, 0.4, 1]) {
          const pose = { ...between(poses.unimpressed, side, t), blink }
          const expected = { ...between(poses.unimpressed, id === 'narrow' ? eased : side, t), blink, sideEye: 0 }
          expect(figure(parts, 'a', pose)).toBe(figure(parts, 'a', expected))
        }
      }
    }
  })

  it('draw no liner unless it was chosen, and paint eyeshadow only in a chosen color', () => {
    const drawn = figure(defaults.parts, 'a')
    expect(drawn.match(/stroke="var\(--lash,/g)).toHaveLength(2)
    expect(drawn.match(/fill="var\(--eyeshadow,/g)).toHaveLength(2)
    expect(toSvg(defaults, 100)).not.toMatch(/#c99a3a/i)
    expect(resolveColors(defaults)).toMatchObject({ lipstick: 'none', eyeshadow: 'none' })
  })

  it('each look different, on everyone', () => {
    const covered = [{}, { hair: 'long-straight-bangs' }, { beard: 'moustache-thick' }, { glasses: 'sunglasses' }, { hair: 'hijab' }]
    for (const parts of covered) {
      const drawn = catalog.expressions.map(([expression]) => figure({ ...defaults.parts, ...parts, expression }, 'a'))
      expect(new Set(drawn).size).toBe(catalog.expressions.length)
    }
  })

  it('can be caught on the way from any one to any other', () => {
    const parts = { ...defaults.parts, beard: 'moustache-thick', glasses: 'round', hair: 'long-straight-bangs' }
    for (const from of Object.values(poses)) {
      for (const to of Object.values(poses)) {
        expect(figure(parts, 'a', between(from, to, 1e-9))).not.toMatch(/NaN|undefined|Infinity/)
        expect(figure(parts, 'a', between(from, to, 0.5))).not.toMatch(/NaN|undefined|Infinity/)
      }
    }
  })

  it('leave a neutral face exactly as it was drawn', () => {
    for (const id of eyes) expect(bendEyes(piece('eyes', id, 'a'), poses.neutral)).toBe(piece('eyes', id, 'a'))
    for (const [id] of lists.brows) expect(bendBrows(piece('brows', id, 'a'), poses.neutral, Infinity, 95)).toBe(piece('brows', id, 'a'))
    for (const id of mouths) expect(bendMouth(piece('mouth', id, 'a'), poses.neutral, 'a')).toBe(piece('mouth', id, 'a'))
  })

  it.each(eyes)('can wink %s eyes: the right one shuts all the way, and the left one stays as it was', (id) => {
    const paths = (markup: string) => [...markup.matchAll(/ d="([^"]+)"/g)].map(([, d]) => d)
    const points = (d: string) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [+x, +y])
    const drawn = paths(piece('eyes', id, 'a'))
    const winked = paths(bendEyes(piece('eyes', id, 'a'), { ...poses.neutral, wink: 1 }))
    const right = (d: string) => points(d)[0][0] > 132
    expect(winked.filter((d) => !right(d))).toEqual(drawn.filter((d) => !right(d)))
    // Corner, upper lid, corner, lower lid back: each bend of the upper lid lies on one of the lower.
    const white = points(winked.find((d) => right(d) && d.endsWith('Z'))!)
    expect([white[1], white[2]]).toEqual([white[5], white[4]])
  })

  it.each(eyes)('closes both %s eyes for a blink, with a higher cheek only for a wink', (id) => {
    const paths = (markup: string) => [...markup.matchAll(/ d="([^"]+)"/g)].map(([, d]) => d)
    const points = (d: string) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [+x, +y])
    const right = (d: string) => points(d)[0][0] > 132
    const blinked = paths(bendEyes(piece('eyes', id, 'a'), { ...poses.neutral, blink: 1 }))
    const winked = paths(bendEyes(piece('eyes', id, 'a'), { ...poses.neutral, wink: 1 }))
    const shut = (paths: string[]) => points(paths.find((d) => right(d) && d.endsWith('Z'))!)
    const blink = shut(blinked)
    const wink = shut(winked)
    expect([wink[0], wink[3]]).toEqual([blink[0], blink[3]])
    for (const i of [1, 2]) expect(wink[i][1]).toBeLessThan(blink[i][1])
    for (const side of [right, (d: string) => !right(d)]) {
      const white = points(blinked.find((d) => side(d) && d.endsWith('Z'))!)
      expect([white[1], white[2]]).toEqual([white[5], white[4]])
    }
  })

  it('keep a thought bubble inside the close-up frame, and add it only when thinking', () => {
    const [left, top, width, height] = viewBox('close').split(' ').map(Number)
    const bubble = piece('base', 'thought', 'a')
    const stroke = +bubble.match(/stroke-width="([\d.]+)"/)![1] / 2
    expect(stroke).toBe(LINE)
    for (const [, x, y, r] of bubble.matchAll(/cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)) {
      expect(+x - +r - stroke).toBeGreaterThanOrEqual(left)
      expect(+x + +r + stroke).toBeLessThanOrEqual(left + width)
      expect(+y - +r - stroke).toBeGreaterThanOrEqual(top)
      expect(+y + +r + stroke).toBeLessThanOrEqual(top + height)
    }
    for (const [expression] of catalog.expressions) {
      const drawn = figure({ ...defaults.parts, expression }, 'a')
      expect(drawn.includes(bubble), expression).toBe(expression === 'thinking')
    }
  })

  it.each(catalog.expressions.map(([id]) => id))('%s draws on every face, with no new fixed colors', (expression) => {
    for (const [category, id] of [...eyes.map((id) => ['eyes', id]), ...mouths.map((id) => ['mouth', id]), ['beard', 'moustache-thick']]) {
      const { parts } = withPart(category, id)
      const svg = toSvg({ ...defaults, parts: { ...parts, expression } }, 100)
      expect(svg).not.toMatch(/NaN|undefined|Infinity|var\(/)
      const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1])
      expect(new Set(ids).size).toBe(ids.length)
      const colors = figure({ ...parts, expression }, 'a').replace(/var\([^)]*\)/g, '').match(/#[0-9a-f]{3,6}(?=")/gi) ?? []
      expect(colors.filter((hex) => !FIXED.has(hex) && !/^#(0{3}|f{3})$/.test(hex))).toEqual([])
    }
  })

  it.each(eyes)('never cross the lids of %s eyes', (id) => {
    for (const pose of Object.values(poses)) {
      for (const [, outline] of bendEyes(piece('eyes', id, 'a'), pose).matchAll(/ d="(M[^"]*Z)"/g)) {
        const points = [...outline.matchAll(/([\d.]+) ([\d.]+)/g)].map((m) => [+m[1], +m[2]])
        const y = points.map(([, y]) => y)
        // The inner side and outer side of each lid. They only meet in an eye that winks shut.
        const below = pose.wink === 1 && points[0][0] > 132 ? 'toBeLessThanOrEqual' : 'toBeLessThan'
        expect(y[1])[below](y[5])
        expect(y[2])[below](y[4])
      }
    }
  })

  // The silhouette includes the individual curls and leaves out strand lines and the back of the mullet.
  it.each(['short-shaggy', 'short-mullet', 'short-curly-top', 'short-round', 'short-curly'])('%s leaves room for raised brows above glasses', (hair) => {
    const fringe = piece('hair', hair, 'a', true).split('<!--head-->')[1]
    const points = [...fringe.matchAll(/<(path|circle) ([^>]+)>/g)].flatMap(([, tag, attrs]) => around(tag, attributes(attrs)))
    const tips = points.map(([x, y]) => [Math.min(x, 264 - x), y + LINE]).filter(([x]) => x >= 95 && x <= 120)
    // The last curl at either temple can hang lower over the outer end of the brow.
    const start = hair === 'short-curly' ? 100 : 95
    const middle = tips.filter(([x]) => x >= start)
    expect(middle.length).toBeGreaterThan(0)
    expect(Math.max(...tips.map(([, y]) => y))).toBeLessThan(85)
    expect(Math.max(...middle.map(([, y]) => y))).toBeLessThan(80)
    expect(catalog.browCeilings.has(hair)).toBe(false)
  })

  // The ceilings were once typed in without the line around the hair, so it cut through brows.
  it.each([...catalog.browCeilings])('know how far down %s comes', (hair, ceiling) => {
    const art = piece('hair', hair, 'a')
    const lowest = [...art.split('<!--head-->')[1].matchAll(/<g fill="var\(--ink, #2A2140\)"[^>]*stroke-width="([\d.]+)"[^>]*>(.*?)<\/g>/g)].flatMap(([, width, shape]) => {
      const [, id] = shape.match(/href="#([^"]+)"/) ?? []
      const [, d] = (id ? art.match(new RegExp(`id="${id}" d="([^"]+)"`)) : shape.match(/ d="([^"]+)"/)) ?? []
      // Over the middle of either brow, where its top is highest, and low enough to be the edge on the forehead.
      return d && !shape.includes('transform') ? along(d).filter(([x, y]) => x > 104 && x < 160 && y > 76 && y < 100).map(([, y]) => y + +width / 2) : []
    })
    expect(Math.max(...lowest)).toBeLessThanOrEqual(ceiling + 0.2)
    expect(Math.max(...lowest)).toBeGreaterThan(ceiling - 1)
  })

  it.each([...catalog.browCeilings])('keep brows out from under %s', (hair, ceiling) => {
    for (const [brow] of lists.brows) {
      const art = piece('brows', brow, 'a')
      /** The middle of the top edge. */
      const top = (svg: string) => {
        const [start, bend, end] = [...svg.matchAll(/[\d.]+ ([\d.]+)/g)].map((m) => +m[1])
        return (start + 2 * bend + end) / 4
      }
      expect(hasArt('hair', hair)).toBe(true)
      for (const pose of Object.values(poses)) {
        const paths = (svg: string) => svg.match(/M[^"]*Z/g)!.map(top)
        expect(Math.min(...paths(bendBrows(art, pose, Infinity, ceiling)))).toBeGreaterThanOrEqual(Math.min(ceiling, ...paths(art)) - 0.01)
      }
    }
  })

  // A sliver of brow between a frame and a hat looks like a mistake, so they show whole or not at all.
  it.each(lists.brows.map(([id]) => id))('keep %s brows clear of glasses, or all the way under the hair', (brow) => {
    const art = piece('brows', brow, 'a')
    const ys = (svg: string) => svg.match(/M[^"]*Z/g)!.map((d) => [...d.matchAll(/[\d.]+ ([\d.]+)/g)].map((m) => +m[1]))
    /** The middle of the top edge, and the lowest point. */
    const edges = (y: number[]) => [(y[0] + 2 * y[1] + y[2]) / 4, Math.max(...y)]
    const top = (svg: string) => Math.min(...ys(svg).map((y) => edges(y)[0]))
    for (const ceiling of [-Infinity, ...catalog.browCeilings.values()]) {
      for (const [name, pose] of Object.entries(poses)) {
        for (const [upper, lower] of ys(bendBrows(art, pose, catalog.glassesTop, ceiling)).map(edges)) {
          expect(lower, `${name} under ${ceiling}`).toBeLessThanOrEqual(catalog.glassesTop + 0.01)
          if (upper < ceiling - 0.01) expect(lower, `${name} under ${ceiling}`).toBeLessThanOrEqual(ceiling + 0.01)
        }
      }
    }
    // Raised brows still look raised.
    for (const expression of ['surprised', 'omg', 'worried'] as const) {
      expect(top(bendBrows(art, poses[expression], catalog.glassesTop))).toBeLessThan(top(bendBrows(art, poses.neutral, catalog.glassesTop)) - 2)
    }
  })

  it('show the inside of a mouth on every skin', () => {
    for (const [skin] of catalog.skinColors) {
      const { mouth, tongue, lip } = resolveColors({ ...defaults, colors: { ...defaults.colors, skin } })
      expect(distance(mouth, skin), skin).toBeGreaterThanOrEqual(GAP.mouth)
      expect(distance(mouth, lip), skin).toBeGreaterThanOrEqual(GAP.mouth)
      expect(distance(mouth, tongue), skin).toBeGreaterThanOrEqual(GAP.tongue)
      expect(distance('#fffaf5', tongue), skin).toBeGreaterThanOrEqual(GAP.tongue)
    }
  })

  // Hairs drawn on a moustache are shorter than it, and would bend differently if each path bent on its own.
  it('bends every line on a moustache as part of it', () => {
    const ys = (markup: string) => [...markup.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, , y]) => +y)
    for (const [expression, pose] of Object.entries(poses)) {
      // The same point, once on the edge of the moustache and once as a hair on it.
      const edge = ys(bendMoustache(' d="M102 160L110 157L132 150L162 160"', pose))[1]
      const hair = ys(bendMoustache(' d="M102 160L132 150L162 160" d="M110 157L120 155"', pose))[3]
      expect(hair, expression).toBeCloseTo(edge)
    }
  })
})

describe('colors', () => {
  const dressed = (colors: Partial<Avatar['colors']>): Avatar => {
    const avatar = withPart('hair', 'short-flat')
    return { ...avatar, colors: { ...avatar.colors, ...colors } }
  }
  const everyone = catalog.skinColors.flatMap(([skin]) => catalog.hairColors.map(([hair]) => ({ skin, hair })))

  it('keep the lines of a face visible on every skin, in ink wherever ink shows', () => {
    for (const [skin] of catalog.skinColors) {
      const { ink, lash, noseLine, lipLine, lip } = resolveColors({ ...defaults, colors: { ...defaults.colors, skin } })
      expect(ink).toBe(INK)
      const shows = distance(INK, skin) >= GAP.ink
      for (const line of [lash, noseLine, lipLine]) expect(line === INK, skin).toBe(shows)
      expect(distance(lash, skin), skin).toBeGreaterThanOrEqual(GAP.line)
      expect(distance(noseLine, skin), skin).toBeGreaterThanOrEqual(GAP.line)
      expect(Math.max(distance(lipLine, skin), distance(lipLine, lip)), skin).toBeGreaterThanOrEqual(GAP.line)
    }
  })

  it('keep hair, beards, eyebrows and noses visible on every skin', () => {
    const extremes = ['#000000', '#808080', '#ffffff'].map((hex) => ({ skin: hex, hair: hex }))
    for (const { skin, hair } of [...everyone, ...extremes]) {
      const drawn = resolveColors(dressed({ skin, hair }))
      for (const [name, gap] of [['hair', GAP.hair], ['beard', GAP.hair], ['brow', GAP.brow], ['skinLine', GAP.line]] as const) {
        expect(distance(drawn[name], skin), `${name} ${hair} on ${skin}`).toBeGreaterThanOrEqual(gap)
      }
    }
  })

  // Shapes with no line around them need more room. Grays between the swatches and skin darker than
  // any swatch are chosen too: people matching photos by hand picked skin as dark as #33221c.
  it('keep every hair and beard far enough from every skin to show, even with no line around it', () => {
    const grays = ['#1a1a1a', '#2f2f2f', '#3a3634', '#4a4643', '#5a5654', '#6b6764', '#7a7572', '#b0abaa', '#c8c3c2']
    const skins = [...catalog.skinColors.map(([skin]) => skin), '#5c3a2a', '#3a2620', '#33221c', '#2a1b16']
    for (const skin of skins) {
      for (const hair of [...catalog.hairColors.map(([hex]) => hex), ...grays]) {
        const drawn = resolveColors(dressed({ skin, hair }))
        for (const name of ['hair', 'beard', 'beardDeep'] as const) expect(distance(drawn[name], skin), `${name} ${hair} on ${skin}`).toBeGreaterThanOrEqual(GAP.hair)
        for (const [name, own] of [['hairThin', 'hair'], ['beardThin', 'beard'], ['beardDeepThin', 'beardDeep']] as const) {
          // Pale hair on pale skin has no room to get lighter, so it stays the hair's own color, which has.
          const room = drawn[name] === drawn[own] && oklab(drawn[own])[0] > oklab(skin)[0] ? GAP.hair : GAP.bare
          expect(distance(drawn[name], skin), `${name} ${hair} on ${skin}`).toBeGreaterThanOrEqual(room)
        }
      }
    }
  })

  // Blue hair gave blue brows, but people who dye their hair keep their own.
  it('give brows a color they grow in, from natural hair or else brown', () => {
    const grown = (hex: string) => {
      const [, a, b] = oklab(hex)
      const hue = (Math.atan2(b, a) * 180) / Math.PI
      return Math.hypot(a, b) < 0.04 || (hue >= 25 && hue <= 100)
    }
    for (const { skin, hair } of everyone) {
      const { brow } = resolveColors(dressed({ skin, hair }))
      expect(grown(brow), `${brow} under ${hair} on ${skin}`).toBe(true)
    }
    const brows = new Set(catalog.naturalHairColors.map(([hair]) => resolveColors(dressed({ hair })).brow))
    expect(brows.size).toBe(catalog.naturalHairColors.length)
  })

  // Only darkening red takes out everything but red, so red hair gave blood-red brows on dark skin.
  it('never give anyone blood-red brows', () => {
    for (const { skin, hair } of everyone) {
      const { brow } = resolveColors(dressed({ skin, hair }))
      const [, a, b] = oklab(brow)
      expect(Math.hypot(a, b) / oklab(brow)[0], `${brow} under ${hair} on ${skin}`).toBeLessThan(0.36)
    }
  })

  // Lips the color of a beard's, or pink, look like a tongue hanging out below a moustache.
  it('give lips their own color under a moustache, and a beard’s only in a beard', () => {
    const lips = (beard: string) => figure({ ...defaults.parts, hair: 'short-flat', beard }, 'a').match(/--(?:beardedL|moustacheL|l)ip,/g)
    expect(lips('moustache-thick')).toEqual(['--moustacheLip,'])
    expect(lips('beard-full')).toEqual(['--beardedLip,'])
    expect(lips('stubble')).toEqual(['--lip,'])
    const { lip, moustacheLip } = resolveColors({ ...defaults, colors: { ...defaults.colors, lipstick: '#c62a3a' } })
    expect(moustacheLip).toBe(lip)
  })

  it('keep lips and glasses visible on every skin', () => {
    for (const { skin, hair } of everyone) {
      const drawn = resolveColors(dressed({ skin, hair }))
      for (const [name, gap] of [['lip', GAP.lip], ['moustacheLip', GAP.lip], ['frameDark', GAP.frame], ['frameLight', GAP.frame]] as const) {
        expect(distance(drawn[name], skin), `${name} on ${skin}`).toBeGreaterThanOrEqual(gap)
      }
    }
  })

  it('keep dark frames darker than every skin on offer', () => {
    for (const [skin] of catalog.skinColors) {
      const { frameDark } = resolveColors(dressed({ skin }))
      expect(oklab(frameDark)[0], `on ${skin}`).toBeLessThan(oklab(skin)[0])
    }
  })

  it('keep lipstick clear of skin and of an open mouth, and of a beard around it', () => {
    for (const [skin] of catalog.skinColors) {
      for (const [lipstick] of catalog.lipstickColors) {
        for (const [beard] of catalog.naturalHairColors) {
          const drawn = resolveColors({ ...defaults, colors: { ...defaults.colors, skin, beard, lipstick } })
          for (const lip of [drawn.lip, drawn.beardedLip]) {
            expect(distance(lip, skin), `${lipstick} on ${skin}`).toBeGreaterThanOrEqual(GAP.lipstick)
            expect(distance(lip, drawn.mouth), `${lipstick} on ${skin}`).toBeGreaterThanOrEqual(GAP.mouth)
          }
          expect(distance(drawn.beardedLip, drawn.beard), `${lipstick} in ${beard}`).toBeGreaterThanOrEqual(GAP.beardedLip)
        }
      }
    }
  })

  it('keep eyeshadow clear of skin', () => {
    for (const [skin] of catalog.skinColors) {
      for (const [eyeshadow] of catalog.eyeshadowColors) {
        expect(distance(resolveColors({ ...defaults, colors: { ...defaults.colors, skin, eyeshadow } }).eyeshadow, skin), `${eyeshadow} on ${skin}`).toBeGreaterThanOrEqual(GAP.eyeshadow)
      }
    }
  })

  // Someone who picks red should get red, wherever it already shows.
  it('leave makeup the color chosen where it already shows', () => {
    const drawn = resolveColors({ ...defaults, colors: { ...defaults.colors, skin: '#ffe6d5', lipstick: '#c62a3a', eyeshadow: '#4a6fc0' } })
    expect(drawn).toMatchObject({ lip: '#c62a3a', lipstick: '#c62a3a', eyeshadow: '#4a6fc0' })
  })

  it('keeps the clear lower rim visible at its actual opacity, white where it shows', () => {
    const edge = piece('glasses', 'half-rim', 'a').match(/stroke="var\(--lensEdge,[^>]* stroke-opacity="([\d.]+)"/)!
    const opacity = +edge[1]
    expect(opacity).toBe(0.55)
    for (const [skin] of catalog.skinColors) {
      const { lensEdge } = resolveColors(dressed({ skin }))
      expect(distance(mix(skin, lensEdge, opacity), skin), skin).toBeGreaterThanOrEqual(0.07)
      if (distance(mix(skin, '#ffffff', opacity), skin) >= 0.07) expect(lensEdge).toBe('#ffffff')
    }
  })

  // Thin metal frames blur into their ink edge in a chat picture, so it's the blend that must show.
  it('keep thin metal frames visible on every skin, even blurred into their edge', () => {
    for (const [skin] of catalog.skinColors) {
      const { frameMetal } = resolveColors({ ...defaults, colors: { ...defaults.colors, skin } })
      expect(distance(blurredWire(frameMetal), skin), skin).toBeGreaterThanOrEqual(GAP.wire)
      expect(distance(frameMetal, skin), skin).toBeGreaterThanOrEqual(GAP.metal)
    }
  })

  /** These may change more, as they get lighter or more golden instead of grayer. */
  const blondes = ['#d6b370', '#ecdcbf']

  it('keep a beard visible on every skin, and under long hair of the same color', () => {
    for (const { skin, hair } of everyone) {
      const drawn = resolveColors(dressed({ skin, hair }))
      expect(distance(drawn.beardDeep, skin), `${hair} on ${skin}`).toBeGreaterThanOrEqual(GAP.hair)
      expect(distance(drawn.beardDeep, drawn.hair), `${hair} on ${skin}`).toBeGreaterThanOrEqual(GAP.beard)
      // Black hair on dark skin once got a gray beard.
      if (!blondes.includes(hair)) expect(distance(drawn.beardDeep, drawn.beard), `${hair} on ${skin}`).toBeLessThan(2 * GAP.hair)
    }
  })

  it('gives dark moustaches extra contrast where the ink edge fades', () => {
    for (const { skin, hair } of everyone) {
      const drawn = resolveColors(dressed({ skin, hair }))
      for (const [base, fill] of [[drawn.beard, drawn.moustache], [drawn.beardDeep, drawn.moustacheDeep]]) {
        if (['#744631', '#614335', '#462d24'].includes(skin) && oklab(base)[0] < oklab(skin)[0]) {
          expect(distance(fill, skin), `${hair} on ${skin}`).toBeGreaterThanOrEqual(GAP.bare)
          expect(oklab(fill)[0]).toBeLessThan(oklab(skin)[0])
        } else expect(fill).toBe(base)
      }
    }
    for (const beard of ['moustache-thick', 'moustache-curled']) {
      expect(figure({ ...defaults.parts, beard, hair: 'short-flat' }, 'a')).toContain('fill="var(--moustache,')
      expect(figure({ ...defaults.parts, beard, hair: 'long-wavy' }, 'a')).toContain('fill="var(--moustacheDeep,')
    }
  })

  it('keep stubble the color of a beard, even under long hair', () => {
    expect(figure({ ...defaults.parts, hair: 'long-wavy', beard: 'stubble' }, 'a')).not.toMatch(/--beardDeep|--beardedLip/)
  })

  it('keep lips from matching a beard', () => {
    for (const { skin, hair } of everyone) {
      const { beardedLip, beard, beardDeep } = resolveColors(dressed({ skin, hair }))
      expect(distance(beardedLip, beard), `${hair} on ${skin}`).toBeGreaterThanOrEqual(GAP.beardedLip)
      expect(distance(beardedLip, beardDeep), `${hair} on ${skin}`).toBeGreaterThanOrEqual(GAP.beardedLip)
    }
  })

  it('uses the deeper fade only where the temples have no hair-colored taper', () => {
    const shaved = piece('hair', 'long-shaved-sides', 'a')
    const curly = piece('hair', 'short-curly-top', 'a')
    expect(shaved).toContain('stop-color="var(--fadeDeep,')
    expect(curly).toContain('stop-color="var(--fade,')
    expect(curly).toMatch(/<g mask="url\(#a-hair-fade\)">.*?fill="var\(--hair,.*?stroke="var\(--ink,/)
  })

  it('show the hairs in a beard, and clipped sides, on everyone', () => {
    for (const { skin, hair } of everyone) {
      const { beard, beardLine, beardDeep, beardDeepLine, fade, fadeDeep } = resolveColors(dressed({ skin, hair }))
      expect(distance(beard, beardLine), `${hair} on ${skin}`).toBeGreaterThan(0.1)
      expect(distance(beardDeep, beardDeepLine), `${hair} on ${skin}`).toBeGreaterThan(0.1)
      // Anything lighter than the skin would look like glare.
      expect(oklab(fade)[0], `${hair} on ${skin}`).toBeLessThanOrEqual(oklab(skin)[0])
      expect(oklab(fadeDeep)[0], `${hair} on ${skin}`).toBeLessThan(oklab(skin)[0])
      expect(distance(fadeDeep, skin), `${hair} on ${skin}`).toBeGreaterThanOrEqual(0.21)
    }
  })

  it('never turn blonde hair or beards the color of dust', () => {
    const richness = (hex: string) => Math.hypot(...oklab(hex).slice(1))
    for (const [skin] of catalog.skinColors) {
      for (const hair of blondes) {
        const drawn = resolveColors(dressed({ skin, hair }))
        for (const color of [drawn.hair, drawn.beardDeep]) {
          const darker = oklab(hair)[0] - oklab(color)[0]
          if (darker > 0.01) expect(richness(color), `${hair} on ${skin}`).toBeGreaterThan(0.98 * richness(hair))
        }
      }
    }
  })

  it('keep marks on skin, eyepatches and earrings visible', () => {
    for (const [skin] of catalog.skinColors) {
      const { freckle, mark, patch } = resolveColors(dressed({ skin }))
      expect(distance(freckle, skin), skin).toBeGreaterThanOrEqual(GAP.mark)
      expect(distance(mark, skin), skin).toBeGreaterThanOrEqual(2 * GAP.mark)
      expect(distance(patch, skin), skin).toBeGreaterThanOrEqual(GAP.frame)
      for (const [background] of catalog.backgroundColors) {
        expect(distance(resolveColors(dressed({ skin, background })).metal, background), background).toBeGreaterThanOrEqual(GAP.metal)
      }
    }
  })

  it('keeps earrings clear of the hair, skin and background they touch', () => {
    for (const { skin, hair } of everyone) {
      for (const [background] of catalog.backgroundColors) {
        const drawn = resolveColors(dressed({ skin, hair, background }))
        for (const neighbor of [skin, background, drawn.hair]) {
          expect(distance(drawn.metalOnHair, neighbor), `${hair} on ${skin} against ${background}`).toBeGreaterThanOrEqual(GAP.metal)
        }
        if (distance(drawn.metal, drawn.hair) >= GAP.metal) expect(drawn.metalOnHair).toBe(drawn.metal)
      }
    }
  })

  it('never make stubble look like a different skin', () => {
    for (const { skin, hair } of everyone) {
      const { stubble, skinShade } = resolveColors(dressed({ skin, hair }))
      const jaw = mix(skin, stubble, 0.25)
      expect(oklab(jaw)[0], `${hair} on ${skin}`).toBeLessThanOrEqual(oklab(skin)[0])
      // The jaw must still show against the neck.
      expect(distance(jaw, skinShade), `${hair} on ${skin}`).toBeGreaterThan(0.015)
    }
  })

  it('keep the dress shirt under a blazer visible on any skin and clothes', () => {
    for (const [skin] of catalog.skinColors) {
      for (const [clothes] of catalog.fabricColors) {
        const { dress } = resolveColors(dressed({ skin, clothes }))
        expect(distance(dress, clothes), `${clothes} on ${skin}`).toBeGreaterThanOrEqual(GAP.shirt)
        expect(distance(dress, skin), `${clothes} on ${skin}`).toBeGreaterThanOrEqual(GAP.shirt)
      }
    }
  })

  it('keep the tee under a blazer visible on any skin and clothes', () => {
    for (const [skin] of catalog.skinColors) {
      for (const [clothes] of catalog.fabricColors) {
        const { tee } = resolveColors(dressed({ skin, clothes }))
        expect(distance(tee, clothes), `${clothes} on ${skin}`).toBeGreaterThanOrEqual(GAP.tee)
        expect(distance(tee, skin), `${clothes} on ${skin}`).toBeGreaterThanOrEqual(GAP.tee)
      }
    }
  })

  it('leave colors alone that already stand out', () => {
    expect(resolveColors(dressed({ skin: '#ffdbb4', hair: '#2c1b18' })).hair).toBe('#2c1b18')
  })

  it('show what is printed on a shirt of any color', () => {
    for (const [clothes] of catalog.fabricColors) {
      expect(distance(resolveColors(dressed({ clothes })).print, clothes)).toBeGreaterThan(0.15)
    }
  })
})

describe('shuffle', () => {
  /** The same "random" numbers every time, so a failure can be repeated. */
  function seeded(seed: number) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
    }
  }
  const random = seeded(1)
  const people = Array.from({ length: 5000 }, () => shuffle('pop', random))

  it('includes every facial hair style and keeps standalone moustaches rare', () => {
    const styles = people.map(({ parts }) => parts.beard)
    expect(new Set(styles)).toEqual(new Set(catalog.beards.map(([id]) => id)))

    const facialHair = styles.filter((id) => id !== NONE)
    const moustaches = facialHair.filter((id) => id.startsWith('moustache-'))
    expect(moustaches.length / facialHair.length).toBeLessThan(0.1)
  })

  it('only makes faces with attitude, never sad, worried or angry', () => {
    const made = new Set(people.map(({ parts }) => parts.expression))
    expect(made).toEqual(new Set(attitudes))
    for (const feeling of ['neutral', 'sad', 'worried', 'angry']) expect(made.has(feeling), feeling).toBe(false)
  })

  it('never picks colors that run together', () => {
    for (const avatar of people) {
      const { skin, hair, hat, clothes, shirt, background } = resolveColors(avatar)
      const sleeves = avatar.parts.clothes === 'overalls' ? shirt : clothes
      const head = catalog.covered.has(avatar.parts.hair) ? hat : avatar.parts.hair === 'no-hair' ? skin : hair
      for (const [one, other] of [[clothes, skin], [background, skin], [background, clothes], [background, sleeves], [background, head], [hat, skin]]) {
        expect(distance(one, other), encode(avatar)).toBeGreaterThanOrEqual(CLEAR)
      }
    }
  })

  it('never loses long hair against the clothes it lies on', () => {
    for (const avatar of people) {
      const { hair, clothes } = resolveColors(avatar)
      if (catalog.onClothes.has(avatar.parts.hair)) expect(distance(hair, clothes), encode(avatar)).toBeGreaterThanOrEqual(CLEAR)
    }
  })

  it('rules out no one: every hair color turns up on every skin', () => {
    const seen = new Set(people.map(({ colors }) => colors.skin + colors.hair))
    for (const [skin] of catalog.skinColors) for (const [hair] of catalog.naturalHairColors) expect(seen).toContain(skin + hair)
  })

  it('keeps choices already made, and hides none of them', () => {
    const parts = { expression: 'sad', beard: 'beard-full', details: ['hoops'], graphic: 'pizza' }
    const colors = { skin: '#123456', clothes: '#abcdef', hat: '#fedcba', background: '#ffffff' }
    for (let i = 0; i < 2000; i++) {
      const avatar = shuffle('square', random, { parts, colors })
      expect(avatar).toMatchObject({ parts: { ...parts, clothes: 'graphic-shirt' }, colors, frame: 'square' })
      expect(avatar.parts.hair).not.toBe('hijab')
      expect(catalog.hidesEars.has(avatar.parts.hair)).toBe(false)
    }
  })

  it('never puts a hijab over clothes that were asked for, since it would cover them', () => {
    expect(people.some(({ parts }) => parts.hair === 'hijab')).toBe(true)
    for (const given of [{ parts: { clothes: 'hoodie' } }, { parts: { graphic: 'pizza' } }, { colors: { clothes: '#abcdef' } }]) {
      for (let i = 0; i < 1000; i++) expect(shuffle('pop', random, given).parts.hair).not.toBe('hijab')
    }
    // Unless that was asked for too.
    expect(shuffle('pop', random, { parts: { hair: 'hijab', clothes: 'hoodie' } }).parts).toMatchObject({ hair: 'hijab', clothes: 'hoodie' })
  })

  it('picks clothes that stand out from a background already chosen', () => {
    for (const [background] of catalog.backgroundColors) {
      for (let i = 0; i < 100; i++) {
        const { colors } = shuffle('pop', random, { colors: { background } })
        expect(distance(colors.clothes, background)).toBeGreaterThanOrEqual(CLEAR)
      }
    }
  })

  // Makeup is for anyone, so it turns up with any hair, beard or face, and never because of one.
  it('puts makeup on anyone, now and then', () => {
    const wears = ({ parts, colors }: Avatar) => parts.liner !== NONE || colors.lipstick !== '' || colors.eyeshadow !== ''
    const share = people.filter(wears).length / people.length
    expect(share).toBeGreaterThan(0.18)
    expect(share).toBeLessThan(0.32)
    for (const has of [true, false]) expect(people.some((avatar) => wears(avatar) && (avatar.parts.beard !== NONE) === has)).toBe(true)
  })

  it('leaves makeup off when asked to', () => {
    for (let i = 0; i < 500; i++) {
      const { parts, colors } = shuffle('close', random, { parts: { liner: NONE }, colors: { lipstick: '', eyeshadow: '' } })
      expect([parts.liner, colors.lipstick, colors.eyeshadow]).toEqual([NONE, '', ''])
    }
  })

  it('only adds earrings that show', () => {
    for (const { parts } of people) {
      if (catalog.hidesEars.has(parts.hair)) expect(parts.details).not.toContain('hoops')
    }
  })
})

describe('links', () => {
  it('survive a round trip', () => {
    for (let i = 0; i < 300; i++) {
      const avatar = shuffle()
      expect(decode(encode(avatar))).toEqual(avatar)
    }
  })

  it('carry every expression', () => {
    for (const [expression] of catalog.expressions) {
      const avatar = withPart('expression', expression)
      expect(decode(encode(avatar))).toEqual(avatar)
    }
  })

  it('are neutral without an expression, or with one that does not exist', () => {
    for (const link of ['', 'expression=', 'expression=none', 'expression=furious', 'expression=__proto__', 'expression=toString']) {
      expect(decode(link).parts.expression, link).toBe('neutral')
    }
  })

  it('reject face shapes and noses that do not exist', () => {
    const { face, nose } = decode('face=%22%3E%3Cscript%3E&nose=none').parts
    expect({ face, nose }).toEqual({ face: 'oval', nose: 'straight' })
  })

  it('carry makeup, but only liners that exist and colors of six hex digits', () => {
    const avatar: Avatar = { ...defaults, parts: { ...defaults.parts, liner: 'wing' }, colors: { ...defaults.colors, lipstick: '#c62a3a', eyeshadow: '#c99a3a' } }
    expect(decode(encode(avatar))).toEqual(avatar)
    expect(encode(defaults)).not.toMatch(/lipstick|eyeshadow/)
    const bad = decode('liner=cat-eye&lipstickColor=red&eyeshadowColor=c99a3')
    expect([bad.parts.liner, bad.colors.lipstick, bad.colors.eyeshadow]).toEqual([NONE, '', ''])
  })

  it('keep "no beard color" meaning same as hair', () => {
    expect(decode(encode(defaults)).colors.beard).toBe('')
  })

  it('cannot inject markup', () => {
    const evil = '"><script>alert(1)</script>'
    const query = new URLSearchParams()
    for (const key of ['expression', 'hair', 'eyes', 'face', 'nose', 'frame', 'details', 'skinColor', 'hairColor', 'eyesColor', 'clothes', 'graphic', 'liner', 'lipstickColor', 'eyeshadowColor']) query.set(key, evil)
    expect(decode(query.toString())).toEqual(defaults)
  })

  it('ignore inherited object keys and empty slots that must be filled', () => {
    const avatar = decode('hair=__proto__&eyes=constructor&mouth=none&details=toString&liner=__proto__')
    expect(avatar).toEqual(defaults)
    expect(hasArt('__proto__', 'toString')).toBe(false)
  })
})
