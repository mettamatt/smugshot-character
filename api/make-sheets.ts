/**
 * Draws the parts sheets the matcher shows a model: every part of a kind, labeled with its id, on one picture.
 * They go in character/sheets/, with a fingerprint of what drew them, so a test can tell when they're out of date.
 * Needs rsvg-convert. `npm run sheets` runs this.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { defaults, toSvg, type Avatar } from '../src/lib/avatar'
import * as C from '../src/lib/catalog'
import type { Choice } from '../src/lib/catalog'
import { fingerprint } from './sheets-fingerprint'

const out = 'character/sheets'
const ids = (list: readonly Choice[]) => list.map(([id]) => id)

/** One person, so that only the part changes. */
const base = (parts: Partial<Avatar['parts']>, colors: Partial<Avatar['colors']> = {}): Avatar => ({
  parts: { ...defaults.parts, clothes: 'shirt-crew-neck', expression: 'neutral', ...parts },
  colors: { ...defaults.colors, background: '#e6e6e6', clothes: '#929598', ...colors },
  frame: 'close',
})

/** Each kind: its parts, how big a tile is, and what part of the picture it shows (null for all of it). */
const kinds: Record<string, { items: [string, Avatar][]; cell: number; box: string | null }> = {
  hair: { items: C.hairGroups.flatMap((g) => ids(g.choices)).map((id) => [id, base({ hair: id })]), cell: 150, box: null },
  face: { items: ids(C.faces).map((id) => [id, base({ hair: 'no-hair', face: id })]), cell: 150, box: '40 24 184 200' },
  eyes: { items: ids(C.eyes).map((id) => [id, base({ hair: 'no-hair', eyes: id })]), cell: 200, box: '84 92 96 46' },
  brows: { items: ids(C.brows).map((id) => [id, base({ hair: 'no-hair', brows: id })]), cell: 200, box: '84 78 96 46' },
  nose: { items: ids(C.noses).map((id) => [id, base({ hair: 'no-hair', nose: id })]), cell: 130, box: '104 104 56 60' },
  mouth: { items: ids(C.mouths).map((id) => [id, base({ hair: 'no-hair', mouth: id })]), cell: 150, box: '100 140 64 46' },
  beard: { items: ids(C.beards).map((id) => [id, base({ hair: 'short-flat', beard: id })]), cell: 150, box: '40 40 184 200' },
  glasses: { items: ids(C.glasses).map((id) => [id, base({ hair: 'short-flat', glasses: id })]), cell: 180, box: '60 70 144 90' },
  liner: { items: ids(C.liners).map((id) => [id, base({ hair: 'no-hair', liner: id })]), cell: 200, box: '84 92 96 46' },
  expression: { items: ['neutral', 'smile', 'happy'].map((id) => [id, base({ hair: 'short-flat', expression: id })]), cell: 150, box: '40 24 184 200' },
  details: {
    items: [...ids(C.skinDetails), ...ids(C.earDetails)].map((id) => [id, base({ hair: 'no-hair', details: [id] }, { skin: '#edb98a' })]),
    cell: 150,
    box: '40 24 184 200',
  },
}

/** A tile is square, so a box shows as the square around it, as the matcher was tested with. */
function square(box: string): string {
  const [x, y, w, h] = box.split(' ').map(Number)
  const side = Math.max(w, h)
  return [x - (side - w) / 2, y - (side - h) / 2, side, side].join(' ')
}

const label = (x: number, y: number, text: string) =>
  `<text x="${x}" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="15" text-anchor="middle">${text}</text>`
const image = (x: number, y: number, size: number, svg: string) =>
  `<image x="${x}" y="${y}" width="${size}" height="${size}" href="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}"/>`

function sheet(name: string, width: number, height: number, body: string) {
  const file = `${out}/${name}`
  writeFileSync(`${file}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#fff"/>${body}</svg>`)
  execFileSync('rsvg-convert', [`${file}.svg`, '-o', `${file}.png`])
  execFileSync('rm', [`${file}.svg`])
}

mkdirSync(out, { recursive: true })
const index: Record<string, string[]> = {}
for (const [kind, { items, cell, box }] of Object.entries(kinds)) {
  const cols = Math.max(1, Math.min(items.length, Math.floor(1400 / (cell + 10))))
  const rows = Math.ceil(items.length / cols)
  const body = items
    .map(([id, avatar], n) => {
      const svg = box ? toSvg(avatar, 400).replace(/viewBox="[^"]*"/, `viewBox="${square(box)}"`) : toSvg(avatar, 400)
      const x = 10 + (n % cols) * (cell + 10)
      const y = 10 + Math.floor(n / cols) * (cell + 30)
      return image(x, y, cell, svg) + label(x + cell / 2, y + cell + 18, id)
    })
    .join('')
  sheet(`parts-${kind}`, cols * (cell + 10) + 10, rows * (cell + 30) + 10, body)
  index[kind] = items.map(([id]) => id)
}

// Suggested colors, labeled with their hex, as a guide for picking any color.
const groups = { skin: C.skinColors, hair: C.hairColors, eyes: C.eyeColors }
let y = 10
let body = ''
for (const [name, swatches] of Object.entries(groups)) {
  body += `<text x="10" y="${y + 50}" font-family="Arial, Helvetica, sans-serif" font-size="15">${name}</text>`
  swatches.forEach(([hex], n) => {
    const x = 120 + (n % 14) * 98
    const top = y + Math.floor(n / 14) * 120
    body += `<rect x="${x}" y="${top}" width="90" height="90" fill="${hex}" stroke="#999"/>` + label(x + 45, top + 108, hex.slice(1))
  })
  y += Math.ceil(swatches.length / 14) * 120
}
sheet('colors', 14 * 98 + 130, y, body)

writeFileSync(`${out}/index.json`, `${JSON.stringify({ fingerprint: fingerprint(), kinds: index }, null, 1)}\n`)
console.log('Drew', Object.keys(index).length, 'parts sheets and the colors into', out)
