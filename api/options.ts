import type { Avatar, Colors, Frame, Parts } from '../src/lib/avatar'
import * as catalog from '../src/lib/catalog'
import type { Choice, Swatch } from '../src/lib/catalog'
import { shuffle } from '../src/lib/shuffle'

type Part = Exclude<keyof Parts, 'details'>

const parts = {
  expression: catalog.expressions,
  hair: catalog.hairGroups.flatMap((group): Choice[] => [...group.choices]),
  beard: catalog.beards,
  eyes: catalog.eyes,
  brows: catalog.brows,
  mouth: catalog.mouths,
  face: catalog.faces,
  nose: catalog.noses,
  glasses: catalog.glasses,
  liner: catalog.liners,
  clothes: catalog.clothes,
  graphic: catalog.graphics,
} satisfies Record<Part, readonly Choice[]>

const details: readonly Choice[] = [...catalog.skinDetails, ...catalog.earDetails]

const colors = {
  skin: catalog.skinColors,
  hair: catalog.hairColors,
  hat: catalog.fabricColors,
  beard: catalog.hairColors,
  eyes: catalog.eyeColors,
  lipstick: catalog.lipstickColors,
  eyeshadow: catalog.eyeshadowColors,
  clothes: catalog.fabricColors,
  background: catalog.backgroundColors,
} satisfies Record<keyof Colors, readonly Swatch[]>

const partKeys = Object.keys(parts) as Part[]
const colorKeys = Object.keys(colors) as (keyof Colors)[]

/** Colors that can be left off altogether, with "none". Left out of a request, they may be made up like anything else. */
const removable: ReadonlySet<keyof Colors> = new Set(['lipstick', 'eyeshadow'])

/** Colors are written without a #, as they are in links. */
const bare = (hex: string) => hex.replace('#', '')

/** Everything a request can ask for. */
export function listOptions() {
  const choices = (list: readonly Choice[]) => list.map(([id, label]) => ({ id, label }))
  const swatches = (list: readonly Swatch[]) => list.map(([hex, label]) => ({ color: bare(hex), label }))
  return {
    choices: {
      ...Object.fromEntries(partKeys.map((key) => [key, choices(parts[key])])),
      details: choices(details),
      frame: choices(catalog.frames),
    },
    // Suggestions, since any color is allowed.
    colors: Object.fromEntries(colorKeys.map((key) => [`${key}Color`, swatches(colors[key])])),
  }
}

export interface Problem {
  option: string
  message: string
}

/**
 * Turns a request into an avatar, making up whatever it leaves out with `random`. Choices end up as markup, so
 * ids must be in the catalog and colors must be six hex digits. Links quietly use a default for
 * anything else, but a developer needs to know, so this lists everything wrong.
 */
export function readAvatar(request: object, random: () => number = Math.random): { avatar: Avatar } | { problems: Problem[] } {
  const wanted = new Map<string, unknown>(Object.entries(request))
  const problems: Problem[] = []
  const given = { parts: {} as Partial<Parts>, colors: {} as Partial<Colors> }

  /** Looks at an option, once, if it's there. What's left at the end isn't an option. */
  function take(option: string, read: (value: unknown) => string | void) {
    if (!wanted.has(option)) return
    const message = read(wanted.get(option))
    if (message) problems.push({ option, message })
    wanted.delete(option)
  }
  const names = (list: readonly Choice[]) => list.map(([id]) => id).join(', ')
  const has = (list: readonly Choice[], value: unknown): value is string => list.some(([id]) => id === value)

  for (const key of partKeys) {
    take(key, (value) => {
      if (!has(parts[key], value)) return `Must be one of: ${names(parts[key])}`
      given.parts[key] = value
    })
  }
  take('details', (value) => {
    if (!Array.isArray(value) || !value.every((id) => has(details, id))) return `Must be a list of any of: ${names(details)}`
    given.parts.details = [...new Set<string>(value)]
  })
  for (const key of colorKeys) {
    take(`${key}Color`, (value) => {
      if (removable.has(key) && value === 'none') return void (given.colors[key] = '')
      if (typeof value !== 'string' || !/^#?[0-9a-f]{6}$/i.test(value)) return `Must be six hex digits, such as "ae5d29"${removable.has(key) ? ', or "none"' : ''}`
      given.colors[key] = `#${bare(value).toLowerCase()}`
    })
  }
  let frame: Frame | undefined
  take('frame', (value) => {
    frame = catalog.frames.find(([id]) => id === value)?.[0]
    if (!frame) return `Must be one of: ${names(catalog.frames)}`
  })
  for (const option of wanted.keys()) problems.push({ option, message: 'There is no option with this name' })

  return problems.length ? { problems } : { avatar: shuffle(frame, random, given) }
}

/** An avatar as a request that makes the same one again. */
export function writeAvatar({ parts: chosen, colors: hexes, frame }: Avatar) {
  return {
    ...chosen,
    // A beard with no color of its own matches the hair, so leave it out.
    ...Object.fromEntries(colorKeys.filter((key) => hexes[key]).map((key) => [`${key}Color`, bare(hexes[key])])),
    // No makeup has to be said, or the same request could make some up.
    ...Object.fromEntries([...removable].filter((key) => !hexes[key]).map((key) => [`${key}Color`, 'none'])),
    frame,
  }
}
