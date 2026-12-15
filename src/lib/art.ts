/**
 * Every piece of artwork is a plain SVG file in src/art/<category>/<id>.svg, drawn on a
 * 264×280 canvas. A few conventions make the files composable:
 *
 *  - Colors people can change are CSS variables with a fallback, e.g.
 *    fill="var(--hair, #4A312C)", so a file still opens correctly on its own.
 *  - Hair files contain <!--beard--> and <!--glasses--> comments marking where those
 *    layers go, because some hair falls in front of them and some behind. <!--head--> ends
 *    the part drawn behind the head, if there is one.
 *  - Beard files may use <!--face--> for the outline of whichever face they are on, and
 *    <!--mouth--> if they go over the lip, as a moustache does.
 *  - Files are drawn without outlines. The ink line around each shape is added here, so it is
 *    the same weight everywhere. data-line="none" on a shape leaves it off, "thin" draws
 *    a finer one for small things, and "fine" just an edge, for things that are thin themselves.
 */
const files = import.meta.glob<string>('../art/*/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
})

/** How far the line reaches outside a shape. The other half of the stroke is hidden under it. */
export const LINE = 2.6
export const THIN = 1.7
export const FINE = 0.5
const weights: Record<string, number> = { thin: THIN, fine: FINE }

/** Categories whose shapes get a line. Eyes, brows, mouths and noses are lines already. */
const lined: ReadonlySet<string> = new Set(['base', 'face', 'hair', 'clothes', 'beard', 'glasses'])

const INK = 'var(--ink, #2A2140)'
const WHITE = '#fff'

interface Element {
  tag: string
  attrs: Record<string, string>
  /** The opening tag as written. */
  open: string
  children: Node[]
  selfClosing: boolean
}
type Node = Element | string

/** Enough of a parser for our own files: elements, attributes in double quotes, and comments. */
function parse(markup: string): Node[] {
  const root: Node[] = []
  const stack: Node[][] = [root]
  let at = 0
  for (const match of markup.matchAll(/<!--[\s\S]*?-->|<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
    const [text, closing, tag, rest, selfClosing] = match
    if (match.index > at) stack[0].push(markup.slice(at, match.index))
    at = match.index + text.length
    if (!tag) stack[0].push(text)
    else if (closing) stack.shift()
    else {
      const attrs = Object.fromEntries([...rest.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]))
      const element: Element = { tag, attrs, open: text, children: [], selfClosing: Boolean(selfClosing) }
      stack[0].push(element)
      if (!selfClosing) stack.unshift(element.children)
    }
  }
  if (at < markup.length) root.push(markup.slice(at))
  return root
}

const write = (nodes: Node[]): string =>
  nodes.map((node) => (typeof node === 'string' ? node : node.selfClosing ? node.open : `${node.open}${write(node.children)}</${node.tag}>`)).join('')

const shapes: ReadonlySet<string> = new Set(['path', 'circle', 'ellipse', 'rect', 'polygon', 'use'])
/** Never drawn where they are written. */
const hidden: ReadonlySet<string> = new Set(['defs', 'clipPath', 'mask', 'pattern', 'filter', 'linearGradient', 'radialGradient'])
/** Something see-through, clipped or already stroked is a detail on a shape, not a shape of its own. */
const detail = ['opacity', 'fill-opacity', 'mask', 'clip-path', 'filter', 'stroke']
const geometry = ['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'points', 'href', 'transform', 'fill-rule']

const solid = (fill: string | undefined) => Boolean(fill) && fill !== 'none' && !fill!.startsWith('url(')
const isDetail = ({ attrs }: Element) => attrs['data-line'] === 'none' || detail.some((name) => name in attrs)

/** A shape with nothing but where it is. */
const bare = ({ tag, attrs }: Element) =>
  `<${tag}${geometry.filter((name) => name in attrs).map((name) => ` ${name}="${attrs[name]}"`).join('')}/>`

/** The same shapes in one color, with a stroke that reaches past their edge. */
const inked = (inner: string, color: string, width: number) =>
  `<g fill="${color}" stroke="${color}" stroke-width="${2 * width}" stroke-linejoin="round" stroke-linecap="round">${inner}</g>`

/** What a group does to the shapes in it, apart from coloring them. */
const placed = ({ attrs }: Element) =>
  ['transform', 'fill-rule'].filter((name) => name in attrs).map((name) => ` ${name}="${attrs[name]}"`).join('')

/** A group that is one color all through, so its shapes share a single line around all of them. */
const plain = ({ children }: Element) =>
  children.every((child) => typeof child === 'string' || (shapes.has(child.tag) && !('fill' in child.attrs) && !isDetail(child)))

/**
 * Returns the markup with a line under every solid shape, and those lines alone in white,
 * which together make the person's silhouette.
 */
function line(nodes: Node[], inherited?: string): [full: string, shadow: string] {
  let full = ''
  let shadow = ''
  for (const node of nodes) {
    if (typeof node === 'string') {
      full += node
      // Hair is cut up at its comments, so the silhouette needs them too.
      if (node.startsWith('<!--')) shadow += node
      continue
    }
    if (hidden.has(node.tag) || isDetail(node)) {
      full += write([node])
      continue
    }
    const fill = node.attrs.fill ?? inherited
    const width = weights[node.attrs['data-line']] ?? LINE
    if (node.tag === 'g' && !(solid(node.attrs.fill) && plain(node))) {
      const [inner, innerShadow] = line(node.children, fill)
      full += `${node.open}${inner}</g>`
      shadow += innerShadow && `<g${placed(node)}>${innerShadow}</g>`
    } else if (node.tag === 'g' || (shapes.has(node.tag) && solid(fill))) {
      const inner =
        node.tag === 'g'
          ? `<g${placed(node)}>${node.children.map((child) => (typeof child === 'string' ? '' : bare(child))).join('')}</g>`
          : bare(node)
      full += inked(inner, INK, width) + write([node])
      shadow += inked(inner, WHITE, width)
    } else {
      full += write([node])
    }
  }
  return [full, shadow]
}

const art: Record<string, Record<string, { full: string; shadow: string }>> = {}

for (const [path, source] of Object.entries(files)) {
  const [category, file] = path.split('/').slice(-2)
  const inner = source
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/\n\s*/g, ' ')
  const [full, shadow] = lined.has(category) ? line(parse(inner)) : [inner, '']
  // The hints have done their job, and don't belong in a picture someone saves.
  ;(art[category] ??= {})[file.replace('.svg', '')] = { full: full.replace(/ data-line="\w+"/g, ''), shadow }
}

export function hasArt(category: string, id: string): boolean {
  return Object.hasOwn(art, category) && Object.hasOwn(art[category], id)
}

/**
 * A piece's markup, with its internal ids prefixed so copies can share a page. Its shadow is
 * only its outline, filled in white, for masking. That has no ids of its own, and refers to the piece's.
 */
export function piece(category: string, id: string, scope: string, shadow = false): string {
  if (!hasArt(category, id)) return ''
  const prefix = `${scope}-${category}-`
  return art[category][id][shadow ? 'shadow' : 'full'].replace(/\bid="|\burl\(#|\bhref="#/g, (match) => match + prefix)
}
