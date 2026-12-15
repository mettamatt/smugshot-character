/**
 * Moving pictures, as SVG that animates itself. An <img> runs no scripts, but it does play SMIL, the
 * <animate> elements SVG has always had, so a face can move wherever a picture can go.
 *
 * Expressions bend a face's own paths and keep their commands, so the frames of a move have the same
 * elements in the same order, and only numbers change. Each attribute that changes gets an <animate>
 * through its value in every frame.
 */

/** Seconds. */
export interface Timing {
  /** Before the move, showing the first frame. */
  delay: number
  duration: number
  /** Forever there and back, resting at each end. Otherwise once, staying at the end. */
  loop: boolean
  /** How long a loop rests at each end. */
  rest: number
}

const TOKEN = /<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>|[^<]+/g
const ATTRIBUTE = /([\w:-]+)="([^"]*)"/g

interface Tag {
  name: string
  attributes: [name: string, value: string][]
  selfClosing: boolean
}

function readTag(token: string): Tag | undefined {
  const match = token.match(/^<([a-zA-Z]+)([^>]*?)(\/?)>$/)
  if (!match) return undefined
  // Rewriting a tag keeps only attributes in double quotes, so there must be nothing else.
  if (match[2].replace(ATTRIBUTE, '').trim()) throw new Error(`Cannot read ${token}`)
  return { name: match[1], attributes: [...match[2].matchAll(ATTRIBUTE)].map(([, name, value]) => [name, value]), selfClosing: match[3] === '/' }
}

const seconds = (n: number) => `${Math.round(n * 1000) / 1000}s`

/** When each frame is shown, from 0 to 1 of the whole animation, and how long that is. */
function schedule(count: number, { duration, loop, rest }: Timing): { frames: number[]; times: number[]; total: number } {
  const last = count - 1
  const steps = Array.from({ length: count }, (_, i) => i)
  if (!loop) return { frames: steps, times: steps.map((i) => i / last), total: duration }
  // Rest, go there, rest, come back.
  const total = 2 * (rest + duration)
  const at = (time: number) => time / total
  return {
    frames: [0, ...steps, ...steps.slice().reverse()],
    times: [
      0,
      ...steps.map((i) => at(rest + (duration * i) / last)),
      ...steps.map((i) => at(2 * rest + duration + (duration * i) / last)),
    ],
    total,
  }
}

/**
 * One picture made of frames, which must all have the same elements and attributes. Each attribute that
 * differs between frames moves evenly from one to the next, so ease by spacing the frames.
 */
export function animate(frames: string[], timing: Timing): string {
  const tokens = frames.map((frame) => frame.match(TOKEN) ?? [])
  const [first] = tokens
  if (tokens.some((list) => list.length !== first.length)) throw new Error('Frames have different elements')
  const { frames: order, times, total } = schedule(frames.length, timing)
  const keyTimes = times.map((t) => Math.round(t * 10000) / 10000).join(';')
  const when = timing.loop
    ? `begin="${seconds(timing.delay)}" dur="${seconds(total)}" repeatCount="indefinite"`
    : `begin="${seconds(timing.delay)}" dur="${seconds(total)}" fill="freeze"`

  return first
    .map((token, i) => {
      const tag = readTag(token)
      if (!tag) {
        if (tokens.some((list) => list[i] !== token)) throw new Error('Frames have different text or closing tags')
        return token
      }
      const all = tokens.map((list) => readTag(list[i]))
      const moves: string[] = []
      tag.attributes.forEach(([name], a) => {
        const values = all.map((other) => {
          const attribute = other?.attributes[a]
          if (other?.name !== tag.name || other.attributes.length !== tag.attributes.length || attribute?.[0] !== name) {
            throw new Error(`Frames have different elements at <${tag.name}>`)
          }
          return attribute[1]
        })
        if (values.every((value) => value === values[0])) return
        // Moving a transform takes <animateTransform>, and nothing here should need it.
        if (name === 'transform' || name === 'id' || name.includes('href')) throw new Error(`Cannot move ${name}`)
        const ordered = order.map((frame) => values[frame]).join(';')
        moves.push(`<animate attributeName="${name}" values="${ordered}" keyTimes="${keyTimes}" ${when}/>`)
      })
      if (!moves.length) return token
      const open = `<${tag.name}${tag.attributes.map(([name, value]) => ` ${name}="${value}"`).join('')}>`
      return tag.selfClosing ? `${open}${moves.join('')}</${tag.name}>` : `${open}${moves.join('')}`
    })
    .join('')
}
