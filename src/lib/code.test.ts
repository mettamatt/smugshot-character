import { describe, expect, it } from 'vitest'
import { decode, defaults, toSvg, type Avatar, type Colors, type Parts } from './avatar'
import * as catalog from './catalog'
import { isCode, lists, makeCodes, readCode, versions, writeCode, type Lists } from './code'
import { seeded, shuffle } from './shuffle'

/** Everything a code holds, with the details in one order, because which ones there are is all that's chosen. */
const choicesOf = ({ parts: { expression: _, details, ...parts }, colors }: Avatar) => ({ ...parts, colors: { ...colors }, details: [...details].sort() })
const problem = (code: string, read = readCode) => {
  const result = read(code)
  return 'problem' in result ? result.problem : undefined
}
const opened = (code: string, read = readCode) => {
  const result = read(code)
  if ('problem' in result) throw new Error(`${code}: ${result.problem}`)
  return result.avatar
}
const person = (seed: string) => shuffle('close', seeded(seed))

/** What can be chosen, from where people choose it. */
const ids = (list: readonly (readonly [string, string])[]) => list.map(([id]) => id)
const catalogued: Record<keyof typeof lists, string[]> = {
  hair: catalog.hairGroups.flatMap(({ choices }) => ids(choices)),
  beard: ids(catalog.beards),
  eyes: ids(catalog.eyes),
  brows: ids(catalog.brows),
  mouth: ids(catalog.mouths),
  face: ids(catalog.faces),
  nose: ids(catalog.noses),
  glasses: ids(catalog.glasses),
  liner: ids(catalog.liners),
  clothes: ids(catalog.clothes),
  graphic: ids(catalog.graphics),
  details: [...ids(catalog.skinDetails), ...ids(catalog.earDetails)],
  skinColor: ids(catalog.skinColors),
  hairColor: ids(catalog.hairColors),
  hatColor: ids(catalog.fabricColors),
  beardColor: ['', ...ids(catalog.hairColors)],
  eyesColor: ids(catalog.eyeColors),
  lipstickColor: ['', ...ids(catalog.lipstickColors)],
  eyeshadowColor: ['', ...ids(catalog.eyeshadowColors)],
  clothesColor: ids(catalog.fabricColors),
  backgroundColor: ids(catalog.backgroundColors),
}

describe('what codes mean', () => {
  it('is written down for everything there is to choose', () => {
    const newest = versions[Object.keys(versions).at(-1)!]
    for (const [option, list] of Object.entries(lists)) {
      expect([...list].sort(), `${option}: add what's new to the end of its list in code.ts`).toEqual([...catalogued[option as keyof typeof lists]].sort())
      expect(new Set(list).size, option).toBe(list.length)
      expect(newest[option as keyof typeof lists], `${option}: a version in code.ts has to know the whole list`).toBe(list.length)
    }
  })

  /**
   * If this fails, something was reordered, renamed or taken out, or a version was changed, and every code out there
   * now means someone else. Put it back, and add to the end with a new version. Never change a fingerprint
   * here once it's out, only add one.
   */
  it('never changes', async () => {
    const prints: Record<string, string> = {}
    for (const [version, counts] of Object.entries(versions)) {
      const known = Object.entries(counts).map(([option, count]) => [option, lists[option as keyof typeof lists].slice(0, count)])
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(known))))
      prints[version] = [...hash.slice(0, 8)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
    }
    expect(prints).toEqual({ 1: '4da8ebef3c8ff601' })
  })

  it('still reads codes written before', () => {
    const old: [string, string][] = [
      ['~11ve0hmjdwnb7e8b6qs', ''],
      [
        '~1b4rn4rvxd6wsqcw5pt',
        'hair=cat-beanie&beard=none&eyes=round&brows=straight&mouth=full&face=heart&nose=narrow&glasses=thin-round&liner=none&clothes=graphic-shirt&graphic=bat&details=eye-lines&skinColor=ffe6d5&hairColor=8f8a88&hatColor=ff5c5c&eyesColor=a06a2c&clothesColor=2f9273&backgroundColor=ffb238',
      ],
      [
        '~185bzz662x5936hbf15asz00001g9',
        'hair=long-locs&beard=beard-short&eyes=deep-set&glasses=thin-round&clothes=overalls&details=freckles.hoops&skinColor=614335&hairColor=12ab3f&lipstickColor=9c2559&backgroundColor=000001',
      ],
    ]
    for (const [code, link] of old) {
      const avatar = decode(link)
      expect(writeCode(avatar)).toBe(code)
      expect(choicesOf(opened(code))).toEqual(choicesOf(avatar))
    }
  })
})

describe('a code', () => {
  const comesBack = (avatar: Avatar) => {
    const code = writeCode(avatar)
    const read = opened(code)
    expect(choicesOf(read), code).toEqual(choicesOf(avatar))
    return { code, read }
  }

  it('holds every choice', () => {
    for (const [option, list] of Object.entries(lists)) {
      for (const choice of list) {
        for (const avatar of [structuredClone(defaults), person('milo')]) {
          if (option === 'details') avatar.parts.details = [choice]
          else if (option.endsWith('Color')) avatar.colors[option.slice(0, -5) as keyof Colors] = choice
          else avatar.parts[option as Exclude<keyof Parts, 'details'>] = choice
          comesBack(avatar)
        }
      }
    }
    comesBack({ ...defaults, parts: { ...defaults.parts, details: [...lists.details] } })
  })

  it('holds thousands of shuffled people, each in 20 characters of their own', () => {
    const codes = new Map<string, string>()
    for (let i = 0; i < 5000; i++) {
      const avatar = person(`someone ${i}`)
      const { code, read } = comesBack(avatar)
      expect(code).toMatch(/^~1[0-9a-hjkmnp-tv-z]{18}$/)
      const key = JSON.stringify(choicesOf(avatar))
      expect(codes.get(code) ?? key).toBe(key)
      codes.set(code, key)
      if (i % 25 === 0) expect(toSvg({ ...read, parts: { ...read.parts, expression: avatar.parts.expression } }, 64)).toBe(toSvg(avatar, 64))
    }
  })

  it('holds any other color exactly, in five more characters each', () => {
    const keys = Object.keys(defaults.colors) as (keyof Colors)[]
    for (const hex of ['#000000', '#000001', '#ffffff', '#fffffe', '#0a0b0c', '#100000']) {
      for (const key of keys) {
        const avatar = person('june')
        avatar.colors[key] = hex
        const custom = !(lists[`${key}Color`] as readonly string[]).includes(hex)
        expect(comesBack(avatar).code).toHaveLength(custom ? 25 : 20)
      }
    }
    const random = seeded('colors')
    for (let i = 0; i < 2000; i++) {
      const avatar = person(`painted ${i}`)
      for (const key of keys) {
        if (random() < 0.5) avatar.colors[key] = `#${Math.floor(random() * 2 ** 24).toString(16).padStart(6, '0')}`
      }
      comesBack(avatar)
    }
  })

  it("says nothing about a feeling or a frame, or who picked which detail first", () => {
    const avatar = person('ada')
    const code = writeCode(avatar)
    expect(writeCode({ ...avatar, frame: 'pop', parts: { ...avatar.parts, expression: 'angry' } })).toBe(code)
    expect(opened(code)).toMatchObject({ frame: 'close', parts: { expression: 'neutral' } })

    const picked = (...details: string[]) => ({ ...avatar, parts: { ...avatar.parts, details } })
    const [one, other] = [picked('blush', 'freckles'), picked('freckles', 'blush')]
    expect(writeCode(one)).toBe(writeCode(other))
    // So the two have to look the same as well.
    expect(toSvg(one, 64)).toBe(toSvg(other, 64))
  })

  it('needs no escaping in an address or a tag', () => {
    const code = writeCode(person('ada'))
    expect(encodeURIComponent(code)).toBe(code)
    expect(new URL(`http://localhost/${code}`).pathname).toBe(`/${code}`)
  })
})

describe('a wrong code', () => {
  const DIGITS = '0123456789abcdefghjkmnpqrstvwxyz'
  const custom = person('moss')
  custom.colors.hair = '#12ab3f'
  custom.colors.background = '#fedcba'
  const codes = [writeCode(defaults), writeCode(person('ada')), writeCode(person('theo')), writeCode(custom)]

  it('draws nobody with any one character wrong', () => {
    for (const code of codes) {
      for (let i = 0; i < code.length; i++) {
        for (const digit of [...DIGITS, 'A', '~', '-', ' ', 'o', '\0']) {
          if (digit !== code[i]) expect(problem(code.slice(0, i) + digit + code.slice(i + 1)), `${code} with ${digit} at ${i}`).toBeTruthy()
        }
      }
    }
  })

  it('draws nobody with any two characters swapped, or one missing or doubled', () => {
    for (const code of codes) {
      for (let i = 0; i < code.length; i++) {
        expect(problem(code.slice(0, i) + code.slice(i + 1)), `${code} without ${i}`).toBeTruthy()
        expect(problem(code.slice(0, i) + code[i] + code.slice(i)), `${code} with two of ${i}`).toBeTruthy()
        for (let j = i + 1; j < code.length; j++) {
          if (code[i] !== code[j]) expect(problem(code.slice(0, i) + code[j] + code.slice(i + 1, j) + code[i] + code.slice(j + 1)), `${code}, ${i} and ${j}`).toBeTruthy()
        }
      }
    }
  })

  it('draws nobody when cut off anywhere, however unlucky, or with anything after it', () => {
    for (let i = 0; i < 3000; i++) {
      const avatar = person(`cut ${i}`)
      if (i % 2) avatar.colors.hat = '#0a0b0c'
      if (i % 3) avatar.colors.skin = '#c0ffee'
      const code = writeCode(avatar)
      for (let length = 0; length < code.length; length++) expect(problem(code.slice(0, length)), code.slice(0, length)).toBeTruthy()
      for (const more of ['0', '00000', ' ', '\n', '"', '/', code]) expect(problem(code + more), code + more).toBeTruthy()
    }
  })

  it('hardly ever gets past the check when it is nonsense, and is always somebody real when it does', () => {
    const random = seeded('nonsense')
    let passed = 0
    for (let i = 0; i < 200_000; i++) {
      const code = `~1${Array.from({ length: 18 }, () => DIGITS[Math.floor(random() * 32)]).join('')}`
      const read = readCode(code)
      if ('problem' in read) continue
      passed++
      expect(writeCode(read.avatar)).toBe(code)
    }
    // One in 1021 gets the check right, and a third of all numbers mean something.
    expect(passed).toBeLessThan(120)
  })

  it('says what is wrong with it', () => {
    const [, ada] = codes
    expect(problem('')).toMatch(/starts with ~/)
    expect(problem(ada.slice(1))).toMatch(/starts with ~/)
    expect(problem(ada.toUpperCase())).toMatch(/only digits and lowercase/)
    expect(problem('~')).toMatch(/cut off/)
    expect(problem(ada.slice(0, 12))).toMatch(/cut off/)
    expect(problem(codes[3].slice(0, 24))).toMatch(/cut off/)
    expect(problem(`~z${ada.slice(2)}`)).toMatch(/newer version/)
    expect(problem(ada.slice(0, -1) + (ada.endsWith('0') ? '1' : '0'))).toMatch(/mistyped/)
  })

  it('cannot hold anything that is not a choice', () => {
    for (const evil of ['"><script>alert(1)</script>', '__proto__', 'constructor', 'hair=long-bob', '~1"><svg onload=alert(1)>', '~__proto__', '~constructor']) {
      expect(problem(evil), evil).toBeTruthy()
      expect(problem(`~${evil}`), evil).toBeTruthy()
    }
    // Writing one doesn't let anything in either.
    expect(() => writeCode({ ...defaults, parts: { ...defaults.parts, hair: '"><script>' } })).toThrow()
    expect(() => writeCode({ ...defaults, colors: { ...defaults.colors, skin: 'red' } })).toThrow()
  })
})

describe('a name', () => {
  it('is never taken for a code', () => {
    for (const name of ['ada', '', '1', '1k7m3q9x2bd4t6vw8h5', '1080000000000000000', 'a~b', '3f2504e0-4f89-11d3-9a0c-0305e82c3301']) expect(isCode(name), name).toBe(false)
    for (let i = 0; i < 1000; i++) expect(isCode(String(1080000000000000000n + BigInt(i) * 7919n))).toBe(false)
  })

  it('is never a code, right, wrong, cut off or without its mark', () => {
    const code = writeCode(person('ada'))
    for (const text of [code, code.slice(0, 9), '~', `${code}x`, code.slice(1), '~ada']) expect(isCode(text), text).toBe(true)
  })
})

describe('when the lists grow', () => {
  const grown: Lists = {
    ...lists,
    hair: [...lists.hair, 'long-cape'],
    details: [...lists.details, 'scar'],
    backgroundColor: [...lists.backgroundColor, '#123456'],
  }
  const next = makeCodes(grown, { ...versions, 2: { ...versions[1], hair: 38, details: 11, backgroundColor: 16 } })

  it('old codes mean the same, and people who need nothing new get the same code', () => {
    for (let i = 0; i < 300; i++) {
      const avatar = person(`old ${i}`)
      const code = writeCode(avatar)
      expect(next.writeCode(avatar)).toBe(code)
      expect(opened(code, next.readCode)).toEqual(opened(code))
    }
  })

  it('a color that became a swatch still reads from the old code, and gets a shorter one', () => {
    const avatar = person('ada')
    avatar.colors.background = '#123456'
    const code = writeCode(avatar)
    expect(choicesOf(opened(code, next.readCode))).toEqual(choicesOf(avatar))
    expect(next.writeCode(avatar).length).toBeLessThan(code.length)
  })

  it('new things come back, and an older copy says the code is newer', () => {
    const avatar = person('ada')
    avatar.parts.hair = 'long-cape'
    avatar.parts.details = ['scar', 'freckles']
    const code = next.writeCode(avatar)
    expect(code).toMatch(/^~2/)
    expect(choicesOf(opened(code, next.readCode))).toEqual(choicesOf(avatar))
    expect(problem(code)).toMatch(/newer version/)
  })
})
