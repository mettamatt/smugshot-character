// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawAddress, writeId } from '../api/character'
import { writeCode } from '../src/lib/code'
import { colorStyle, picture, viewBox } from '../src/lib/avatar'
import * as catalog from '../src/lib/catalog'
import { between, poses } from '../src/lib/expressions'
import { seeded, shuffle } from '../src/lib/shuffle'
import { call, samples } from './samples'
import { states, TAG, type CharacterElement } from '.'
import { Character } from './character'

// happy-dom has no element internals, which every browser does. What ends up in them is all these tests need.
const internals = new WeakMap<HTMLElement, { role?: string; ariaLabel?: string }>()
HTMLElement.prototype.attachInternals = function () {
  const own = {}
  internals.set(this, own)
  return own as ElementInternals
}

const feelings = catalog.expressions.map(([id]) => id)
const people = ['ada', 'milo', 'rex', 'juniper', 'Ünïcode ☃', 'a/b?c#d', '<img src=x onerror=alert(1)>']

function make(attributes: Record<string, string> = {}, connect = true): CharacterElement {
  const element = document.createElement(TAG)
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value)
  if (connect) document.body.append(element)
  return element
}
const svgOf = (element: CharacterElement) => element.shadowRoot!.querySelector('svg')!
/** What it shows, without the ids that are its own. */
const shown = (element: CharacterElement) => svgOf(element).innerHTML.replace(/\bc\d+-/g, 'a-')
/** The markup a browser would make of this, to compare with what it shows. */
function parsed(markup: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.innerHTML = markup
  return svg.innerHTML
}
/** Its face at rest, drawn from scratch. A look turns the head a little, so that is left out of both. */
const unturned = (markup: string) => markup.replace(/ transform="translate\([-\d.]+ 0\) rotate\([-\d.]+ 132 230\)"/, '')
const fresh = (element: CharacterElement, pose = poses[element.expression]) => parsed(picture(element.avatar!.parts, 'close', 'a', pose))

function heard(element: CharacterElement) {
  const events: [string, unknown][] = []
  for (const type of ['expressionchange', 'speechstart', 'speechend'] as const) {
    element.addEventListener(type, (event) => events.push([type, event.detail]))
  }
  return events
}

/** A stream of these, and reading one to its end. */
async function* stream<T>(items: T[], end?: () => void) {
  yield* items
  end?.()
}
async function read<T>(items: AsyncIterable<T>) {
  const all: T[] = []
  for await (const item of items) all.push(item)
  return all
}

/** Whether the system asks for less motion, which a test can change. */
let reduced: { matches: boolean; listeners: Set<() => void> }
const setReduced = (matches: boolean) => {
  reduced.matches = matches
  reduced.listeners.forEach((listener) => listener())
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  reduced = { matches: false, listeners: new Set() }
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return reduced.matches
    },
    addEventListener: (_: string, listener: () => void) => reduced.listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => reduced.listeners.delete(listener),
  }))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(async () => {
  document.body.replaceChildren()
  await Promise.resolve()
  // Whatever a test did, nothing is left running once its characters are off the page.
  const left = vi.getTimerCount()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(left).toBe(0)
})

describe('who it is', () => {
  it('is the same person the API makes from a seed', () => {
    for (const seed of people) {
      const element = make({ seed })
      expect(element.avatar).toEqual(shuffle('close', seeded(seed)))
      const api = drawAddress(new URL(`http://localhost/v1/character/seed/${encodeURIComponent(seed)}`))!
      expect('address' in api && api.address).toBe(`/v1/character/${element.character}/emotion/neutral`)
    }
  })

  it('draws the neutral face first, in their colors', () => {
    for (const seed of people) {
      const element = make({ seed })
      expect(unturned(shown(element))).toBe(fresh(element, poses.neutral))
      const expected = document.createElement('div')
      expected.style.cssText = colorStyle(element.avatar!)
      expect(svgOf(element).style.cssText).toBe(expected.style.cssText)
    }
  })

  it('is whoever an id writes out, which wins over a seed', () => {
    const milo = writeId(shuffle('close', seeded('milo')))
    const element = make({ character: milo, seed: 'ada' })
    expect(element.character).toBe(milo)
    element.character = null
    expect(element.character).toBe(writeId(shuffle('close', seeded('ada'))))
  })

  it('is whoever a code holds, which is never taken for a seed', () => {
    const milo = shuffle('close', seeded('milo'))
    const element = make({ character: writeCode(milo), seed: 'ada' })
    expect(element.character).toBe(writeId(milo))
    expect(unturned(shown(element))).toBe(fresh(element, poses.neutral))

    const mixedUp = make({ seed: writeCode(milo) })
    expect(mixedUp.avatar).toBeUndefined()
    expect(vi.mocked(console.error).mock.calls.join()).toContain('Use it where a character')
    vi.mocked(console.error).mockClear()
  })

  it('is nobody without a seed or with a wrong id, and says what is wrong', () => {
    expect(shown(make())).toBe('')
    const element = make({ seed: 'ada' })
    const code = writeCode(element.avatar!)
    for (const id of ['hair="><script>alert(1)</script>', 'skinColor=red;}', 'wings=big', code.slice(0, -1), code.slice(1), `${code}"><script>`]) {
      element.character = id
      expect(element.avatar).toBeUndefined()
      vi.advanceTimersByTime(50)
      expect(shown(element)).toBe('')
      expect(console.error).toHaveBeenCalled()
      vi.mocked(console.error).mockClear()
    }
    expect(element.character).toBe('')
  })

  it('keeps feeling the same when it becomes someone else', () => {
    const element = make({ seed: 'ada' })
    element.express('happy', 0.5)
    element.seed = 'milo'
    expect([element.expression, element.strength]).toEqual(['happy', 0.5])
  })
})

describe('what it feels', () => {
  const openWink = { ...poses.wink, wink: 0, browRight: 0 }

  it('winks briefly on selection and again at rest, without changing the saved feeling', () => {
    const element = make({ seed: 'ada', doze: '0' })
    const events = heard(element)
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    element.express('wink')
    const code = element.character
    const face = () => unturned(shown(element))
    vi.advanceTimersByTime(370)
    expect(face()).toBe(fresh(element))
    element.blink()
    vi.advanceTimersByTime(230)
    expect(face()).toBe(fresh(element, openWink))
    element.express('wink')
    vi.advanceTimersByTime(500)
    expect(face()).toBe(fresh(element, openWink))
    // The next wink starts at 11 seconds, with glances centered.
    vi.advanceTimersByTime(10_040)
    expect(face()).toBe(fresh(element))
    vi.advanceTimersByTime(300)
    expect(face()).toBe(fresh(element, openWink))
    expect([element.expression, element.character]).toEqual(['wink', code])
    expect(events.map(([type]) => type)).toEqual(['expressionchange'])
  })

  it('scales an initial wink and holds the still pose only with reduced motion', () => {
    const element = make({ seed: 'ada', expression: 'wink', strength: '0.6' })
    const check = (closed: boolean) => {
      const pose = between(poses.neutral, closed ? poses.wink : openWink, 0.6)
      expect(unturned(shown(element))).toBe(fresh(element, pose))
    }
    check(false)
    vi.advanceTimersByTime(350)
    check(true)
    vi.advanceTimersByTime(300)
    check(false)
    setReduced(true)
    vi.advanceTimersByTime(15_000)
    check(true)
    setReduced(false)
    vi.advanceTimersByTime(30)
    check(false)
  })

  it('keeps both eyes open while speaking and cancels pending winks when the expression changes', () => {
    const element = make({ seed: 'ada', expression: 'wink' })
    void element.speak('Here are the changes you asked for.')
    vi.advanceTimersByTime(360)
    const rightEye = (s: string) => s.split('a-eyes-i-eyer')[1]?.split('</clipPath>')[0]
    const eye = rightEye(fresh(element, openWink))
    expect(eye).toBeTruthy()
    expect(rightEye(shown(element))).toBe(eye)
    element.stopSpeaking()
    element.express('neutral').express('wink').express('happy')
    vi.advanceTimersByTime(370)
    expect(unturned(shown(element))).toBe(fresh(element))
  })

  it('ends up showing exactly the expression, from any other', () => {
    for (const seed of people.slice(0, 4)) {
      // Held on one look, so that its own glances don't show.
      const element = make({ seed, motion: 'full' })
      for (const [i, from] of feelings.entries()) {
        const to = feelings[(i * 4 + 1) % feelings.length]
        for (const word of [from, to]) {
          element.express(word)
          vi.advanceTimersByTime(150)
          element.motion = 'reduce'
          element.express(word)
          vi.advanceTimersByTime(700)
          expect(unturned(shown(element)), `${seed}, ${word}`).toBe(fresh(element))
          element.motion = 'full'
        }
      }
    }
  })

  it('is on its way there in between', () => {
    const element = make({ seed: 'ada' })
    const start = shown(element)
    element.express('angry')
    expect(shown(element)).toBe(start)
    vi.advanceTimersByTime(100)
    expect([start, fresh(element)]).not.toContain(shown(element))
  })

  it('already feels it when it appears', () => {
    expect(unturned(shown(make({ seed: 'ada', expression: 'angry' })))).toBe(fresh(make({ seed: 'ada', expression: 'angry' })))
  })

  it('takes other words for a feeling, and shows neutral for ones it does not know', () => {
    const element = make({ seed: 'ada', expression: 'excited' })
    expect(element.expression).toBe('omg')
    expect(console.warn).not.toHaveBeenCalled()
    for (const word of ['constructor', '__proto__', 'zorp']) {
      element.express('happy').express(word)
      expect(element.expression).toBe('neutral')
      expect(console.warn).toHaveBeenLastCalledWith(expect.stringContaining(word))
    }
  })

  it('keeps strength between 0 and 1, and full when it is not a number', () => {
    const element = make({ seed: 'ada', expression: 'sad' })
    for (const [given, strength] of [['0.4', 0.4], ['0', 0], ['7', 1], ['-1', 0], ['', 1], ['lots', 1]] as const) {
      element.setAttribute('strength', given)
      expect(element.strength).toBe(strength)
    }
    expect(element.express('sad', NaN).strength).toBe(1)
  })

  it('gives what it feels now as a property, and what was asked for as an attribute', () => {
    const element = make({ seed: 'ada', expression: 'happy' })
    element.express('sad', 0.3)
    expect([element.expression, element.strength, element.getAttribute('expression')]).toEqual(['sad', 0.3, 'happy'])
    element.expression = 'happy'
    expect([element.expression, element.strength]).toEqual(['happy', 1])
    element.expression = null
    expect([element.expression, element.hasAttribute('expression')]).toEqual(['neutral', false])
  })
})

describe('what the app is doing', () => {
  it('takes on each state', () => {
    const element = make({ seed: 'ada' })
    for (const [name, { expression, strength }] of Object.entries(states)) {
      element.express('angry').enter(name)
      expect(element.state).toBe(name)
      expect([element.expression, element.strength]).toEqual([expression ?? 'angry', expression ? (strength ?? 1) : 1])
    }
  })

  it('lets anything asked for win, whichever attribute comes first', () => {
    for (const names of [['state', 'expression', 'strength'], ['strength', 'expression', 'state']]) {
      const values: Record<string, string> = { state: 'error', expression: 'skeptical', strength: '0.6' }
      const element = make(Object.fromEntries(names.map((name) => [name, values[name]])))
      expect([element.state, element.expression, element.strength]).toEqual(['error', 'skeptical', 0.6])
    }
    const element = make({ seed: 'ada' })
    element.enter('error', { expression: 'annoyed' })
    expect([element.expression, element.strength]).toEqual(['unimpressed', 1])
  })

  it('goes back to the state when nothing else is asked for', () => {
    const element = make({ seed: 'ada', state: 'error', expression: 'angry' })
    element.expression = null
    expect([element.expression, element.strength]).toEqual(['worried', 0.8])
    element.state = null
    expect([element.state, element.expression]).toEqual(['idle', 'neutral'])
  })

  it('warns of a state it does not know, and changes nothing', () => {
    const element = make({ seed: 'ada', expression: 'happy' })
    for (const name of ['constructor', 'zorp']) {
      element.enter(name)
      expect(element.expression).toBe('happy')
      expect(console.warn).toHaveBeenLastCalledWith(expect.stringContaining(name))
    }
  })

  it('says when the state changes, not when the same one is entered again, and stops saying when told', () => {
    const element = make({ seed: 'ada' })
    const names: string[] = []
    const listener = ({ detail }: CustomEvent<{ state: string }>) => names.push(detail.state)
    element.addEventListener('statechange', listener)
    element.enter('working').express('skeptical').enter('working')
    expect(names).toEqual(['working'])
    expect(element.expression).toBe('neutral')
    element.removeEventListener('statechange', listener)
    element.enter('idle')
    expect(names).toEqual(['working'])
  })
})

describe('what it does', () => {
  const pupils = (element: CharacterElement) => [...shown(element).matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"[^>]*--eyes/g)].map(([, x, y]) => [+x, +y])
  const settle = () => vi.advanceTimersByTime(600)

  it('looks to each side, and at things on the page', () => {
    const element = make({ seed: 'ada', motion: 'reduce' })
    const at = (look: Parameters<CharacterElement['look']>[0]) => {
      element.look(look)
      settle()
      return pupils(element)[0]
    }
    const [x, y] = at('user')
    expect(at({ x: -1, y: 0 })[0]).toBeLessThan(x)
    expect(at({ x: 1, y: 0 })[0]).toBeGreaterThan(x)
    expect(at({ x: 0, y: 1 })[1]).toBeGreaterThan(y)
    expect(at({ x: NaN, y: 0 })).toEqual([x, y])

    const other = make({ seed: 'milo' })
    other.getBoundingClientRect = () => new DOMRect(500, 0, 64, 64)
    expect(at(other)[0]).toBeGreaterThan(x)
    // Someone who has left isn't at the top left of the page.
    other.remove()
    expect(at(other)).toEqual([x, y])
  })

  it('looks, feels and speaks at the same time', () => {
    const element = make({ seed: 'ada', motion: 'full' })
    element.look({ x: -1, y: 0 }).express('skeptical')
    settle()
    const [quiet, eyes] = [shown(element), pupils(element)[0]]
    void element.speak('Hmm, are you sure about that?')
    vi.advanceTimersByTime(80)
    expect(element.expression).toBe('skeptical')
    expect(shown(element)).toContain('a-mouth-inside')
    expect(quiet).not.toContain('a-mouth-inside')
    expect(Math.abs(pupils(element)[0][0] - eyes[0])).toBeLessThan(0.5)
  })

  it('says when it starts and finishes speaking', async () => {
    const element = make({ seed: 'ada' })
    const events = heard(element)
    const said = element.speak('Hello there.')
    const [[, start]] = events as [string, { text: string; duration: number }][]
    expect(start).toEqual({ text: 'Hello there.', duration: expect.any(Number) })
    vi.advanceTimersByTime(start.duration - 5)
    expect(element.speaking).toBe(true)
    vi.advanceTimersByTime(10)
    expect(element.speaking).toBe(false)
    expect(await said).toBe(true)
    expect(events.slice(1)).toEqual([['speechend', { text: 'Hello there.', finished: true }]])
    settle()
    expect(shown(element)).not.toContain('a-mouth-inside')
  })

  it('can be cut off, by asking, by speaking again or by leaving the page', async () => {
    const element = make({ seed: 'ada' })
    const events = heard(element)
    const first = element.speak('one')
    const second = element.speak('two')
    element.stopSpeaking()
    const third = element.speak('three')
    element.remove()
    expect(await Promise.all([first, second, third])).toEqual([false, false, false])
    expect(events.map(([type, detail]) => `${type} ${(detail as { text: string }).text}`)).toEqual([
      'speechstart one', 'speechend one', 'speechstart two', 'speechend two', 'speechstart three', 'speechend three',
    ])
  })

  it('always says how each thing it was told to say ended, even when told again on hearing so', async () => {
    const element = make({ seed: 'ada' })
    let again: Promise<boolean> | undefined
    element.addEventListener('speechend', ({ detail }) => {
      if (detail.text === 'one') again = element.speak('from the listener')
    })
    const said = [element.speak('one'), element.speak('two')]
    vi.advanceTimersByTime(10_000)
    expect(await Promise.all([...said, again])).toEqual([false, false, true])
  })

  it('says when its feeling changes, once, and only when it does', () => {
    const element = make({ seed: 'ada' })
    const events = heard(element)
    element.express('happy').express('happy')
    element.enter('error')
    element.enter('success', { expression: 'worried', strength: 0.8 })
    element.enter('idle')
    element.strength = 0.2
    element.express('smile', 0.2)
    expect(events).toEqual([
      ['expressionchange', { expression: 'happy', strength: 1 }],
      ['expressionchange', { expression: 'worried', strength: 0.8 }],
      ['expressionchange', { expression: 'neutral', strength: 1 }],
      ['expressionchange', { expression: 'neutral', strength: 0.2 }],
      ['expressionchange', { expression: 'smile', strength: 0.2 }],
    ])
  })
})

describe('leaning over its work', () => {
  const down = (element: CharacterElement) => +/ transform="translate\([-\d.]+ ([\d.]+)\)/.exec(shown(element))![1]
  const turn = (element: CharacterElement) => +/ transform="translate\([^)]+\) rotate\(([-\d.]+) /.exec(shown(element))![1]

  it('leans while it works, and sits up for anything else', () => {
    const element = make({ seed: 'ada', state: 'working' })
    expect(down(element)).toBe(9)
    for (const state of Object.keys(states).filter((name) => !['working', 'dozing'].includes(name))) {
      element.enter('working')
      vi.advanceTimersByTime(1500)
      expect(down(element), state).toBe(9)
      element.enter(state)
      vi.advanceTimersByTime(1500)
      expect(down(element), state).toBe(0)
    }
  })

  it('does not bob up between tools that follow each other quickly', () => {
    const element = make({ seed: 'ada', state: 'working' })
    for (let i = 0; i < 5; i++) {
      element.enter('thinking')
      vi.advanceTimersByTime(400)
      expect(down(element)).toBe(9)
      element.enter('working')
      vi.advanceTimersByTime(400)
      expect(down(element)).toBe(9)
    }
  })

  it('goes with any feeling, and to the side it looks', () => {
    const element = make({ seed: 'ada', motion: 'reduce' })
    element.states = { reading: { expression: 'skeptical', look: { x: 1, y: 0.5 }, lean: 0.5 } }
    element.enter('reading')
    vi.advanceTimersByTime(50)
    expect([element.expression, down(element)]).toEqual(['skeptical', 4.5])
    expect(turn(element)).toBeGreaterThan(0)
    element.enter('working', { expression: 'worried' })
    vi.advanceTimersByTime(50)
    expect([element.expression, down(element)]).toEqual(['worried', 9])
    element.enter('working', { lean: NaN })
    vi.advanceTimersByTime(50)
    expect(down(element)).toBe(0)
  })
})

describe('in the other frames, as on the website', () => {
  it('draws the whole frame, alive, and never leans, which would show where the body ends', () => {
    for (const [frame] of catalog.frames) {
      const avatar = shuffle(frame, seeded('ada'))
      const character = new Character().become(avatar).express('smirk')
      document.body.append(character.svg)
      character.start()
      const now = () => unturned(character.svg.innerHTML.replace(/\bc\d+-/g, 'a-'))
      expect(character.svg.getAttribute('viewBox')).toBe(viewBox(frame))
      expect(now()).toBe(parsed(picture(avatar.parts, frame, 'a', poses.smirk)))

      const open = character.svg.innerHTML
      character.blink()
      vi.advanceTimersByTime(100)
      expect(character.svg.innerHTML).not.toBe(open)

      character.hold(1).look({ x: 1, y: 1 })
      vi.advanceTimersByTime(1500)
      expect(/rotate\([-\d.]+ 132 230\)/.test(character.svg.innerHTML)).toBe(frame === 'close')
      character.stop()
    }
  })

  it('goes from one frame to another', () => {
    const character = new Character().become(shuffle('cutout', seeded('ada'))).start()
    character.become(shuffle('close', seeded('ada')))
    vi.advanceTimersByTime(50)
    expect(character.svg.getAttribute('viewBox')).toBe(viewBox('close'))
    expect(character.svg.innerHTML).toContain('<rect')
    character.stop()
  })
})

describe('following an AI', () => {
  const entered = (element: CharacterElement) => {
    const names: string[] = []
    element.addEventListener('statechange', ({ detail }) => names.push(detail.state))
    return names
  }

  it('gives every event on as it was, and shows what it means', async () => {
    for (const [provider, events] of Object.entries(samples)) {
      const element = make({ seed: 'ada' })
      const names = entered(element)
      const all = await read(element.follow(stream(events)))
      expect(all, provider).toEqual(events)
      expect(all[0]).toBe(events[0])
      vi.advanceTimersByTime(2000)
      expect(names, provider).toEqual(['thinking', 'working', 'thinking', 'speaking', 'done'])
      vi.advanceTimersByTime(5000)
      expect(element.state).toBe('idle')
    }
  })

  it('thinks before the first event, and answers without its thought bubble', async () => {
    const element = make({ seed: 'ada' })
    const going = element.follow(stream(['Hel', 'lo']))[Symbol.asyncIterator]()
    const first = going.next()
    expect([element.state, element.expression]).toEqual(['thinking', 'thinking'])
    expect(await first).toEqual({ done: false, value: 'Hel' })
    expect([element.state, element.expression]).toEqual(['speaking', 'neutral'])
    await going.next()
    await going.next()
    vi.advanceTimersByTime(2000)
    expect(element.state).toBe('done')
  })

  it('shows a failure as one and a stop as one, and still throws', async () => {
    const fail = (error: Error) => () => {
      throw error
    }
    for (const [error, state] of [[new Error('No'), 'error'], [new DOMException('Stopped', 'AbortError'), 'cancelled']] as const) {
      const element = make({ seed: 'ada' })
      await expect(read(element.follow(stream(['Hi'], fail(error))))).rejects.toBe(error)
      expect(element.state).toBe(state)
    }
  })

  it('knows a stopped answer from a finished one when the stream ends quietly', async () => {
    const controller = new AbortController()
    const element = make({ seed: 'ada' })
    const quiet = Object.assign(stream(samples.Anthropic.slice(0, 3), () => controller.abort()), { controller })
    await read(element.follow(quiet))
    expect(element.state).toBe('cancelled')
  })

  it('knows a failure from a stop, although the SDKs stop a stream that failed', async () => {
    const controller = new AbortController()
    for (const [message, state] of [['Overloaded', 'error'], ['Request was aborted.', 'cancelled']]) {
      const element = make({ seed: 'ada' })
      const failing = stream(samples.Anthropic.slice(0, 3), () => {
        controller.abort()
        throw new Error(message)
      })
      await expect(read(element.follow(Object.assign(failing, { controller })))).rejects.toThrow(message)
      expect(element.state).toBe(state)
    }
  })

  it('is cancelled when the app stops reading partway, and not when it was over', async () => {
    const element = make({ seed: 'ada' })
    let closed = false
    const source = async function* () {
      try {
        yield* samples['AI SDK']
      } finally {
        closed = true
      }
    }
    for await (const event of element.follow(source())) if ((event as { type: string }).type === 'text-start') break
    expect([element.state, closed]).toEqual(['cancelled', true])
    for await (const event of element.follow(source())) if ((event as { type: string }).type === 'finish') break
    vi.advanceTimersByTime(2000)
    expect(element.state).toBe('done')
  })

  it('waits while the app runs a tool or the person decides', async () => {
    const element = make({ seed: 'ada' })
    await read(element.follow(stream(samples.Anthropic.slice(0, 9))))
    expect(element.state).toBe('working')
    await read(element.follow(stream([{ type: 'start' }, { type: 'tool-approval-request' }, { type: 'finish', finishReason: 'tool-calls' }])))
    expect(element.state).toBe('needs-input')
    vi.advanceTimersByTime(60_000)
    expect(element.state).toBe('needs-input')
  })

  it('shows only the latest of two streams', async () => {
    const element = make({ seed: 'ada' })
    const older = element.follow(stream(samples.Anthropic))
    await older.next()
    const newer = element.follow(stream(['Hi']))
    await newer.next()
    expect(element.state).toBe('speaking')
    expect(await read(older)).toHaveLength(samples.Anthropic.length - 1)
    expect(element.state).toBe('speaking')
    await read(newer)
    vi.advanceTimersByTime(2000)
    expect(element.state).toBe('done')
  })

  it('takes events one at a time, and a status from useChat', () => {
    const element = make({ seed: 'ada' })
    const names = entered(element)
    element.notice('ready')
    for (const event of samples['AG-UI']) element.notice(event)
    vi.advanceTimersByTime(2000)
    for (const status of ['ready', 'submitted', 'streaming', 'ready', 'error']) element.notice(status)
    expect(names).toEqual(['thinking', 'working', 'thinking', 'speaking', 'done', 'thinking', 'speaking', 'done', 'error'])
    expect(console.warn).not.toHaveBeenCalled()
  })

  it('leaves alone what the app does between changes', async () => {
    const element = make({ seed: 'ada' })
    for await (const event of element.follow(stream(samples['OpenAI Responses']))) {
      if ((event as { type: string }).type !== 'response.output_text.delta') continue
      if (element.expression === 'neutral') element.express('sad', 0.6)
      expect([element.expression, element.strength]).toEqual(['sad', 0.6])
    }
    vi.advanceTimersByTime(2000)
    expect(element.expression).toBe('smile')
  })

  it('does what one character is told to do in a state, and knows states of an app’s own', () => {
    const [ada, milo] = [make({ seed: 'ada' }), make({ seed: 'milo' })]
    ada.states = { working: { expression: 'skeptical', strength: 0.5 }, error: { expression: 'annoyed' }, deploying: { expression: 'worried' } }
    const felt = (element: CharacterElement) => [element.expression, element.strength]
    expect([felt(ada.enter('working')), felt(milo.enter('working'))]).toEqual([['skeptical', 0.5], ['neutral', 1]])
    // Another expression doesn't keep the usual one's strength.
    expect(felt(ada.enter('error'))).toEqual(['unimpressed', 1])
    expect(felt(ada.enter('deploying', { strength: 0.2 }))).toEqual(['worried', 0.2])
    expect(console.warn).not.toHaveBeenCalled()
  })

  it('does not keep waiting to calm down after leaving the page', async () => {
    const element = make({ seed: 'ada' })
    await read(element.follow(stream(['Hi'])))
    element.remove()
    await Promise.resolve()
    expect([element.state, vi.getTimerCount()]).toEqual(['idle', 0])
  })
})

describe('speaking along with a stream', () => {
  /** Two or three sentences, in pieces split anywhere, as models do. */
  const answer = 'It will rain in Oslo until about four, so take a coat. Tomorrow looks brighter, with some wind from the west. '
  const pieces = (text: string) => text.match(/.{1,3}/gs)!
  const say = (text: string) => ({ type: 'text-delta', id: '1', delta: text })
  const start = [{ type: 'start' }, { type: 'text-start', id: '1' }]
  const finish = { type: 'finish', finishReason: 'stop' }
  /** Everything it says and goes through, in order. */
  function all(element: CharacterElement) {
    const lines: string[] = []
    element.addEventListener('statechange', ({ detail }) => lines.push(detail.state))
    element.addEventListener('speechstart', ({ detail }) => lines.push(`says ${detail.text}`))
    element.addEventListener('speechend', ({ detail }) => lines.push(`${detail.finished ? 'said' : 'cut off'} ${detail.text}`))
    return lines
  }
  /** Milliseconds until something is so. */
  function until(check: () => boolean) {
    for (let ms = 0; ms < 20_000; ms += 10) {
      if (check()) return ms
      vi.advanceTimersByTime(10)
    }
    return Infinity
  }
  const open = (element: CharacterElement) => shown(element).includes('a-mouth-inside')
  /** The share of a while that its mouth is open. */
  function talking(element: CharacterElement, ms: number) {
    let frames = 0
    for (let i = 0; i < ms / 20; i++) {
      vi.advanceTimersByTime(20)
      if (open(element)) frames++
    }
    return frames / (ms / 20)
  }

  it('moves its mouth while the words come, and is done when its mouth is', () => {
    const element = make({ seed: 'ada', motion: 'full' })
    const lines = all(element)
    start.forEach((event) => element.notice(event))
    expect(talking(element, 500)).toBe(0)
    for (const piece of pieces(answer.repeat(20))) {
      element.notice(say(piece))
      vi.advanceTimersByTime(10)
    }
    element.notice(finish)
    expect([element.state, element.speaking]).toEqual(['speaking', true])
    const rest = until(() => element.state === 'done')
    expect(rest).toBeGreaterThan(500)
    expect(rest).toBeLessThan(2300)
    expect(element.speaking).toBe(false)
    expect(lines).toEqual(['thinking', 'speaking', 'says It ', `said ${answer.repeat(20)}`, 'done'])
    vi.advanceTimersByTime(600)
    expect(open(element)).toBe(false)
  })

  it('keeps talking through a long answer, and waits with its mouth closed when nothing comes', () => {
    const element = make({ seed: 'ada', motion: 'full' })
    start.forEach((event) => element.notice(event))
    let open = 0
    const long = pieces(answer.repeat(6))
    for (const piece of long) {
      element.notice(say(piece))
      open += talking(element, 20)
    }
    expect(open / long.length).toBeGreaterThan(0.4)
    vi.advanceTimersByTime(2500)
    expect([talking(element, 3000), element.speaking, element.state]).toEqual([0, true, 'speaking'])
    element.notice(say('More of it. '))
    expect(talking(element, 500)).toBeGreaterThan(0.4)
    // All said, so there's nothing to wait for.
    vi.advanceTimersByTime(2500)
    element.notice(finish)
    expect(element.state).toBe('done')
  })

  it('talks about as long for a short answer as it takes to say', () => {
    const element = make({ seed: 'ada' })
    for (const event of [...start, say('Yes'), say('.'), finish]) element.notice(event)
    const ms = until(() => element.state === 'done')
    expect(ms).toBeGreaterThan(400)
    expect(ms).toBeLessThan(600)
  })

  it('finishes its words while it looks at its work, and is cut off by anything that went wrong', () => {
    const ends: [object, string, boolean][] = [
      [{ type: 'tool-input-start', toolCallId: 'a' }, 'working', true],
      [{ type: 'tool-approval-request' }, 'needs-input', true],
      [{ type: 'reasoning-start' }, 'thinking', false],
      [{ type: 'error' }, 'error', false],
      [{ type: 'abort' }, 'cancelled', false],
      [{ type: 'finish', finishReason: 'content-filter' }, 'refused', false],
    ]
    for (const [event, state, finished] of ends) {
      const element = make({ seed: 'ada' })
      const lines = all(element)
      for (const each of [...start, say('Let me look at '), event]) element.notice(each)
      expect([element.state, element.speaking], state).toEqual([state, finished])
      vi.advanceTimersByTime(2000)
      expect(lines, state).toEqual(
        finished
          ? ['thinking', 'speaking', 'says Let me look at ', state, 'said Let me look at ']
          : ['thinking', 'speaking', 'says Let me look at ', 'cut off Let me look at ', state],
      )
    }
  })

  it('leaves its mouth to an app that speaks for it, until the next answer', async () => {
    const element = make({ seed: 'ada' })
    const lines = all(element)
    for (const event of [...start, say('One two ')]) element.notice(event)
    const said = element.speak('One two three.')
    for (const event of [say('three. '), finish]) element.notice(event)
    // It isn't done in the middle of a sentence, whoever started it.
    expect(element.state).toBe('speaking')
    vi.advanceTimersByTime(5000)
    expect(await said).toBe(true)
    for (const event of [...start, say('Four ')]) element.notice(event)
    expect(lines).toEqual([
      'thinking', 'speaking', 'says One two ', 'cut off One two ', 'says One two three.', 'said One two three.', 'done',
      'thinking', 'speaking', 'says Four ',
    ])
  })

  it('lets an app finish what it was saying when an answer begins', async () => {
    const element = make({ seed: 'ada' })
    element.notice(start[0])
    const said = element.speak('Let me see.')
    for (const event of [start[1], say('It will ')]) element.notice(event)
    vi.advanceTimersByTime(3000)
    expect([await said, element.speaking]).toEqual([true, false])
    element.notice(say('rain. '))
    expect(element.speaking).toBe(true)
  })

  it('stays quiet when told to stop, until the next answer', () => {
    const element = make({ seed: 'ada' })
    for (const event of [...start, say('One ')]) element.notice(event)
    element.stopSpeaking().notice(say('two '))
    expect(element.speaking).toBe(false)
    element.notice(finish)
    expect(element.state).toBe('done')
    for (const event of [...start, say('One '), finish]) element.notice(event)
    expect([element.speaking, element.state]).toEqual([true, 'speaking'])
    element.stopSpeaking()
    expect(element.state).toBe('done')
  })

  it('lets a newer stream take over its mouth', async () => {
    const element = make({ seed: 'ada' })
    const lines = all(element)
    const older = element.follow(stream(['Old ', 'words ']))
    await older.next()
    const newer = element.follow(stream(['New ']))
    await newer.next()
    await read(older)
    await read(newer)
    vi.advanceTimersByTime(2000)
    expect(lines).toEqual(['thinking', 'speaking', 'says Old ', 'cut off Old ', 'thinking', 'speaking', 'says New ', 'said New ', 'done'])
  })

  it('keeps what the app asks for while it finishes speaking', async () => {
    const element = make({ seed: 'ada' })
    await read(element.follow(stream(['All fixed now.'])))
    element.express('proud', 0.7)
    vi.advanceTimersByTime(2000)
    const proud = element.expression
    expect([element.state, element.expression, element.strength]).toEqual(['done', proud, 0.7])
    expect(proud).not.toBe('neutral')
    await read(element.follow(stream(['All fixed now.'])))
    element.enter('success')
    vi.advanceTimersByTime(10_000)
    expect(element.state).toBe('success')
  })

  it('stays in a state the app enters on hearing that it is done', async () => {
    const element = make({ seed: 'ada' })
    element.addEventListener('statechange', ({ detail }) => detail.state === 'done' && element.enter('success'))
    await read(element.follow(stream(['Hi'])))
    vi.advanceTimersByTime(10_000)
    expect(element.state).toBe('success')
  })

  it('says and does the same with reduced motion, without moving', () => {
    reduced.matches = true
    const element = make({ seed: 'ada' })
    const lines = all(element)
    start.forEach((event) => element.notice(event))
    vi.advanceTimersByTime(50)
    const speaking = shown(element)
    for (const event of [say('It will '), say('rain. '), finish]) element.notice(event)
    for (let i = 0; i < 20; i++) {
      vi.advanceTimersByTime(20)
      expect(shown(element)).toBe(speaking)
    }
    vi.advanceTimersByTime(1500)
    expect(lines).toEqual(['thinking', 'speaking', 'says It will ', 'said It will rain. ', 'done'])
  })

  it('stops when it leaves the page in the middle of an answer, and goes on if it comes back', async () => {
    const element = make({ seed: 'ada' })
    const lines = all(element)
    for (const event of [...start, say('One ')]) element.notice(event)
    element.remove()
    await Promise.resolve()
    expect([element.speaking, vi.getTimerCount()]).toEqual([false, 0])
    element.notice(say('two '))
    expect([element.speaking, vi.getTimerCount()]).toEqual([false, 0])
    document.body.append(element)
    element.notice(say('three '))
    expect(element.speaking).toBe(true)
    element.notice(finish)
    element.remove()
    await Promise.resolve()
    expect([element.state, vi.getTimerCount()]).toEqual(['idle', 0])
    expect(lines).toEqual(['thinking', 'speaking', 'says One ', 'cut off One ', 'says three ', 'cut off three ', 'done', 'idle'])
    // One that was never on the page waits for nothing either.
    const away = make({ seed: 'ada' }, false)
    await read(away.follow(stream(['Hi'])))
    expect([away.state, vi.getTimerCount()]).toEqual(['idle', 0])
  })
})

describe('speaking with a real voice', () => {
  /** How loud the sound is, from 0 to 1, and the contexts that haven't been closed. */
  let volume = 0
  let contexts = 0
  let running = true
  class Node {
    constructor(public context: Context) {}
    connect() {}
    disconnect() {}
  }
  class Analyser extends Node {
    fftSize = 2048
    getFloatTimeDomainData(samples: Float32Array) {
      samples.fill(volume)
    }
  }
  class Context {
    state = running ? 'running' : 'suspended'
    constructor() {
      contexts++
    }
    createAnalyser = () => new Analyser(this)
    createMediaStreamSource = () => new Node(this)
    resume = async () => void (this.state = 'running')
    close = async () => void contexts--
  }
  class Stream extends EventTarget {
    stopped = 0
    tracks = [{ stop: () => this.stopped++ }]
    getAudioTracks = () => this.tracks
    getTracks = () => this.tracks
  }
  const listeners = new Set<string>()
  /** Something that plays, which browsers but Safari can listen to. */
  class Player extends EventTarget {
    paused = true
    ended = false
    currentSrc = 'a.mp3'
    srcObject: unknown = null
    captureStream?: () => Stream
    addEventListener(type: string, run: EventListener, options?: AddEventListenerOptions) {
      super.addEventListener(type, run, options)
      listeners.add(type)
      options?.signal?.addEventListener('abort', () => listeners.delete(type))
    }
    go(type: 'play' | 'playing' | 'pause' | 'ended') {
      this.paused = !type.startsWith('play')
      this.dispatchEvent(new Event(type))
    }
  }
  const voiceOf = (source: unknown) => source as CharacterElement['voice']
  const open = (element: CharacterElement) => shown(element).includes('a-mouth-inside')
  const speech = (element: CharacterElement) => {
    const lines: string[] = []
    element.addEventListener('statechange', ({ detail }) => lines.push(detail.state))
    element.addEventListener('speechstart', () => lines.push('speaks'))
    element.addEventListener('speechend', ({ detail }) => lines.push(detail.finished ? 'stops' : 'is cut off'))
    return lines
  }

  beforeEach(() => {
    volume = 0
    running = true
    vi.stubGlobal('AudioContext', Context)
  })
  afterEach(() => {
    document.body.replaceChildren()
    return Promise.resolve().then(() => expect([contexts, listeners.size]).toEqual([0, 0]))
  })

  it('opens its mouth as the sound gets louder, and says when it starts and stops', () => {
    const element = make({ seed: 'ada', motion: 'full' })
    const lines = speech(element)
    element.voice = voiceOf(new Stream())
    vi.advanceTimersByTime(1000)
    expect([open(element), element.speaking]).toEqual([false, false])
    volume = 0.2
    vi.advanceTimersByTime(200)
    expect([open(element), element.speaking]).toEqual([true, true])
    // Between two sentences.
    volume = 0
    vi.advanceTimersByTime(500)
    expect([open(element), element.speaking]).toEqual([false, true])
    volume = 0.2
    vi.advanceTimersByTime(500)
    volume = 0
    vi.advanceTimersByTime(1000)
    expect([element.speaking, lines]).toEqual([false, ['speaks', 'stops']])
    element.voice = null
    expect([element.voice, contexts]).toEqual([null, 0])
  })

  it('hears a quiet voice as well as a loud one, but not a hum', () => {
    const element = make({ seed: 'ada', motion: 'full' })
    element.voice = voiceOf(new Stream())
    volume = 0.02
    vi.advanceTimersByTime(300)
    expect(open(element)).toBe(true)
    volume = 0.002
    vi.advanceTimersByTime(1500)
    expect(element.speaking).toBe(false)
  })

  it('follows the sound and not the words, and is done when the sound is', () => {
    const element = make({ seed: 'ada' })
    const lines = speech(element)
    element.voice = voiceOf(new Stream())
    for (const event of samples['AI SDK'].slice(-9)) element.notice(event)
    expect(element.speaking).toBe(false)
    // The words take a moment to become a voice.
    vi.advanceTimersByTime(1000)
    volume = 0.2
    vi.advanceTimersByTime(8000)
    expect(element.state).toBe('speaking')
    volume = 0
    vi.advanceTimersByTime(1000)
    expect(lines).toEqual(['speaking', 'speaks', 'stops', 'done'])
  })

  it('does not wait long for a voice that never comes', () => {
    const element = make({ seed: 'ada' })
    element.voice = voiceOf(new Stream())
    for (const event of samples['AI SDK']) element.notice(event)
    vi.advanceTimersByTime(2100)
    expect(element.state).toBe('done')
  })

  it('keeps speaking through what comes next, but does not think until it has stopped', () => {
    const element = make({ seed: 'ada' })
    element.voice = voiceOf(new Stream())
    volume = 0.2
    vi.advanceTimersByTime(100)
    element.notice({ type: 'tool-input-start' })
    expect([element.state, element.speaking]).toEqual(['working', true])
    element.notice({ type: 'start-step' })
    expect([element.state, element.speaking]).toEqual(['working', true])
    volume = 0
    vi.advanceTimersByTime(1000)
    expect([element.state, element.speaking]).toEqual(['thinking', false])
  })

  it('follows a call, and looks at the person who talks over it', () => {
    const element = make({ seed: 'ada' })
    const lines = speech(element)
    element.voice = voiceOf(new Stream())
    for (const event of call.slice(0, 8)) element.notice(event)
    volume = 0.2
    vi.advanceTimersByTime(500)
    for (const event of call.slice(8, -1)) element.notice(event)
    vi.advanceTimersByTime(3000)
    expect(element.state).toBe('speaking')
    element.notice(call[0]).notice({ type: 'output_audio_buffer.cleared' })
    volume = 0
    vi.advanceTimersByTime(1000)
    expect(lines).toEqual(['listening', 'thinking', 'working', 'thinking', 'speaking', 'speaks', 'listening', 'is cut off'])
  })

  it('lets speak() win, and stays quiet when told to until the voice pauses', async () => {
    const element = make({ seed: 'ada' })
    element.voice = voiceOf(new Stream())
    volume = 0.2
    vi.advanceTimersByTime(200)
    const said = element.speak('Let me say that.')
    vi.advanceTimersByTime(5000)
    expect([await said, element.speaking]).toEqual([true, false])
    volume = 0
    vi.advanceTimersByTime(1000)
    volume = 0.2
    vi.advanceTimersByTime(200)
    expect(element.speaking).toBe(true)
    element.stopSpeaking()
    vi.advanceTimersByTime(2000)
    expect(element.speaking).toBe(false)
  })

  it('listens to what plays only while it plays, and leaves it playing', () => {
    const element = make({ seed: 'ada', motion: 'full' })
    const player = new Player()
    const captured: Stream[] = []
    player.captureStream = () => {
      captured.push(new Stream())
      return captured.at(-1)!
    }
    element.voice = voiceOf(player)
    volume = 0.2
    vi.advanceTimersByTime(200)
    expect([element.speaking, contexts]).toEqual([false, 0])
    player.go('play')
    player.go('playing')
    vi.advanceTimersByTime(200)
    expect([element.speaking, open(element)]).toEqual([true, true])
    // It may play on after waiting for more of it.
    player.go('playing')
    vi.advanceTimersByTime(200)
    expect(element.speaking).toBe(true)
    player.go('ended')
    expect([element.speaking, contexts, captured.every(({ stopped }) => stopped)]).toEqual([false, 0, true])
    vi.advanceTimersByTime(500)
    expect(open(element)).toBe(false)
  })

  it('speaks in a rhythm while something plays that it may not listen to', () => {
    // Safari can't, Firefox gives silence, and Chrome either of those.
    for (const capture of [undefined, () => new Stream(), () => { throw new DOMException('No', 'SecurityError') }]) {
      const element = make({ seed: 'ada', motion: 'full' })
      const player = new Player()
      player.captureStream = capture
      element.voice = voiceOf(player)
      player.go('playing')
      const seen = new Set<string>()
      for (let i = 0; i < 100; i++) {
        vi.advanceTimersByTime(50)
        seen.add(`${open(element)}`)
      }
      expect([element.speaking, seen.size]).toEqual([true, 2])
      const lines = speech(element)
      player.go('pause')
      expect([element.speaking, lines]).toEqual([false, ['is cut off']])
      player.go('playing')
      vi.advanceTimersByTime(1000)
      player.ended = true
      player.go('pause')
      player.go('ended')
      expect(lines).toEqual(['is cut off', 'speaks', 'stops'])
    }
  })

  it('does not guess at a call or a silent film, and hears a call once the page may make sounds', () => {
    running = false
    const element = make({ seed: 'ada' })
    const player = new Player()
    player.srcObject = new Stream()
    element.voice = voiceOf(player)
    const film = new Player()
    film.captureStream = () => Object.assign(new Stream(), { getAudioTracks: () => [] })
    const other = make({ seed: 'milo' })
    other.voice = voiceOf(film)
    player.go('playing')
    film.go('playing')
    vi.advanceTimersByTime(500)
    expect([element.speaking, other.speaking]).toEqual([false, false])
    document.dispatchEvent(new Event('pointerdown'))
    volume = 0.2
    vi.advanceTimersByTime(200)
    expect([element.speaking, other.speaking]).toEqual([true, false])
  })

  it('waits for a sound that comes after its call does', () => {
    const element = make({ seed: 'ada' })
    const stream = new Stream()
    const [track] = stream.tracks.splice(0)
    element.voice = voiceOf(stream)
    volume = 0.2
    vi.advanceTimersByTime(200)
    expect([element.speaking, contexts]).toEqual([false, 0])
    stream.tracks.push(track)
    stream.dispatchEvent(new Event('addtrack'))
    vi.advanceTimersByTime(200)
    expect(element.speaking).toBe(true)
  })

  it('shares one context, and lets go of everything when it leaves the page', async () => {
    const pair = ['ada', 'milo'].map((seed) => make({ seed }))
    const stream = new Stream()
    for (const element of pair) element.voice = voiceOf(stream)
    expect(contexts).toBe(1)
    volume = 0.2
    vi.advanceTimersByTime(200)
    const lines = speech(pair[0])
    pair[0].notice({ type: 'text-start' }).notice({ type: 'finish', finishReason: 'stop' })
    for (const element of pair) element.remove()
    await Promise.resolve()
    expect([contexts, vi.getTimerCount(), stream.stopped]).toEqual([0, 0, 0])
    expect(lines).toEqual(['speaking', 'is cut off', 'done', 'idle'])
    // It's the same voice when it comes back.
    document.body.append(pair[0])
    vi.advanceTimersByTime(200)
    expect([pair[0].speaking, contexts]).toEqual([true, 1])
    pair[0].remove()
    // Off the page it waits for nothing, even for a voice.
    volume = 0
    document.body.append(pair[1])
    pair[1].notice({ type: 'text-start' }).notice({ type: 'finish', finishReason: 'stop' })
    pair[1].remove()
    await Promise.resolve()
    expect([pair[1].state, vi.getTimerCount()]).toEqual(['idle', 0])
  })

  it('takes a node of the app’s own, and nothing that is not a voice', () => {
    const element = make({ seed: 'ada' })
    const context = new Context()
    element.voice = voiceOf(new Node(context))
    volume = 0.2
    vi.advanceTimersByTime(200)
    expect([element.speaking, contexts]).toEqual([true, 1])
    element.voice = voiceOf('voice.mp3')
    expect([element.voice, element.speaking]).toEqual([null, false])
    expect(console.warn).toHaveBeenCalledOnce()
    void context.close()
  })

  it('says when it speaks with reduced motion, without moving', () => {
    reduced.matches = true
    const element = make({ seed: 'ada' })
    const lines = speech(element)
    element.voice = voiceOf(new Stream())
    vi.advanceTimersByTime(100)
    const still = shown(element)
    volume = 0.2
    vi.advanceTimersByTime(500)
    expect(shown(element)).toBe(still)
    volume = 0
    vi.advanceTimersByTime(1000)
    expect(lines).toEqual(['speaks', 'stops'])
  })
})

describe('following the pointer', () => {
  const pupil = (element: CharacterElement) => {
    const [, x, y] = /<circle cx="([\d.]+)" cy="([\d.]+)"[^>]*--eyes/.exec(shown(element))!
    return [+x, +y]
  }
  const point = (x: number, y = 32, type = 'pointermove') => {
    window.dispatchEvent(Object.assign(new Event(type), { clientX: x, clientY: y }))
    vi.advanceTimersByTime(700)
  }
  function watcher(attributes: Record<string, string> = {}) {
    // Glances of its own would get in the way of measuring.
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const element = make({ seed: 'ada', motion: 'full', gaze: 'pointer', ...attributes })
    svgOf(element).getBoundingClientRect = () => new DOMRect(400, 0, 64, 64)
    vi.advanceTimersByTime(50)
    return element
  }

  it('looks where the pointer goes, and only when asked to', () => {
    const element = watcher()
    const other = watcher({ gaze: 'auto' })
    const [ahead, still] = [pupil(element), pupil(other)]
    point(0)
    const left = pupil(element)
    expect(left[0]).toBeLessThan(ahead[0])
    point(1000)
    expect(pupil(element)[0]).toBeGreaterThan(ahead[0])
    // Near its face, it hardly has to look aside.
    point(440)
    expect(Math.abs(pupil(element)[0] - ahead[0])).toBeLessThan(Math.abs(left[0] - ahead[0]) / 3)
    point(432, 900)
    expect(pupil(element)[1]).toBeGreaterThan(ahead[1])
    expect(pupil(other)).toEqual(still)
    element.gaze = null
    vi.advanceTimersByTime(700)
    expect(pupil(element)).toEqual(ahead)
  })

  it('looks where it is told instead, until that is nowhere in particular', () => {
    const element = watcher()
    point(0)
    const left = pupil(element)
    for (const look of [() => element.look({ x: 1, y: 0 }), () => element.enter('speaking'), () => element.enter('thinking')]) {
      look()
      vi.advanceTimersByTime(2000)
      const there = pupil(element)
      point(0)
      expect(pupil(element)).toEqual(there)
      expect(there).not.toEqual(left)
    }
    element.enter('idle')
    point(0)
    vi.advanceTimersByTime(1000)
    expect(pupil(element)).toEqual(left)
  })

  it('loses interest in one that stays still, or leaves', () => {
    const element = watcher()
    const ahead = pupil(element)
    point(0)
    expect(pupil(element)).not.toEqual(ahead)
    vi.advanceTimersByTime(4500)
    expect(pupil(element)[0]).toBeCloseTo(ahead[0], 0)
    point(0)
    document.documentElement.dispatchEvent(new Event('pointerleave'))
    vi.advanceTimersByTime(700)
    expect(pupil(element)[0]).toBeCloseTo(ahead[0], 0)
  })

  it('keeps still with reduced motion, and lets go of the pointer when it leaves the page', async () => {
    const element = watcher({ motion: 'reduce' })
    const still = shown(element)
    point(0)
    expect(shown(element)).toBe(still)
    element.remove()
    await Promise.resolve()
    point(0)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('dozing off', () => {
  const minutes = (n: number) => vi.advanceTimersByTime(n * 60_000)
  const asleep = (element: CharacterElement) => element.state === 'dozing'
  // Minutes of drawing every frame would make these slow, and the timing is the same.
  const calm = (attributes: Record<string, string>) => make({ motion: 'reduce', ...attributes })

  it('dozes off when nothing has happened for three minutes, with its eyes shut', () => {
    const element = make({ seed: 'ada', motion: 'reduce' })
    const events: string[] = []
    element.addEventListener('statechange', ({ detail }) => events.push(detail.state))
    minutes(2.9)
    expect(asleep(element)).toBe(false)
    minutes(0.2)
    expect([events, internals.get(element)!.ariaLabel]).toEqual([['dozing'], 'Character, dozing'])
    vi.advanceTimersByTime(50)
    const shut = unturned(shown(element).replace(/translate\([-\d.]+ [\d.]+\)/, 'translate(0 0)'))
    element.enter('idle')
    vi.advanceTimersByTime(50)
    expect(unturned(shown(element))).toBe(fresh(element))
    expect(unturned(shown(element))).not.toBe(shut)
    expect(internals.get(element)!.ariaLabel).toBe('Character, neutral')
  })

  it('wakes up for anything, and does that', () => {
    const wakes: [(element: CharacterElement) => unknown, string][] = [
      [(element) => element.notice({ type: 'message_start' }), 'thinking'],
      [(element) => element.enter('error'), 'error'],
      [(element) => element.express('happy'), 'idle'],
      [(element) => element.look('user'), 'idle'],
      [(element) => void element.speak('Oh.'), 'idle'],
      [(element) => (element.expression = 'sad'), 'idle'],
      [(element) => (element.state = 'working'), 'working'],
    ]
    for (const [wake, state] of wakes) {
      const element = calm({ seed: 'ada' })
      minutes(4)
      expect(asleep(element)).toBe(true)
      wake(element)
      expect(element.state).toBe(state)
    }
    const element = calm({ seed: 'ada', gaze: 'pointer' })
    minutes(4)
    window.dispatchEvent(Object.assign(new Event('pointermove'), { clientX: 5, clientY: 5 }))
    vi.advanceTimersByTime(100)
    expect(element.state).toBe('idle')
    element.express('happy')
    expect(element.expression).toBe('happy')
  })

  it('stays awake while anyone is waiting, or it was asked to feel or look', () => {
    const awake = [
      ...['thinking', 'working', 'speaking', 'listening', 'typing', 'needs-input', 'error', 'success', 'refused'].map((state) => calm({ seed: 'ada', state })),
      calm({ seed: 'ada', expression: 'skeptical' }),
      calm({ seed: 'ada' }).look('user'),
      calm({ seed: 'ada', doze: '0' }),
      calm({ seed: 'ada', doze: 'never' }),
      calm({ seed: 'ada', doze: '99999999' }),
    ]
    minutes(4)
    expect(awake.map(asleep)).toEqual(awake.map(() => false))
    awake[0].enter('idle')
    minutes(4)
    expect(asleep(awake[0])).toBe(true)
  })

  it('dozes off again later, and after as long as it was told', () => {
    const element = make({ seed: 'ada', doze: '10' })
    expect([element.doze, make().doze]).toEqual([10, 180])
    vi.advanceTimersByTime(9000)
    element.express('neutral')
    vi.advanceTimersByTime(9000)
    expect(asleep(element)).toBe(false)
    vi.advanceTimersByTime(2000)
    expect(asleep(element)).toBe(true)
    element.express('neutral')
    vi.advanceTimersByTime(11_000)
    expect(asleep(element)).toBe(true)
  })

  it('sleeps through being set to what it already was, and through being moved', async () => {
    const element = make({ seed: 'ada', state: 'idle' })
    minutes(4)
    element.state = 'idle'
    document.body.prepend(element)
    await Promise.resolve()
    expect(asleep(element)).toBe(true)
  })

  it('nods now and then, and otherwise costs nothing', () => {
    const element = make({ seed: 'ada', motion: 'full', doze: '1' })
    vi.advanceTimersByTime(5000)
    const seen = new Set<string>()
    let quiet = 0
    for (let i = 0; i < 600; i++) {
      vi.advanceTimersByTime(100)
      seen.add(shown(element))
      // Only the next nod is waiting, so nothing is being drawn.
      if (vi.getTimerCount() === 1) quiet++
    }
    expect(seen.size).toBeGreaterThan(10)
    expect(quiet).toBeGreaterThan(400)
  })
})

describe('on the page', () => {
  it('blinks and glances on its own, without piling up timers', () => {
    const element = make({ seed: 'ada' })
    const seen = new Set<string>()
    for (let i = 0; i < 600; i++) {
      vi.advanceTimersByTime(100)
      seen.add(shown(element))
    }
    expect(seen.size).toBeGreaterThan(20)
    // The next blink and glance, dozing off, and at most a frame and a second blink.
    expect(vi.getTimerCount()).toBeLessThanOrEqual(5)
  })

  it('stays still with reduced motion, and changes at once', () => {
    reduced.matches = true
    const element = make({ seed: 'ada' })
    const still = shown(element)
    vi.advanceTimersByTime(60_000)
    element.blink()
    void element.speak('Nothing moves.')
    vi.advanceTimersByTime(200)
    expect(shown(element)).toBe(still)
    element.express('angry')
    vi.advanceTimersByTime(20)
    expect(unturned(shown(element))).toBe(fresh(element))
  })

  it('follows the system setting when it changes, unless told otherwise', () => {
    const [follows, full] = [make({ seed: 'ada' }), make({ seed: 'ada', motion: 'full' })]
    vi.advanceTimersByTime(5000)
    setReduced(true)
    vi.advanceTimersByTime(1000)
    const before = [shown(follows), shown(full)]
    const moved = [false, false]
    for (let i = 0; i < 300; i++) {
      vi.advanceTimersByTime(50)
      ;[follows, full].forEach((element, n) => (moved[n] ||= shown(element) !== before[n]))
    }
    expect(moved).toEqual([false, true])
    setReduced(false)
    for (let i = 0; i < 300; i++) {
      vi.advanceTimersByTime(50)
      moved[0] ||= shown(follows) !== before[0]
    }
    expect(moved[0]).toBe(true)
  })

  it('runs nothing before it is on the page or after it has left, and comes back', async () => {
    const element = make({ seed: 'ada' }, false)
    element.express('happy').look({ x: 1, y: 0 })
    expect(vi.getTimerCount()).toBe(0)
    document.body.append(element)
    expect(unturned(shown(element))).not.toBe('')
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    element.remove()
    await Promise.resolve()
    expect(vi.getTimerCount()).toBe(0)
    expect(reduced.listeners.size).toBe(0)
    document.body.append(element)
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    expect(element.expression).toBe('happy')
  })

  it('keeps speaking when moved somewhere else on the page', async () => {
    const element = make({ seed: 'ada' })
    const said = element.speak('Still talking.')
    const list = document.createElement('div')
    document.body.append(list)
    list.append(element)
    await Promise.resolve()
    expect(element.speaking).toBe(true)
    vi.advanceTimersByTime(10_000)
    expect(await said).toBe(true)
  })

  it('tells a screen reader what it is and feels', () => {
    const element = make({ seed: 'ada', expression: 'side-eye' })
    expect(internals.get(element)).toEqual({ role: 'img', ariaLabel: 'Character, side-eye' })
    element.express('happy')
    expect(internals.get(element)!.ariaLabel).toBe('Character, happy')
  })

  it('never takes a seed or a label as markup', () => {
    const element = make({ seed: '<img src=x onerror=alert(1)>', expression: '"><script>', state: '<b>', size: '9;}*{color:red' })
    expect(element.shadowRoot!.innerHTML).not.toMatch(/<script|<img|onerror/)
    expect(element.size).toBe(64)
  })

  it('has a property for every attribute, as frameworks set whichever they find, and no method in the way', () => {
    const { observedAttributes, prototype } = customElements.get(TAG) as typeof CharacterElement
    for (const name of observedAttributes) {
      const { get, set } = Object.getOwnPropertyDescriptor(prototype, name)!
      expect([typeof get, typeof set], name).toEqual(['function', 'function'])
    }
  })
})
