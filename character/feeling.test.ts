// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { feeling } from '../api/feelings'
import * as catalog from '../src/lib/catalog'
import { EventReader } from './events'
import { FeelingReader } from './feeling'
import { answering, calling, samples } from './samples'
import { feelingPrompt, readFeeling, states, TAG, type CharacterElement } from '.'

HTMLElement.prototype.attachInternals = () => ({}) as ElementInternals

const everything = catalog.expressions.map(([id]) => id)
const offered = everything.filter((id) => id !== 'thinking')

/** A text in two pieces, at every place it can be split, and letter by letter. */
function splits(text: string): string[][] {
  return [...Array.from({ length: text.length - 1 }, (_, i) => [text.slice(0, i + 1), text.slice(i + 1)]), text.split(''), [text]]
}

/** What a list of events says and feels. */
function read(events: unknown[]) {
  const [events_, feelings] = [new EventReader(), new FeelingReader()]
  const steps = events.flatMap((event) => feelings.read(events_.read(event)))
  const objects = steps.filter((step) => typeof step !== 'string')
  return {
    states: steps.filter((step) => typeof step === 'string'),
    words: objects.flatMap((step) => ('words' in step ? step.words : [])).join(''),
    feelings: objects.flatMap((step) => ('feeling' in step ? step.feeling : [])),
  }
}

describe('reading a feeling off a text', () => {
  it('takes the marker off, with the space after it', () => {
    for (const gap of ['', ' ', '\n\n', ' \n']) {
      expect(readFeeling(`[feeling:worried]${gap}Don't do that.`)).toEqual({ feeling: 'worried', text: "Don't do that." })
    }
    expect(readFeeling('\n [Feeling: Side eye ] No')).toEqual({ feeling: 'side-eye', text: 'No' })
    expect(readFeeling('[feeling:excited]Yes')).toEqual({ feeling: 'omg', text: 'Yes' })
    // Indented code stays code.
    expect(readFeeling('[feeling:neutral]\n\n    npm test').text).toBe('    npm test')
  })

  it('tells neutral from nothing', () => {
    expect(readFeeling('[feeling:neutral] Hi')).toEqual({ feeling: 'neutral', text: 'Hi' })
    for (const text of ['Hi', '', undefined, null]) expect(readFeeling(text)).toEqual({ text: text ?? '' })
  })

  it('shows nothing of a marker that is still arriving, and only ever adds to what it shows', () => {
    const texts = ['[feeling:worried] Wait.', '[feeling:side-eye]\n\n  \n    code\n', '  [feeling:nonsense] Hm.', '[feeling:] Hm.', '[feelings] Hm.', '[1] Hm.', `[feeling:${'a'.repeat(40)}] Hm.`, '[feeling:sad [x]] Hm.']
    for (const text of texts) {
      let before = ''
      for (let i = 0; i <= text.length; i++) {
        const { text: now } = readFeeling(text.slice(0, i))
        expect(now.startsWith(before), `${text}, ${i}`).toBe(true)
        before = now
      }
      expect(readFeeling(text)).toEqual(readFeeling(text))
    }
    for (let i = 1; i <= '[feeling:worried]'.length; i++) expect(readFeeling('[feeling:worried]'.slice(0, i)).text).toBe('')
  })

  it('hides a whole marker with a word it does not know, and feels nothing', () => {
    for (const word of ['blorp', 'constructor', '<img src=x>', '喜び', 'omg (so) good', 'thinking', 'curious']) {
      expect(readFeeling(`[feeling:${word}] Hi`), word).toEqual({ text: 'Hi' })
    }
  })

  it('leaves a text alone that only begins like one, and holds back no more than it has to', () => {
    const texts = ['[1] First', '[x] done', '[[ -z $x ]]', '[link](https://example.com)', '[]', '[feeling] good', '[feeling:] good', '[feeling: ] good', '[feeling:a\nb] good', `[feeling:${'a'.repeat(33)}] good`, '{"a":1}', '    code', '# Title', '¿Qué?']
    for (const text of texts) {
      expect(readFeeling(text), text).toEqual({ text })
      const first = Array.from(text, (_, i) => readFeeling(text.slice(0, i + 1)).text).findIndex((shown) => shown.trim())
      expect(text.slice(0, first + 1), text).not.toMatch(/^\[(?!f).{2}/)
    }
  })

  it('leaves a marker alone anywhere but at the start', () => {
    for (const text of ['Use [feeling:happy] for that.', '`[feeling:happy]` is a section.']) expect(readFeeling(text)).toEqual({ text })
    expect(readFeeling('[feeling:neutral] [feeling:happy] is a section.')).toEqual({ feeling: 'neutral', text: '[feeling:happy] is a section.' })
  })

  it('does not slow down for a long text', () => {
    const start = performance.now()
    for (const text of ['[feeling:'.repeat(1e5), ' '.repeat(1e6), `[feeling:sad]${' \n'.repeat(5e5)}`, `[feeling:sad]${' \n'.repeat(5e5)}x`]) readFeeling(text)
    expect(performance.now() - start).toBeLessThan(500)
  })
})

describe('asking an agent for a feeling', () => {
  it('offers every feeling a reply can have, and each is one it would show', () => {
    const prompt = feelingPrompt()
    for (const id of offered) expect(prompt).toMatch(new RegExp(`[ ,]${id}\\b`))
    expect(prompt).not.toContain('thinking')
    for (const id of offered) expect(readFeeling(`[feeling:${id}] Hi`).feeling).toBe(id)
  })

  it('offers fewer when told to, always with neutral, and says nothing about the rest', () => {
    const prompt = feelingPrompt(['smile', 'worried'])
    expect(prompt).toContain('Choose from: neutral, smile, worried.')
    for (const id of offered.filter((id) => !['neutral', 'smile', 'worried'].includes(id))) expect(prompt).not.toMatch(new RegExp(`\\b${id}\\b`))
    expect(feelingPrompt([])).toContain('Choose from: neutral.')
    expect(() => feelingPrompt(['happy', 'blorp' as 'happy'])).toThrow('blorp')
    expect(() => feelingPrompt(['thinking' as 'happy'])).toThrow('thinking')
  })
})

describe('reading a feeling off a stream', () => {
  const said = 'It will rain.'
  const providers = (words: string[]) => Object.entries({ ...answering(words), Realtime: calling(words), 'Plain text': words })

  it('finds it wherever it is split, from every provider, and never gives any of it as words', () => {
    for (const marker of ['[feeling:worried] ', '[feeling:worried]\n\n', '\n[feeling:worried]']) {
      for (const words of splits(marker + said)) {
        for (const [provider, events] of providers(words)) {
          const { words: heard, feelings } = read(events)
          expect([heard.trim(), feelings], `${provider}, ${JSON.stringify(words)}`).toEqual([said, ['worried']])
        }
      }
    }
  })

  it('changes nothing without one, wherever that is split', () => {
    for (const text of [said, '[1] It will rain.', '[feeling good] Yes.', '[[ -z $x ]]', '  Hm.']) {
      for (const words of splits(text)) {
        for (const [provider, events] of providers(words)) {
          const { words: heard, feelings, states } = read(events)
          expect([heard, feelings], `${provider}, ${JSON.stringify(words)}`).toEqual([text, []])
          expect(states).toEqual(new EventReader() && events.flatMap(((reader) => (event: unknown) => reader.read(event))(new EventReader())).filter((step) => typeof step === 'string'))
        }
      }
    }
  })

  it('only counts at the start of the agent’s own text', () => {
    const marker = '[feeling:happy]'
    const cases: [string, unknown[]][] = [
      ['Later in the text', [{ type: 'text-start' }, { type: 'text-delta', delta: 'Hi. ' }, { type: 'text-delta', delta: marker }]],
      ['After another', [{ type: 'text-start' }, { type: 'text-delta', delta: '[feeling:sad]' }, { type: 'text-delta', delta: marker }]],
      ['Reasoning', [{ type: 'reasoning-delta', delta: marker }, { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: marker } }, { choices: [{ delta: { reasoning_content: marker } }] }]],
      ['Tool input', [{ type: 'tool-input-delta', inputTextDelta: marker }, { type: 'content_block_delta', delta: { type: 'input_json_delta', partial_json: marker } }, { type: 'TOOL_CALL_ARGS', delta: marker }]],
      ['A helper', [{ type: 'TEXT_MESSAGE_START', subagentRunId: 's' }, { type: 'TEXT_MESSAGE_CONTENT', delta: marker, subagentRunId: 's' }]],
      ['The person', [{ type: 'TEXT_MESSAGE_START', messageId: 'a', role: 'user' }, { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a', delta: marker }]],
      ['Another choice', [{ choices: [{ index: 1, delta: { content: marker } }] }]],
    ]
    for (const [name, events] of cases) expect(read(events).feelings, name).not.toContain('happy')
  })

  it('starts again after a tool, and with each text the provider divides it into', () => {
    const [before, after] = ['[feeling:neutral] Let me look.', '[feeling:worried] It broke.']
    const chat = (delta: object, finish_reason: string | null = null) => ({ choices: [{ index: 0, delta, finish_reason }] })
    const cases: [string, unknown[]][] = [
      ['Anthropic', [
        { type: 'message_start' }, { type: 'content_block_start', content_block: { type: 'text' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: before } },
        { type: 'content_block_start', content_block: { type: 'tool_use' } }, { type: 'message_delta', delta: { stop_reason: 'tool_use' } },
        { type: 'message_start' }, { type: 'content_block_start', content_block: { type: 'text' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: after } },
      ]],
      ['OpenAI, a message after a message', [
        { type: 'response.output_item.added', item: { type: 'message' } }, { type: 'response.output_text.delta', delta: before },
        { type: 'response.output_item.added', item: { type: 'message' } }, { type: 'response.output_text.delta', delta: after },
      ]],
      ['Chat Completions', [chat({ role: 'assistant', content: before }), chat({ tool_calls: [{}] }), chat({}, 'tool_calls'), chat({ role: 'assistant', content: after })]],
      ['AI SDK', [
        { type: 'start' }, { type: 'start-step' }, { type: 'text-start' }, { type: 'text-delta', delta: before }, { type: 'tool-input-start' },
        { type: 'start-step' }, { type: 'text-start' }, { type: 'text-delta', delta: after },
      ]],
      ['AG-UI in chunks', [
        { type: 'TEXT_MESSAGE_CHUNK', messageId: 'a', role: 'assistant', delta: before.slice(0, 5) }, { type: 'TEXT_MESSAGE_CHUNK', delta: before.slice(5) },
        { type: 'TEXT_MESSAGE_CHUNK', messageId: 'b', role: 'assistant', delta: after },
      ]],
    ]
    for (const [provider, events] of cases) {
      const { words, feelings } = read(events)
      expect([words, feelings], provider).toEqual(['Let me look.It broke.', ['neutral', 'worried']])
    }
  })

  it('forgets a marker that was cut off', () => {
    const tool = [{ type: 'tool-input-start' }, { type: 'start-step' }]
    const { words, feelings } = read([{ type: 'text-start' }, { type: 'text-delta', delta: '[feeling:wor' }, ...tool, { type: 'text-start' }, { type: 'text-delta', delta: 'Fine.' }])
    expect([words, feelings]).toEqual(['Fine.', []])
  })
})

describe('a character that shows it', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(async () => {
    document.body.replaceChildren()
    await Promise.resolve()
    const left = vi.getTimerCount()
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    expect(left).toBe(0)
  })

  function make(attributes: Record<string, string> = {}) {
    const element = document.createElement(TAG)
    for (const [name, value] of Object.entries({ seed: 'ada', ...attributes })) element.setAttribute(name, value)
    document.body.append(element)
    return element
  }
  const feels = (element: CharacterElement) => [element.state, element.expression, element.strength]
  const notice = (element: CharacterElement, events: unknown[]) => events.forEach((event) => element.notice(event))
  const reply = (text: string): object[] => [{ type: 'start' }, { type: 'text-start' }, { type: 'text-delta', delta: text }]
  const end = { type: 'finish', finishReason: 'stop' }
  const idle = ['idle', 'neutral', 1]

  it('feels it from the first word until it is idle again', () => {
    const element = make()
    notice(element, reply('[feeling:worried] Don’t.'))
    expect(feels(element)).toEqual(['speaking', 'worried', 1])
    element.notice(end)
    vi.advanceTimersByTime(2500)
    expect(feels(element)).toEqual(['done', 'worried', 1])
    vi.advanceTimersByTime(4000)
    expect(feels(element)).toEqual(idle)
  })

  it('ends without a smile when it said neutral, and with the usual one when it said nothing', () => {
    for (const [text, ...last] of [['[feeling:neutral] Fine.', 'neutral', 1], ['Fine.', 'smile', 0.5], ['[feeling:blorp] Fine.', 'smile', 0.5], ['[feeling:wor', 'smile', 0.5]] as const) {
      const element = make()
      notice(element, [...reply(text), end])
      vi.advanceTimersByTime(2500)
      expect(feels(element), text).toEqual(['done', ...last])
    }
  })

  it('says only the words, and one change of feeling for each', async () => {
    for (const words of splits('[feeling:worried] Don’t.').filter((_, i) => i % 6 === 0)) {
      const element = make()
      const events: unknown[] = []
      for (const type of ['expressionchange', 'speechend'] as const) element.addEventListener(type, ({ detail }) => events.push(detail))
      notice(element, answering(words).Anthropic)
      vi.advanceTimersByTime(2500)
      expect(events.slice(-2)).toEqual([{ expression: 'worried', strength: 1 }, { text: expect.stringMatching(/^ ?Don’t\.$/), finished: true }])
      element.remove()
      await Promise.resolve()
    }
  })

  it('does not inherit a feeling from the last answer, however that ended', async () => {
    const start = reply('[feeling:angry] No.')
    const endings: unknown[][] = [[], [end], [{ type: 'abort' }], [{ type: 'error' }], [{ type: 'finish', finishReason: 'content-filter' }], [{ type: 'tool-input-start' }], [{ type: 'text-delta', delta: ' [feeling:' }]]
    for (const ending of endings) {
      for (const wait of [0, 2500]) {
        const element = make()
        notice(element, [...start, ...ending])
        vi.advanceTimersByTime(wait)
        notice(element, reply('Yes.'))
        expect(feels(element), JSON.stringify([ending, wait])).toEqual(['speaking', 'neutral', 1])
        notice(element, [end])
        vi.advanceTimersByTime(2500)
        expect(feels(element)).toEqual(['done', 'smile', 0.5])
      }
    }
    // Nothing said that another was starting.
    const element = make()
    notice(element, [...start, end])
    element.notice({ type: 'text-delta', delta: 'Yes.' })
    expect(feels(element)).toEqual(['speaking', 'neutral', 1])
  })

  it('lets anything that went wrong win', () => {
    for (const [ending, state] of [[{ type: 'error' }, 'error'], [{ type: 'abort' }, 'cancelled'], [{ type: 'finish', finishReason: 'content-filter' }, 'refused']] as const) {
      const element = make()
      notice(element, [...reply('[feeling:happy] Yes!'), ending])
      const { expression, strength } = states[state]
      expect(feels(element)).toEqual([state, expression, strength ?? 1])
      expect(feels(element.feel('happy'))).toEqual([state, expression, strength ?? 1])
    }
  })

  it('goes on feeling it while it waits for approval, but not while it works', () => {
    const element = make()
    notice(element, reply('[feeling:worried] This deletes everything.'))
    element.notice({ type: 'tool-approval-request' })
    expect(feels(element)).toEqual(['needs-input', 'worried', 1])
    element.notice({ type: 'tool-approval-response', approved: true })
    expect(feels(element)).toEqual(['working', 'neutral', 1])
    notice(element, [{ type: 'text-start' }, { type: 'text-delta', delta: 'Deleted.' }])
    expect(feels(element)).toEqual(['speaking', 'neutral', 1])
  })

  it('keeps it through a text in several pieces, as when it cites something', () => {
    const block = (text: string) => [{ type: 'content_block_start', content_block: { type: 'text' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text } }]
    const element = make()
    notice(element, [{ type: 'message_start' }, ...block('[feeling:skeptical] The study says'), ...block(' it works'), ...block('.')])
    expect(element.expression).toBe('skeptical')
  })

  it('takes a feeling from anywhere else in the same way', () => {
    const element = make()
    element.enter('thinking').feel('worried', 0.6)
    expect(feels(element)).toEqual(['thinking', 'worried', 0.6])
    expect(feels(element.enter('speaking'))).toEqual(['speaking', 'worried', 0.6])
    expect(feels(element.enter('done'))).toEqual(['done', 'worried', 0.6])
    expect(feels(element.enter('idle'))).toEqual(idle)
    // Nothing is none, rather than neutral.
    expect(feels(element.enter('done').feel('neutral'))).toEqual(['done', 'neutral', 1])
    expect(feels(element.feel(undefined))).toEqual(['done', 'smile', 0.5])
    expect(feels(element.feel(null))).toEqual(['done', 'smile', 0.5])
    element.enter('speaking').feel('angry')
    element.states = { deploying: { lean: 1 } }
    expect(feels(element.enter('deploying'))).toEqual(['deploying', 'neutral', 1])
  })

  it('changes nothing for a word that is not a feeling, or one it cannot speak under', () => {
    const element = make({ state: 'speaking' }).feel('sad')
    for (const word of ['blorp', 'constructor', 'thinking', 'curious', '<b>']) expect(element.feel(word).expression, word).toBe('sad')
    expect(console.warn).toHaveBeenCalledTimes(3)
  })

  it('does not start over when told the same again', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const [often, once] = [make({ state: 'speaking' }), make({ state: 'speaking' })]
    const changed = vi.fn()
    often.addEventListener('expressionchange', changed)
    once.feel('angry')
    for (let i = 0; i < 10; i++) {
      often.feel('angry')
      vi.advanceTimersByTime(20)
    }
    const face = (element: CharacterElement) => element.shadowRoot!.querySelector('svg')!.innerHTML.replace(/\bc\d+-/g, '')
    // Not a comparison of the two, which would print both faces.
    expect(face(often) === face(once)).toBe(true)
    expect(changed).toHaveBeenCalledTimes(1)
  })

  it('lets express() win until the state changes, and the attribute for as long as it is there', () => {
    const element = make({ state: 'speaking' })
    element.express('laughing', 0.5).feel('worried')
    expect(feels(element)).toEqual(['speaking', 'laughing', 0.5])
    expect(feels(element.enter('done'))).toEqual(['done', 'worried', 1])
    element.enter('speaking', { expression: 'smile' }).feel('worried')
    expect(element.expression).toBe('smile')

    const own = make({ expression: 'smirk' })
    notice(own, [...reply('[feeling:worried] Don’t.')])
    const without = make({ expression: 'smirk' })
    notice(without, reply('Don’t.'))
    expect(feels(own)).toEqual(feels(without))
    own.expression = 'smirk'
    expect(own.feel('sad').expression).toBe('smirk')
    own.expression = null
    expect(own.expression).toBe('sad')
  })

  it('feels as strongly as the page says', () => {
    const element = make({ strength: '0.4' })
    notice(element, reply('[feeling:happy] Yes!'))
    expect(feels(element)).toEqual(['speaking', 'happy', 0.4])
    element.strength = null
    expect(feels(element)).toEqual(['speaking', 'happy', 1])
  })

  it('lingers as long as it is told, and not into another answer', () => {
    const finish = (element: CharacterElement) => {
      notice(element, [...reply('[feeling:happy] Yes!'), end])
      vi.advanceTimersByTime(2000)
    }
    const cases: [string, number][] = [['10', 10], ['0.5', 0.5], ['', 4], ['x', 4], ['-1', 0], ['0', 0], ['Infinity', Infinity]]
    for (const [linger, seconds] of cases) {
      const element = make({ linger })
      expect(element.linger).toBe(seconds)
      const seen: string[] = []
      element.addEventListener('statechange', ({ detail }) => seen.push(detail.state))
      notice(element, [...reply('[feeling:happy] Yes!'), end])
      while (element.state === 'speaking') vi.advanceTimersByTime(50)
      expect(seen.slice(0, 3), linger).toEqual(['thinking', 'speaking', 'done'])
      vi.advanceTimersByTime(Math.max(0, Math.min(seconds, 20) * 1000 - 100))
      expect(element.state, linger).toBe(seconds ? 'done' : 'idle')
      vi.advanceTimersByTime(200)
      expect(feels(element), linger).toEqual(seconds === Infinity ? ['done', 'happy', 1] : idle)
      element.remove()
    }
    const element = make()
    finish(element)
    notice(element, reply('[feeling:sad] No.'))
    vi.advanceTimersByTime(10_000)
    expect(feels(element)).toEqual(['speaking', 'sad', 1])
    // Told while it lingers, it counts from then.
    const told = make({ linger: 'Infinity' })
    finish(told)
    told.linger = 1
    vi.advanceTimersByTime(900)
    expect(told.state).toBe('done')
    vi.advanceTimersByTime(200)
    expect(told.state).toBe('idle')
    told.linger = 1
    expect(told.state).toBe('idle')
  })

  it('shows the latest of two streams, and nothing of a marker the other left half done', async () => {
    const element = make()
    const ask = async (...items: string[]) => {
      for await (const _ of element.follow((async function* () { yield* items })())) if (items.length === 1) break
    }
    await ask('[feeling:')
    expect(element.state).toBe('cancelled')
    await ask('angry] is how', ' it starts.')
    expect(feels(element)).toEqual(['speaking', 'neutral', 1])
  })

  it('feels the same however the app gets the answer', () => {
    // What useChat has of an answer with a tool in it: each text on its own.
    const parts = ['[feeling:neutral] Let me look.', '[feeling:worried] It broke.']
    const streamed = make()
    notice(streamed, [
      { type: 'start' }, { type: 'start-step' }, { type: 'text-start' }, { type: 'text-delta', delta: parts[0] }, { type: 'tool-input-start', toolCallId: 'a' },
      { type: 'tool-output-available', toolCallId: 'a' }, { type: 'start-step' }, { type: 'text-start' }, { type: 'text-delta', delta: parts[1] }, end,
    ])
    const status = make()
    status.notice('submitted').notice('streaming')
    for (const part of parts) for (let i = 1; i <= part.length; i++) status.feel(readFeeling(part.slice(0, i)).feeling)
    status.notice('ready')
    vi.advanceTimersByTime(2500)
    expect(feels(streamed)).toEqual(['done', 'worried', 1])
    expect(feels(status)).toEqual(feels(streamed))
  })

  it('has no marker in the samples, which are answers without one', () => {
    for (const events of Object.values(samples)) expect(read(events).feelings).toEqual([])
    for (const id of everything) expect(feeling(id)).toEqual({ id, known: true })
  })
})
