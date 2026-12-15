import beard from './sheets/parts-beard.png?inline'
import brows from './sheets/parts-brows.png?inline'
import details from './sheets/parts-details.png?inline'
import expression from './sheets/parts-expression.png?inline'
import eyes from './sheets/parts-eyes.png?inline'
import face from './sheets/parts-face.png?inline'
import glasses from './sheets/parts-glasses.png?inline'
import hair from './sheets/parts-hair.png?inline'
import liner from './sheets/parts-liner.png?inline'
import mouth from './sheets/parts-mouth.png?inline'
import nose from './sheets/parts-nose.png?inline'
import colors from './sheets/colors.png?inline'

/**
 * Every part of each kind on one labeled picture, for a model to choose from. They are inside the code, so
 * they work on any server, with nothing to read from disk. `npm run sheets` draws them again after the artwork
 * changes, and a test says when that's needed. The order is the one tested with real photos.
 */
const drawn: [kind: string, dataUrl: string][] = [
  ['hair', hair],
  ['face', face],
  ['eyes', eyes],
  ['brows', brows],
  ['nose', nose],
  ['mouth', mouth],
  ['beard', beard],
  ['glasses', glasses],
  ['liner', liner],
  ['expression', expression],
  ['details', details],
  ['suggested color (skin, hair, eyes), labeled with its hex', colors],
]

export const sheets = drawn.map(([kind, url]) => ({
  kind,
  source: { type: 'base64' as const, media_type: 'image/png' as const, data: url.slice(url.indexOf(',') + 1) },
}))
