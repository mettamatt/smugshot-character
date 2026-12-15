/**
 * A character as an element, for any page or framework:
 *
 *   <smugshot-character seed="ada" expression="skeptical" strength="0.7"></smugshot-character>
 *
 * Attributes say what the page asks for, and setting one applies it. Methods do things in the moment,
 * and don't touch the attributes. The properties named after attributes give what is true right now,
 * whichever of the two it came from, and setting one sets the attribute.
 *
 * Attributes can come from anywhere and end up as markup, so ids are checked like the API's, and a
 * wrong one draws nobody, because it would otherwise draw someone else.
 */
import { readId, readSeed, writeId } from '../api/character'
import { feeling } from '../api/feelings'
import type { Avatar } from '../src/lib/avatar'
import { expressions, type Expression } from '../src/lib/catalog'
import { Character, type Look } from './character'
import { EventReader, isAbort, itemsOf, wasStopped, type Stream } from './events'
import { FeelingReader, type FeltStep } from './feeling'
import { isState, settle, states, type State, type StateDefaults } from './states'
import { isVoiceSource, type VoiceSource } from './voice'

/** An expression's id, or another word for one, such as "excited". */
export type Feeling = Expression | (string & {})

/** What a state does here instead of what it usually does. */
export interface StateSettings {
  expression?: Feeling
  strength?: number
  look?: Look
  /** How far it leans over its work, from 0 to 1. */
  lean?: number
  /** How far its eyes are shut, from 0 to 1. */
  shut?: number
}

export interface CharacterEvents {
  /** The app or agent is doing something else. The previous one is empty the first time. */
  statechange: CustomEvent<{ state: string; previous: string }>
  /** It feels something else, or feels it more or less. */
  expressionchange: CustomEvent<{ expression: Expression; strength: number }>
  /** It starts speaking. The duration is in milliseconds. Along with a stream there is none, and the text is only how it begins. With a voice there is no text either. */
  speechstart: CustomEvent<{ text: string; duration?: number }>
  /** It stops speaking, either at the end or cut off before it. The text is all of it. */
  speechend: CustomEvent<{ text: string; finished: boolean }>
}

const SIZE = 64

/** Seconds without anything happening until a character dozes off. */
const DOZE = 180

/** What it can doze off from. It stays awake for anyone who's waiting, and for anything that's wrong. */
const restful: ReadonlySet<string> = new Set(['', 'idle', 'cancelled'])

/** Seconds until a character that followed an answer to its end goes back to idle. */
const LINGER = 4

/** Timers can't wait longer than this, and would go off at once. */
const LONGEST = 2 ** 31 - 1

/** States that go on with the same answer, and so with how the agent feels about it. Any other ends that. */
const sameAnswer: ReadonlySet<string> = new Set<State>(['speaking', 'needs-input', 'done'])

/** States that say more than any feeling about an answer. */
const outranking: ReadonlySet<string> = new Set<State>(['error', 'refused', 'cancelled'])

/** States that nobody finishes a sentence in. */
const cutsOff: ReadonlySet<string> = new Set<State>(['thinking', 'error', 'refused', 'cancelled'])

/** States in which a voice that goes quiet didn't get to the end. */
const interrupted: ReadonlySet<string> = new Set<State>(['listening', 'error', 'refused', 'cancelled'])

/** Milliseconds it waits, once an answer is done, for a voice that hasn't started on it. */
const PATIENCE = 2000

/** What `useChat` in the Vercel AI SDK says it's doing, where that isn't a state already. */
const chatStatus: Record<string, State> = { submitted: 'thinking', streaming: 'speaking' }

/** A number of any kind a page might give, or nothing if it isn't one. */
function numberFrom(value: unknown): number | undefined {
  const n = value === null || value === undefined || value === '' ? NaN : Number(value)
  return Number.isFinite(n) ? n : undefined
}

const share = (value: unknown, otherwise: number) => Math.min(1, Math.max(0, numberFrom(value) ?? otherwise))
const strengthFrom = (value: unknown) => share(value, 1)

/** A point with anything that isn't a number taken as the middle, or anything else as it is. */
function lookFrom(target: Look): Look {
  if (target === null || target === 'user' || target instanceof Element) return target
  return { x: numberFrom(target.x) ?? 0, y: numberFrom(target.y) ?? 0 }
}

function expressionFrom(word: Feeling): Expression {
  const { id, known } = feeling(String(word))
  if (!known) console.warn(`smugshot-character: no feeling called "${word}", so showing neutral`)
  return id
}

/** Settings as a page gives them, checked. Leaves out whatever isn't given, so that it doesn't hide a default. */
function settingsFrom({ expression, strength, look, lean, shut }: StateSettings = {}): StateDefaults {
  return {
    ...(expression && { expression: expressionFrom(expression) }),
    ...(strength !== undefined && { strength: strengthFrom(strength) }),
    ...(look !== undefined && { look: lookFrom(look) }),
    ...(lean !== undefined && { lean: share(lean, 0) }),
    ...(shut !== undefined && { shut: share(shut, 0) }),
  }
}

/** Where there is no page, such as when a server renders one, importing this must still work. */
const Base = (globalThis.HTMLElement ?? class {}) as typeof HTMLElement

export class CharacterElement extends Base {
  static readonly observedAttributes = ['seed', 'character', 'expression', 'strength', 'state', 'size', 'motion', 'gaze', 'doze', 'linger']

  #character = new Character()
  #state = ''
  #reader = new EventReader()
  #feelings = new FeelingReader()
  #following = 0
  /** How the agent feels about its answer, if it or the app said. */
  #felt?: { expression: Expression; strength: number }
  /** The app asked for another expression, for as long as this state lasts. */
  #expressed = false
  /** It followed an answer to its end, and will go back to idle. */
  #lingering = false
  #afterglow = 0
  /** What it has said so far along with a stream, while it does. */
  #streamed?: { text: string }
  /** The app speaks for it, or told it to stop, so a stream's words leave its mouth alone. */
  #quiet = false
  /** The state it goes into once it has finished speaking, with whatever the app has asked for since. */
  #next?: { state: 'done' | 'thinking'; asked: StateSettings }
  #patience = 0
  #drowsy = 0
  #voice: VoiceSource | null = null
  /** Its voice has spoken since the last answer. */
  #heard = false
  #sheet = new CSSStyleSheet()
  #internals = this.attachInternals()

  constructor() {
    super()
    const root = this.attachShadow({ mode: 'open' })
    root.append(this.#character.svg)
    // Not a <style>, which a page's security policy may refuse.
    root.adoptedStyleSheets = [this.#sheet]
    this.#resize()
    // A page's own role or aria-label wins over these.
    this.#internals.role = 'img'
    this.#character.svg.setAttribute('aria-hidden', 'true')
    this.#describe()
  }

  /* ----- Who it is ----- */

  /** Any text but a code, which makes up the same person every time. */
  get seed(): string {
    return this.getAttribute('seed') ?? ''
  }
  set seed(text: string | null | undefined) {
    this.#set('seed', text)
  }

  /** Someone's short code, or written out, as the API's addresses do it. Wins over a seed. Read it to write out whoever this is. */
  get character(): string {
    return this.avatar ? writeId(this.avatar) : ''
  }
  set character(id: string | null | undefined) {
    this.#set('character', id)
  }

  /** Every choice that makes this person, or nothing if there's nobody here. */
  get avatar(): Avatar | undefined {
    return this.#character.avatar
  }

  /* ----- What it feels ----- */

  get expression(): Expression {
    return this.#character.feeling.expression
  }
  set expression(word: Feeling | null | undefined) {
    this.#set('expression', word)
  }

  /** From 0, neutral, to 1, the full feeling. */
  get strength(): number {
    return this.#character.feeling.strength
  }
  set strength(strength: number | string | null | undefined) {
    this.#set('strength', strength)
  }

  /** Show this now, whatever else it feels, until its state changes. */
  express(word: Feeling, strength: number = 1): this {
    const asked = { expression: expressionFrom(word), strength: strengthFrom(strength) }
    this.#stir()
    this.#keep(asked)
    this.#expressed = true
    return this.#changing(() => this.#character.express(asked.expression, asked.strength))
  }

  /**
   * How the agent feels about the answer it's giving, for as long as it gives it, and until it's idle again.
   * Neutral is a feeling too, and nothing is none, which leaves its face to its state. A word that isn't a
   * feeling changes nothing, because these come from a model.
   */
  feel(word: Feeling | null | undefined, strength: number = 1): this {
    const { id, known } = feeling(String(word || 'neutral'))
    if (!known) console.warn(`smugshot-character: no feeling called "${word}", so it goes on as it was`)
    // It would have to speak under a thought bubble.
    if (!known || id === 'thinking' || outranking.has(this.#state) || !(word || this.#felt)) return this
    this.#stir()
    this.#felt = word ? { expression: id, strength: strengthFrom(strength) } : undefined
    if (this.#expressed || this.hasAttribute('expression')) return this
    const { expression, strength: share } = this.#usual
    return this.#changing(() => this.#character.express(expression ?? 'neutral', share))
  }

  /* ----- What it does ----- */

  /** Look at a point from -1 to 1 each way, anything on the page, the person in front of it ('user'), or nowhere in particular (null). */
  look(target: Look): this {
    const look = lookFrom(target)
    this.#stir()
    this.#keep({ look })
    this.#character.look(look)
    return this
  }

  /**
   * Move the mouth in the rhythm of a text. Gives whether it got to the end, rather than being cut off.
   * Wins over the words of a stream, until that starts another answer.
   */
  speak(text: string): Promise<boolean> {
    this.#quiet = true
    this.#stir()
    return new Promise((resolve) => {
      const duration = this.#character.speak(text, (finished) => {
        this.#spoken(text, finished)
        resolve(finished)
      })
      this.#tell('speechstart', { text, duration })
    })
  }

  /** Stop speaking, also along with a stream, until that starts another answer. */
  stopSpeaking(): this {
    this.#quiet = true
    this.#character.stopSpeaking()
    return this
  }

  /**
   * What it sounds like: a MediaStream, something that plays, or an AudioNode of the app's. Its mouth then
   * follows how loud that is, rather than the words of a stream. It only listens, so the app still plays it.
   */
  get voice(): VoiceSource | null {
    return this.#voice
  }
  set voice(source: VoiceSource | null | undefined) {
    if (source && !isVoiceSource(source)) {
      console.warn("smugshot-character: a voice has to be a MediaStream, an audio or video element, or an AudioNode, so it can't hear this", source)
    }
    const voice = isVoiceSource(source) ? source : null
    // Frameworks set things again that haven't changed.
    if (voice === this.#voice) return
    this.#voice = voice
    this.#character.listenTo(voice, () => {
      this.#heard = true
      this.#stir()
      clearTimeout(this.#patience)
      this.#tell('speechstart', { text: '' })
      return (finished) => this.#spoken('', finished && !interrupted.has(this.#state))
    })
  }

  get speaking(): boolean {
    return this.#character.speaking
  }

  blink(): this {
    this.#character.blink()
    return this
  }

  /* ----- What the app is doing ----- */

  /** The last state entered, or nothing. */
  get state(): string {
    return this.#state
  }
  set state(name: string | null | undefined) {
    this.#set('state', name)
  }

  /** What this one does in some states instead of what everyone does. Any name will do, so an app can add its own. */
  states: Record<string, StateSettings> = {}

  /** Takes on a state's defaults, with anything given here on top. */
  enter(name: string, overrides?: StateSettings): this {
    if (!isState(name) && !Object.hasOwn(this.states, name)) {
      console.warn(`smugshot-character: no state called "${name}". There are: ${Object.keys({ ...states, ...this.states }).join(', ')}`)
    }
    clearTimeout(this.#afterglow)
    this.#lingering = false
    // Speaking again after the end is another answer.
    const another = !sameAnswer.has(name) || (name === 'speaking' && (this.#state === 'done' || this.#next))
    const leftover = another && this.#felt
    if (another) this.#felt = undefined
    this.#next = undefined
    clearTimeout(this.#patience)
    // It can look at its work while it finishes a sentence, but it doesn't speak under a thought bubble.
    if (this.#streamed && name !== 'speaking') {
      if (cutsOff.has(name)) this.#character.stopSpeaking()
      else this.#character.conclude()
    }
    const previous = this.#state
    this.#state = name
    const { expression, strength, look, lean, shut } = settle(this.#usual, settingsFrom(overrides))
    this.#expressed = Boolean(overrides?.expression)
    this.#changing(() => {
      // A state of the app's own may say nothing about a face, but that's no reason to go on feeling the last answer.
      if (expression || leftover) this.#character.express(expression ?? 'neutral', strength)
      if (look !== undefined) this.#character.look(look)
    })
    this.#character.hold(lean ?? 0, shut)
    this.#describe()
    this.#restUntilDrowsy()
    if (name !== previous) this.#tell('statechange', { state: name, previous })
    return this
  }

  /**
   * Goes through what an AI streams, giving it on unchanged, while the character shows what it's doing and
   * speaks the answer:
   *
   *   for await (const event of character.follow(stream)) { … }
   *
   * It takes the events of the providers in `events.ts`, or plain text. The latest stream wins, and an
   * older one still gives everything on but no longer moves the face.
   *
   * It's done once the mouth is, which is up to a couple of seconds after the last event.
   */
  async *follow<T>(stream: Stream<T>): AsyncGenerator<T, void, undefined> {
    const turn = ++this.#following
    const reader = new EventReader()
    const feelings = new FeelingReader()
    const take = (...steps: FeltStep[]) => {
      if (turn === this.#following) this.#take(steps)
    }
    const underway = () => reader.last === undefined || ['thinking', 'working', 'speaking'].includes(reader.last)
    let finished = false
    // A question has been asked, even if the answer hasn't begun.
    take('thinking')
    try {
      for await (const item of itemsOf(stream)) {
        take(...feelings.read(reader.read(item)))
        yield item
      }
      finished = true
      if (underway() && wasStopped(stream)) take('cancelled')
      // Plain text just ends. One that ends while using a tool has left that to the app.
      else if (underway() && reader.last !== 'working') take('done')
    } catch (error) {
      finished = true
      take(isAbort(error) ? 'cancelled' : 'error')
      throw error
    } finally {
      // The app stopped reading partway.
      if (!finished && underway()) take('cancelled')
    }
  }

  /**
   * Shows what one event means, for events that come one at a time. Also takes a state, or a status from
   * the AI SDK's `useChat`. Events that mean nothing here change nothing.
   */
  notice(event: unknown): this {
    if (typeof event !== 'string') {
      this.#take(this.#feelings.read(this.#reader.read(event)))
      return this
    }
    // Ready is what `useChat` is both before it starts and after it finishes.
    if (event === 'ready') {
      if (['thinking', 'working', 'speaking'].includes(this.#state)) this.#witness('done')
      return this
    }
    const state = Object.hasOwn(chatStatus, event) ? chatStatus[event] : event
    if (state !== this.#state || this.#next) this.#witness(state)
    return this
  }

  /* ----- How it's shown ----- */

  /** Pixels across, unless the page's own styles say otherwise. */
  get size(): number {
    const size = numberFrom(this.getAttribute('size')) ?? SIZE
    return size > 0 ? size : SIZE
  }
  set size(size: number | string | null | undefined) {
    this.#set('size', size)
  }

  /** 'reduce' holds it still and 'full' lets it move, whatever the system's setting, which 'auto' follows. */
  get motion(): 'auto' | 'reduce' | 'full' {
    const motion = this.getAttribute('motion')
    return motion === 'reduce' || motion === 'full' ? motion : 'auto'
  }
  set motion(motion: 'auto' | 'reduce' | 'full' | null | undefined) {
    this.#set('motion', motion)
  }

  /** Where its eyes go when nothing tells them: to the 'pointer', or on 'auto' nowhere in particular. */
  get gaze(): 'auto' | 'pointer' {
    return this.getAttribute('gaze') === 'pointer' ? 'pointer' : 'auto'
  }
  set gaze(gaze: 'auto' | 'pointer' | null | undefined) {
    this.#set('gaze', gaze)
  }

  /** Seconds without anything happening until it dozes off. At 0, or anything that isn't a number, it never does. */
  get doze(): number {
    const doze = this.getAttribute('doze')
    return doze ? Math.max(0, numberFrom(doze) ?? 0) : DOZE
  }
  set doze(seconds: number | string | null | undefined) {
    this.#set('doze', seconds)
  }

  /** Seconds it stays done after an answer it followed. Infinity is until something else happens. */
  get linger(): number {
    const linger = this.getAttribute('linger')
    return linger?.trim() === 'Infinity' ? Infinity : Math.max(0, numberFrom(linger) ?? LINGER)
  }
  set linger(seconds: number | string | null | undefined) {
    this.#set('linger', seconds)
  }

  /* ----- The page ----- */

  connectedCallback() {
    this.#character.start()
    this.#restUntilDrowsy()
  }

  disconnectedCallback() {
    // Moving an element takes it off the page and puts it back, which shouldn't cut it off mid-sentence.
    queueMicrotask(() => {
      if (this.isConnected) return
      this.#character.stop()
      this.#goOn()
      if (this.#lingering) this.enter('idle')
      clearTimeout(this.#drowsy)
    })
  }

  attributeChangedCallback(name: string, before: string | null, value: string | null) {
    switch (name) {
      case 'seed':
      case 'character':
        // Frameworks set things again that haven't changed, and working out who someone is takes a while.
        if (value !== before) this.#identify()
        break
      case 'expression':
      case 'strength':
        this.#feelAsAsked()
        break
      case 'state':
        // Set again as it was, that's no reason to wake up.
        if (value !== before || this.#state !== 'dozing') this.enter(value || 'idle', this.#asked)
        break
      case 'size':
        this.#resize()
        break
      case 'motion':
        this.#character.setReducedMotion({ auto: undefined, reduce: true, full: false }[this.motion])
        break
      case 'gaze':
        this.#character.watchPointer(this.gaze === 'pointer' ? () => this.#stir() : undefined)
        break
      case 'doze':
        this.#restUntilDrowsy()
        break
      case 'linger':
        if (this.#lingering) this.#wind()
    }
  }

  /* ---------- Inside ---------- */

  #set(name: string, value: unknown) {
    if (value === null || value === undefined) this.removeAttribute(name)
    else this.setAttribute(name, String(value))
  }

  #tell<K extends keyof CharacterEvents>(type: K, detail: CharacterEvents[K]['detail']) {
    this.dispatchEvent(new CustomEvent(type, { detail }))
  }

  /** What its state and the agent's feeling do to it, before the app asks for anything else. */
  get #usual(): StateDefaults {
    const own = Object.hasOwn(this.states, this.#state) ? this.states[this.#state] : undefined
    const usual = settle(isState(this.#state) ? states[this.#state as State] : {}, settingsFrom(own))
    // The page's own expression wins, and its strength goes for the agent's feelings too.
    return this.#felt && !this.hasAttribute('expression') ? settle(usual, { ...this.#felt, ...settingsFrom(this.#asked) }) : usual
  }

  /** Something happened, which wakes it, or keeps it awake. */
  #stir() {
    if (this.#state === 'dozing') this.enter('idle')
    else this.#restUntilDrowsy()
  }

  /** It dozes off only when nobody has asked anything of it, so never out of a feeling or a look. */
  #restUntilDrowsy() {
    clearTimeout(this.#drowsy)
    if (!this.isConnected || !this.doze || !restful.has(this.#state)) return
    this.#drowsy = window.setTimeout(() => {
      const free = this.expression === 'neutral' && !this.#character.busy
      if (free) this.enter('dozing')
    }, Math.min(this.doze * 1000, LONGEST))
  }

  #take(steps: FeltStep[]) {
    for (const step of steps) {
      if (typeof step === 'string') this.#witness(step)
      else if ('feeling' in step) this.feel(step.feeling)
      else this.#hear(step.words)
    }
  }

  /** Enters a state because of something that happened, rather than because the page said so. */
  #witness(state: string) {
    if (state === 'speaking') this.#quiet = false
    // Another answer, unless its voice is still on this one.
    if ((state === 'speaking' || state === 'thinking') && !this.#character.hearing) this.#heard = false
    if (state === 'done') {
      if (this.#streamed) this.#character.conclude()
      // What says the answer may only now be getting the words.
      const waiting = this.#voice && this.isConnected && this.#state === 'speaking' && !this.#heard
      this.#heard = false
      if (this.speaking || waiting) {
        this.#next ??= { state, asked: {} }
        this.#next.state = state
        if (!this.speaking) this.#patience = window.setTimeout(() => this.#goOn(), PATIENCE)
      } else this.#finish()
    } else if (state === 'thinking' && this.#character.hearing) {
      // A real voice goes on until it's finished, and nobody speaks under a thought bubble.
      this.#next = { state, asked: {} }
    } else this.enter(state)
  }

  /** Goes into the state that was waiting for it to finish speaking. */
  #goOn() {
    const next = this.#next
    if (!next) return
    if (next.state === 'done') this.#finish(next.asked)
    else this.enter(next.state, next.asked)
  }

  #finish(asked?: StateSettings) {
    this.enter('done', asked)
    // Whoever heard that may already have done something else.
    if (this.#state !== 'done') return
    this.#wind()
  }

  /** Goes back to idle after a while, or at once. */
  #wind() {
    clearTimeout(this.#afterglow)
    this.#lingering = true
    const { linger } = this
    // Off the page, nothing waits.
    if (!linger || !this.isConnected) this.enter('idle')
    else if (linger < Infinity) this.#afterglow = window.setTimeout(() => this.enter('idle'), Math.min(linger * 1000, LONGEST))
  }

  /** More words of an answer. There's one speech for all of it, however slowly they come. */
  #hear(words: string) {
    if (this.#streamed) {
      this.#streamed.text += words
      this.#character.say(words)
      return
    }
    if (this.#voice || this.#quiet || this.speaking || !this.isConnected || !words.trim()) return
    const streamed = (this.#streamed = { text: words })
    this.#character.say(words, (finished) => {
      this.#streamed = undefined
      this.#spoken(streamed.text, finished)
    })
    this.#tell('speechstart', { text: words })
  }

  #spoken(text: string, finished: boolean) {
    this.#tell('speechend', { text, finished })
    this.#stir()
    if (!this.speaking) this.#goOn()
  }

  /** What the app asks for before the next state still holds in it. */
  #keep(asked: StateSettings) {
    if (this.#next) Object.assign(this.#next.asked, asked)
  }

  #identify() {
    const id = this.getAttribute('character')
    const name = id || this.seed
    if (!name) return void this.#character.become(undefined)
    const read = id ? readId(id) : readSeed(name)
    if ('problems' in read) {
      console.error(`smugshot-character: can't draw "${name}"`, ...read.problems.map(({ option, message }) => `\n${option}: ${message}`))
    }
    this.#character.become('avatar' in read ? read.avatar : undefined)
  }

  /** The feeling the attributes ask for. They win over a state's, whichever was set first. */
  get #asked(): StateSettings {
    const expression = this.getAttribute('expression')
    const strength = this.getAttribute('strength')
    return { ...(expression && { expression }), ...(strength && { strength: strengthFrom(strength) }) }
  }

  /** Only the feeling, so that changing it doesn't also change where it looks. */
  #feelAsAsked() {
    const asked = settingsFrom(this.#asked)
    this.#stir()
    this.#keep(asked)
    this.#expressed = false
    const settings = settle(this.#usual, asked)
    this.#changing(() => this.#character.express(settings.expression ?? 'neutral', settings.strength))
  }

  #changing(change: () => void): this {
    const before = this.#character.feeling
    change()
    const now = this.#character.feeling
    if (now.expression !== before.expression || now.strength !== before.strength) {
      this.#describe()
      this.#tell('expressionchange', now)
    }
    return this
  }

  /** What a screen reader says, for a page that doesn't say who this is. */
  #describe() {
    const [, label] = expressions.find(([id]) => id === this.expression)!
    this.#internals.ariaLabel = `Character, ${this.#state === 'dozing' ? 'dozing' : label.toLowerCase()}`
  }

  #resize() {
    this.#sheet.replaceSync(
      `:host{display:inline-block;width:${this.size}px;aspect-ratio:1;overflow:clip;vertical-align:middle}` +
        ':host([hidden]){display:none}svg{display:block;width:100%;height:100%}',
    )
  }
}

export interface CharacterElement {
  addEventListener<K extends keyof CharacterEvents>(
    type: K,
    listener: (this: CharacterElement, event: CharacterEvents[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void
  addEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: CharacterElement, event: HTMLElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void
  removeEventListener<K extends keyof CharacterEvents>(
    type: K,
    listener: (this: CharacterElement, event: CharacterEvents[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void
  removeEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: CharacterElement, event: HTMLElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void
}
