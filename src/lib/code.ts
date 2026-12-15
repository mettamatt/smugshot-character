/**
 * Short codes: every choice that makes a person, but not how they feel or how they're framed. The code
 * holds everything, so nothing is stored or looked up, and it goes on meaning the same person for good.
 *
 *   ~1 k7m3q9x2bd4t6vw8 h5
 *   │  │                └─ two characters that catch mistakes
 *   │  └─ 16 characters for every choice, then 5 more for each color that isn't a swatch
 *   └─ a mark no name starts with, and the version
 *
 * The choices are one big number: what's chosen from each list, as its place there, with the list's
 * length as the base. A version says how long each list was, so adding to a list needs a new one.
 *
 * Codes come from anywhere and end up as markup, so only `lists` and six hex digits can come out of one.
 * One character has one spelling in each version, and everything else is refused, never guessed at.
 */
import { defaults, type Avatar, type Colors, type Parts } from './avatar'
import { NONE } from './catalog'

/**
 * What each number means. These only grow, at the end: changing the order or taking something out would turn
 * people into someone else. `catalog.ts` is the order things are shown in, which can change. The tests
 * check that both have the same things in them.
 */
export const lists = {
  hair: [
    'no-hair', 'short-caesar', 'short-side-part', 'short-flat', 'short-round', 'short-pixie', 'short-wavy', 'short-curly',
    'short-curly-top', 'short-balding', 'short-shaggy', 'short-messy', 'short-mullet', 'short-coils', 'short-frizzy',
    'long-bob', 'long-bob-bangs', 'long-shoulder-length', 'long-straight', 'long-straight-swept', 'long-straight-bangs',
    'long-wavy', 'long-curly', 'long-big-hair', 'long-afro', 'long-afro-band', 'long-locs', 'long-bun', 'long-shaved-sides',
    'long-flower-crown', 'hijab', 'turban', 'brimmed-hat', 'trapper-hat', 'earflap-hat', 'rolled-beanie', 'cat-beanie',
  ],
  beard: [NONE, 'stubble', 'beard-short', 'beard-full', 'beard-long', 'moustache-curled', 'moustache-thick'],
  eyes: [
    'almond', 'round', 'wide', 'big', 'narrow', 'hooded', 'smooth', 'upturned', 'downturned', 'deep-set', 'almond-lashes',
    'round-lashes', 'smooth-lashes',
  ],
  brows: ['natural', 'soft', 'straight', 'rising', 'arched', 'thin', 'bold', 'thick', 'low'],
  mouth: ['natural', 'wide', 'straight', 'small', 'thin', 'full', 'bow'],
  face: ['oval', 'round', 'square', 'heart', 'long', 'soft', 'wide', 'pointed'],
  nose: ['straight', 'small', 'button', 'narrow', 'broad', 'round', 'arched', 'roman', 'long'],
  glasses: [
    NONE, 'dark-frames', 'light-frames', 'round', 'thin-frames', 'thin-round', 'half-rim', 'classic-shades', 'sunglasses',
    'white-shades', 'eyepatch',
  ],
  liner: [NONE, 'tightline', 'wing'],
  clothes: [
    'shirt-crew-neck', 'shirt-v-neck', 'shirt-scoop-neck', 'graphic-shirt', 'hoodie', 'collared-sweater', 'blazer-tee',
    'blazer-shirt', 'overalls',
  ],
  graphic: ['diamond', 'bat', 'bear', 'deer', 'pizza', 'hola', 'cumbia', 'resist', 'skull', 'skull-outline'],
  details: [
    'freckles', 'blush', 'beauty-mark', 'smile-lines', 'eye-lines', 'forehead-lines', 'frown-lines', 'studs', 'hoops',
    'hearing-aid',
  ],
  // Empty is a beard the color of the hair, or no makeup.
  skinColor: [
    '#ffe6d5', '#ffdbb4', '#f4cba3', '#edb98a', '#dfa273', '#d08b5b', '#bd7544', '#ae5d29', '#8c4f2e', '#744631', '#614335',
    '#462d24',
  ],
  hairColor: [
    '#2c1b18', '#4a312c', '#724133', '#a55728', '#c93305', '#b58143', '#d6b370', '#ecdcbf', '#8f8a88', '#e8e1e1', '#f59797',
    '#7d54c9', '#3a58d6', '#2f9273',
  ],
  hatColor: [
    '#262e33', '#3c4f5c', '#929598', '#e6e6e6', '#ffffff', '#25557c', '#5199e4', '#65c9ff', '#2f9273', '#a7ffc4', '#ffffb1',
    '#ffdeb5', '#ff5c5c', '#ff488e', '#7d54c9',
  ],
  beardColor: [
    '', '#2c1b18', '#4a312c', '#724133', '#a55728', '#c93305', '#b58143', '#d6b370', '#ecdcbf', '#8f8a88', '#e8e1e1',
    '#f59797', '#7d54c9', '#3a58d6', '#2f9273',
  ],
  eyesColor: ['#2e1c15', '#4a2f22', '#6b4423', '#a06a2c', '#7d6a35', '#56703f', '#4f7f9f', '#7b8790'],
  lipstickColor: ['', '#c62a3a', '#e5654e', '#e0708c', '#9c2559', '#5c2049', '#c08a76', '#7b3c2c'],
  eyeshadowColor: ['', '#c99a3a', '#a8683a', '#d77a8f', '#4a6fc0', '#2a8f8a', '#8a55c8', '#4a4250'],
  clothesColor: [
    '#262e33', '#3c4f5c', '#929598', '#e6e6e6', '#ffffff', '#25557c', '#5199e4', '#65c9ff', '#2f9273', '#a7ffc4', '#ffffb1',
    '#ffdeb5', '#ff5c5c', '#ff488e', '#7d54c9',
  ],
  backgroundColor: [
    '#65c9ff', '#4f7cff', '#7d6bf2', '#ff8fb8', '#ff6f59', '#ffb238', '#ffe066', '#7ad69b', '#1f9d8f', '#7fae8c', '#d9d3f0',
    '#e6e6e6', '#2d7d73', '#5b4a8a', '#262e33',
  ],
} as const satisfies Record<Exclude<keyof Parts, 'expression'> | `${keyof Colors}Color`, readonly string[]>

type Option = keyof typeof lists
export type Lists = Readonly<Record<Option, readonly string[]>>
/** How much of each list a version knows, in the order the choices are written. */
export type Version = Readonly<Record<Option, number>>

/**
 * Never change a version once it's out. After adding to a list, add another, such as `2: { ...v1, hair: 38 }`.
 * People who need nothing new still get an older code, which older copies of this can read.
 */
const v1: Version = {
  hair: 37, beard: 7, eyes: 13, brows: 9, mouth: 7, face: 8, nose: 9, glasses: 11, liner: 3, clothes: 9, graphic: 10, details: 10,
  skinColor: 12, hairColor: 14, hatColor: 15, beardColor: 15, eyesColor: 8, lipstickColor: 8, eyeshadowColor: 8, clothesColor: 15,
  backgroundColor: 15,
}
export const versions: Readonly<Record<string, Version>> = { 1: v1 }

/** The digits and letters, without those that look like another (i, l, o) or make words (u). */
const DIGITS = '0123456789abcdefghjkmnpqrstvwxyz'
/** Starts every code. Names can't, so that a code is never taken for one. */
export const MARK = '~'
/** A prime just under what two characters can hold. With it, one wrong character or two swapped ones always show. */
const PRIME = 1021n
/** Characters for a color that isn't a swatch. */
const HEX_LENGTH = 5

const toDigits = (n: bigint, length: number) =>
  Array.from({ length }, (_, i) => DIGITS[Number((n >> BigInt(5 * (length - 1 - i))) & 31n)]).join('')
const toNumber = (text: string) => [...text].reduce((n, digit) => n * 32n + BigInt(DIGITS.indexOf(digit)), 0n)
const checkFor = (text: string) => toDigits(toNumber(text) % PRIME, 2)

const isColor = (option: string) => option.endsWith('Color')
/** How many things can be said about an option. Details can be in any combination, and a color can be any other one. */
const choicesIn = (option: string, count: number) => (option === 'details' ? 2 ** count : isColor(option) ? count + 1 : count)

export type ReadCode = { avatar: Avatar } | { problem: string }

/** Only the tests need lists of their own, to see what happens when these grow. */
export function makeCodes(lists: Lists, versions: Readonly<Record<string, Version>>) {
  const optionsOf = (version: string) => Object.entries(versions[version]) as [Option, number][]

  /** How many characters the choices take, besides colors that aren't swatches. */
  function choicesLength(version: string): number {
    const most = optionsOf(version).reduce((n, [option, count]) => n * BigInt(choicesIn(option, count)), 1n) - 1n
    return Math.ceil(most.toString(2).length / 5)
  }

  /** The person's code in a version, or nothing if they have something it doesn't know. */
  function writeAs(version: string, { parts, colors }: Avatar): string | undefined {
    let n = 0n
    let others = ''
    for (const [option, count] of optionsOf(version)) {
      const known = lists[option].slice(0, count)
      let choice: number
      if (option === 'details') {
        if (!parts.details.every((id) => known.includes(id))) return undefined
        choice = known.reduce((sum, id, i) => sum + (parts.details.includes(id) ? 2 ** i : 0), 0)
      } else if (isColor(option)) {
        const hex = colors[option.slice(0, -5) as keyof Colors]
        choice = known.indexOf(hex)
        if (choice < 0) {
          if (!/^#[0-9a-f]{6}$/.test(hex)) return undefined
          choice = count
          others += toDigits(BigInt(`0x${hex.slice(1)}`), HEX_LENGTH)
        }
      } else {
        choice = known.indexOf(parts[option as Exclude<keyof Parts, 'details'>])
        if (choice < 0) return undefined
      }
      n = n * BigInt(choicesIn(option, count)) + BigInt(choice)
    }
    const text = version + toDigits(n, choicesLength(version)) + others
    return MARK + text + checkFor(text)
  }

  /** The shortest code, and the oldest of those. */
  function writeCode(avatar: Avatar): string {
    const codes = Object.keys(versions).flatMap((version) => writeAs(version, avatar) ?? [])
    if (!codes.length) throw new Error('This person has something that no version in code.ts knows')
    return codes.reduce((best, code) => (code.length < best.length ? code : best))
  }

  /** The person a code makes, with no expression, as a close-up. Or what's wrong with it, in words for whoever typed it. */
  function readCode(code: string): ReadCode {
    if (!code.startsWith(MARK)) return { problem: `A code starts with ${MARK}` }
    const text = code.slice(MARK.length)
    if (/[^0-9a-hjkmnp-tv-z]/.test(text)) return { problem: 'A code has only digits and lowercase letters after the ~, and never i, l, o or u' }
    const version = text.slice(0, 1)
    if (!version) return { problem: 'It’s cut off' }
    if (!Object.hasOwn(versions, version)) return { problem: 'It’s mistyped, or from a newer version than this one' }

    const end = 1 + choicesLength(version)
    if (text.length < end + 2) return { problem: 'It’s cut off' }
    let n = toNumber(text.slice(1, end))
    const choices = {} as Record<Option, number>
    for (const [option, count] of optionsOf(version).reverse()) {
      const base = BigInt(choicesIn(option, count))
      choices[option] = Number(n % base)
      n /= base
    }

    // The choices say how many colors follow them, so a code that lost its end never passes for a whole one.
    const others = optionsOf(version).filter(([option, count]) => isColor(option) && choices[option] === count)
    const length = end + HEX_LENGTH * others.length + 2
    if (n === 0n && text.length < length) return { problem: 'It’s cut off, or mistyped' }
    if (n !== 0n || text.length > length || checkFor(text.slice(0, -2)) !== text.slice(-2)) return { problem: 'It’s mistyped' }

    const avatar = structuredClone(defaults)
    let at = end
    for (const [option, count] of optionsOf(version)) {
      const choice = choices[option]
      if (option === 'details') avatar.parts.details = lists.details.slice(0, count).filter((_, i) => Math.floor(choice / 2 ** i) % 2)
      else if (!isColor(option)) avatar.parts[option as Exclude<keyof Parts, 'details'>] = lists[option][choice]
      else {
        const hex = choice < count ? lists[option][choice] : `#${toNumber(text.slice(at, (at += HEX_LENGTH))).toString(16).padStart(6, '0')}`
        avatar.colors[option.slice(0, -5) as keyof Colors] = hex
      }
    }
    // It adds up, but nothing here writes it like that, such as a swatch's color spelled out.
    return writeAs(version, avatar) === code ? { avatar } : { problem: 'It’s mistyped' }
  }

  return { writeCode, readCode }
}

export const { writeCode, readCode } = makeCodes(lists, versions)

/**
 * Whether a text is meant as a code, right or wrong, and so can't be somebody's name. A whole one that lost
 * its mark still is, because it would otherwise draw someone else.
 */
export const isCode = (text: string) => text.startsWith(MARK) || 'avatar' in readCode(MARK + text)
