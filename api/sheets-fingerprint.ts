import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'

/** Everything that changes how a part is drawn. When any of it changes, the parts sheets are out of date. */
const drawing = ['src/lib/avatar.ts', 'src/lib/art.ts', 'src/lib/catalog.ts', 'src/lib/expressions.ts', 'src/lib/makeup.ts', 'src/lib/tones.ts', 'api/make-sheets.ts']

/** A hash of the artwork and the code that draws it, from the repo's root. Only for Node, never bundled. */
export function fingerprint(): string {
  const art = readdirSync('src/art', { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.svg'))
    .sort()
    .map((file) => `src/art/${file}`)
  const hash = createHash('sha256')
  for (const file of [...art, ...drawing]) hash.update(file).update(readFileSync(file))
  return hash.digest('hex').slice(0, 16)
}
