/**
 * A character that stays alive on a page: it blinks, glances around, looks where it's told, moves
 * between expressions and speaks. This is what `element.ts` puts on a page as an element.
 *
 * Three things are controlled separately and combine:
 *  - identity: who it is (`become`),
 *  - expression: what it feels, at a strength (`express`),
 *  - behavior: where it looks, whether it leans over its work or speaks, and blinking and glancing on its own
 *    (`look`, `watchPointer`, `hold`, `speak`, `say`, `listenTo`).
 *
 * What an app is doing sets defaults for the last two, in `states.ts`.
 *
 * It draws only while something moves. Between moves, timers wait for the next blink or glance. Nothing
 * runs before `start`, after `stop`, or on its own while out of sight. With reduced motion, changes
 * happen at once and nothing moves on its own.
 */
import { colorStyle, picture, viewBox, type Avatar } from '../src/lib/avatar'
import type { Expression } from '../src/lib/catalog'
import { between, poses, type Pose } from '../src/lib/expressions'
import { pace, Speech } from './speech'
import { Voice, type VoiceSource } from './voice'

/* ---------- Timing ---------- */

const clamp = (n: number, low = 0, high = 1) => Math.min(high, Math.max(low, n))
const inOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
const out = (t: number) => 1 - (1 - t) ** 3
const random = (low: number, high: number) => low + Math.random() * (high - low)

/** Milliseconds. Brows and eyes lead, and the mouth follows a little later, as faces do. */
export const timing = {
  eyes: 220,
  mouth: 340,
  /** A glance: quick, and a little longer the further it goes. */
  glance: 90,
  glancePerUnit: 60,
  /** The head follows the eyes, more slowly. */
  lean: 520,
  /** Leaning over its work, and sitting up again, which waits a moment so that quick tools don't make it bob. */
  leanOver: 700,
  sitUpAfter: 500,
  /** Dozing off, and waking up. */
  doze: 2200,
  wake: 200,
  /** Between nods while asleep, how long one takes, and coming back up from it. */
  nodEvery: [6000, 12000],
  nod: 1100,
  nodBack: 450,
  /** How often it looks again for the pointer, and how long one that's still is worth looking at. */
  pointer: 80,
  pointerStill: 4000,
  blinkClose: 70,
  blinkShut: 40,
  blinkOpen: 120,
  /** Between blinks. People blink every three or four seconds. */
  blinkEvery: [2400, 5600],
  winkClose: 80,
  winkShut: 100,
  winkOpen: 150,
  winkEvery: [8000, 14000],
  /** Between small glances on their own. */
  glanceEvery: [2500, 6000],
}

const WINK_DURATION = timing.winkClose + timing.winkShut + timing.winkOpen
const BLINK_DURATION = timing.blinkClose + timing.blinkShut + timing.blinkOpen

/** How far the eyes go, in canvas units, for a look of 1. Side-eye goes 5. */
const REACH = { x: 4.2, y: 3.4 }
/** How far the head leans with the eyes, in degrees and canvas units, for a look of 1. */
const LEAN = { turn: 1.6, shift: 1.2 }
/**
 * Leaning all the way over its work: degrees to the side it looks, canvas units down, and what that does to
 * the face. Every head already tilts left, so it takes more to lean right.
 */
const OVER = { left: -4.2, right: 8, down: 9, lids: 1.6, cheeks: -0.4, brows: 1.3, level: 0.7, width: 0.86 }

/** How much further its head falls when it nods in its sleep. */
const NOD = 0.4
/** Pixels from its edge at which the pointer is as far to the side as it can look. */
const POINTER_REACH = 160
/** An expression that looks this far away itself, such as thinking, goes on doing so. */
const OWN_GAZE = 2

const KEYS = Object.keys(poses.neutral) as (keyof Pose)[]
const MOUTH: ReadonlySet<keyof Pose> = new Set(['level', 'corners', 'width', 'tilt', 'lift', 'drop', 'round', 'teeth', 'tongue'])
const GAZE: ReadonlySet<keyof Pose> = new Set(['gazeX', 'gazeY'])

/** Numbers that move from where they are to where they're going, over a time. */
class Channel {
  private from: number[]
  private to: number[]
  private start = 0
  private duration = 0
  constructor(
    values: number[],
    private ease = inOut,
  ) {
    this.from = values
    this.to = values
  }
  value(now: number): number[] {
    const t = this.duration ? clamp((now - this.start) / this.duration) : 1
    const eased = this.ease(t)
    return this.to.map((to, i) => this.from[i] + (to - this.from[i]) * eased)
  }
  go(to: number[], duration: number, now: number, wait = 0) {
    this.from = this.value(now)
    this.to = to
    this.start = now + wait
    this.duration = duration
  }
  get target() {
    return this.to
  }
  moving(now: number) {
    return now < this.start + this.duration
  }
}

/* ---------- The character ---------- */

/** A point from -1 to 1 each way, something on the page, the person in front of the screen, or nowhere in particular. */
export type Look = { x: number; y: number } | Element | 'user' | null

interface Utterance {
  /** All of it at once, in pieces, or only heard. */
  from: 'text' | 'pieces' | 'voice'
  /** Until it has been said. There's none while more of it may come. */
  timer: number
  done?: (finished: boolean) => void
}

let count = 0

export class Character {
  readonly svg: SVGSVGElement
  private who?: Avatar
  private readonly scope = `c${++count}`
  private reducedOverride?: boolean
  private readonly reducedQuery = matchMedia('(prefers-reduced-motion: reduce)')

  private upper: Channel
  private mouth: Channel
  private gaze = new Channel([0, 0], out)
  private lean = new Channel([0, 0], inOut)
  /** How far over its work, and how many degrees that turns it. */
  private over = new Channel([0, 0], inOut)
  private leaning = 0
  private shut = new Channel([0], inOut)
  /** The pointer while it's worth looking at, and what to tell when it moves. */
  private pointer?: { x: number; y: number }
  private pointerMoved?: () => void
  private pointerTimers = { look: 0, still: 0 }
  private watching?: AbortController
  private blinkStart = -Infinity
  private winkStart = -Infinity
  private speech = new Speech()
  private utterance?: Utterance
  private voice?: Voice
  private looking: Look = null
  private expression: Expression = 'neutral'
  private strength = 1
  private idleOffset: [number, number] = [0, 0]

  private running = false
  private frame = 0
  /** Nothing moves on its own while scrolled out of sight. */
  private visible = true
  private observer?: IntersectionObserver
  private timers = new Set<number>()
  private markup = ''
  private signature = ''
  private elements: Element[] = []
  private attributes: string[] = []

  constructor() {
    const rest = poses.neutral
    this.upper = new Channel(KEYS.filter((k) => !MOUTH.has(k) && !GAZE.has(k)).map((k) => rest[k]))
    this.mouth = new Channel(KEYS.filter((k) => MOUTH.has(k)).map((k) => rest[k]))
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    this.svg.setAttribute('viewBox', viewBox('close'))
  }

  /* ----- Identity ----- */

  get avatar() {
    return this.who
  }

  /** Be someone, in their frame, or nobody, which draws nothing. What they feel and where they look stay as they were. */
  become(avatar: Avatar | undefined): this {
    this.who = avatar
    this.svg.setAttribute('viewBox', viewBox(avatar?.frame ?? 'close'))
    // Through the style object, because a page's security policy may refuse a style attribute.
    this.svg.style.cssText = avatar ? colorStyle(avatar) : ''
    return this.wake()
  }

  /* ----- On and off the page ----- */

  start(): this {
    if (this.running) return this
    // Only now is it somewhere, to look at anything from.
    if (this.looking instanceof Element) this.glanceTo(this.gazeOf(this.looking), performance.now())
    this.running = true
    this.visible = true
    this.voice?.start()
    this.watch()
    this.reducedQuery.addEventListener('change', this.motionChanged)
    if (typeof IntersectionObserver === 'function') {
      this.observer = new IntersectionObserver((entries) => (this.visible = entries[entries.length - 1].isIntersecting))
      this.observer.observe(this.svg)
    }
    this.draw(performance.now())
    this.schedule(true)
    return this.wake()
  }

  /** Lets go of everything, so a character taken off the page costs nothing. It can start again. */
  stop(): this {
    this.running = false
    this.voice?.stop()
    this.unwatch()
    this.stopSpeaking()
    this.reducedQuery.removeEventListener('change', this.motionChanged)
    this.observer?.disconnect()
    this.observer = undefined
    this.clearTimers()
    this.winkStart = -Infinity
    cancelAnimationFrame(this.frame)
    this.frame = 0
    return this
  }

  /* ----- Expression ----- */

  private get winking() {
    return this.expression === 'wink' && this.strength > 0
  }

  express(expression: Expression, strength = 1): this {
    // Asked again for the same, it's on its way there, and starting over would slow it down.
    if (expression === this.expression && strength === this.strength) return this
    const wasWinking = this.winking
    this.expression = expression
    this.strength = strength
    const now = performance.now()
    const pose = this.poseOf(expression, strength)
    // Keep the smile between winks. The eyelid and its brow move together in pose().
    const rest = expression === 'wink' ? { ...pose, wink: 0, browRight: 0 } : pose
    const fast = this.instant ? 0 : 1
    this.upper.go(KEYS.filter((k) => !MOUTH.has(k) && !GAZE.has(k)).map((k) => rest[k]), timing.eyes * fast, now)
    this.mouth.go(KEYS.filter((k) => MOUTH.has(k)).map((k) => pose[k]), timing.mouth * fast, now)
    // An expression's own gaze, such as looking up to think, applies when told to look nowhere in particular.
    if (this.looking === null) this.glanceTo(this.gazeOf(null), now)
    if (wasWinking !== this.winking && !this.asleep) this.schedule(true)
    return this.wake()
  }

  get feeling() {
    return { expression: this.expression, strength: this.strength }
  }

  /* ----- Behavior ----- */

  look(target: Look): this {
    this.looking = target
    this.idleOffset = [0, 0]
    this.glanceTo(this.gazeOf(target), performance.now())
    return this.wake()
  }

  /** How far it leans over its work and how far its eyes are shut, from 0 to 1. Goes with any feeling. */
  hold(lean: number, shut = 0): this {
    const was = this.leaning
    const slept = this.asleep
    const side = this.tipOf(lean)
    const turned = side !== this.over.target[1]
    this.leaning = lean
    if (shut !== this.shut.target[0]) {
      this.shut.go([shut], this.instant ? 0 : shut ? timing.doze : timing.wake, performance.now())
      this.schedule()
      // Blinking at the light.
      if (slept && !this.asleep && !this.instant) this.after(timing.wake + 150, () => this.blink())
    }
    if (lean === was && !turned && !slept) return this.wake()
    if (this.asleep) return this.tip(lean, timing.doze)
    return this.tip(lean, slept ? timing.leanOver / 2 : timing.leanOver, lean < was && !slept ? timing.sitUpAfter : 0)
  }

  private get asleep() {
    return this.shut.target[0] > 0.5
  }

  /** Degrees it turns for a lean, to the side it's looking. */
  private tipOf(lean: number) {
    return lean * (this.gaze.target[0] > 0 ? OVER.right : OVER.left)
  }

  private tip(lean: number, duration: number, wait = 0): this {
    const still = this.instant
    this.over.go([lean, this.tipOf(lean)], still ? 0 : duration, performance.now(), still ? 0 : wait)
    return this.wake()
  }

  /** Look at the pointer whenever there's nothing else to look at. `moved` is called as it moves. Give nothing to stop. */
  watchPointer(moved?: () => void): this {
    this.unwatch()
    this.pointerMoved = moved
    if (this.running) this.watch()
    this.lookNowhere()
    return this
  }

  private watch() {
    if (!this.pointerMoved) return
    this.watching = new AbortController()
    // First, because a page may keep these events from going further.
    const options = { capture: true, passive: true, signal: this.watching.signal }
    const timers = this.pointerTimers
    const lookAgain = () => {
      timers.look = 0
      this.pointerMoved?.()
      this.lookNowhere()
    }
    const lose = () => {
      clearTimeout(timers.still)
      this.pointer = undefined
      this.lookNowhere()
    }
    const see = ({ clientX, clientY }: PointerEvent) => {
      this.pointer = { x: clientX, y: clientY }
      clearTimeout(timers.still)
      timers.still = window.setTimeout(lose, timing.pointerStill)
      timers.look ||= window.setTimeout(lookAgain, timing.pointer)
    }
    window.addEventListener('pointermove', see, options)
    window.addEventListener('pointerdown', see, options)
    document.documentElement.addEventListener('pointerleave', lose, { signal: this.watching.signal })
  }

  private unwatch() {
    this.watching?.abort()
    clearTimeout(this.pointerTimers.look)
    clearTimeout(this.pointerTimers.still)
    this.pointerTimers.look = 0
    this.pointer = undefined
  }

  /** Wherever its eyes go when nothing has told them where, if they're free to. */
  private lookNowhere() {
    if (this.looking !== null || this.instant || this.asleep || !this.visible) return
    this.idleOffset = [0, 0]
    this.glanceTo(this.gazeOf(null), performance.now())
    this.wake()
  }

  /**
   * Speak a text, moving the mouth in its rhythm. Calls `done` when it ends, with whether it got to the
   * end rather than being cut off. Returns how long it takes, in milliseconds.
   */
  speak(text: string, done?: (finished: boolean) => void): number {
    const now = performance.now()
    const cut = this.begin('text', done, now)
    this.speech.add(text, now)
    const duration = this.finishAfterLastWord(now)
    cut?.(false)
    return duration
  }

  /**
   * Speak something that comes in pieces, until `conclude`. It skips words to keep up, and waits with its
   * mouth closed when there are none. `done` is as for `speak`, and only the first piece's counts.
   */
  say(piece: string, done?: (finished: boolean) => void): this {
    const now = performance.now()
    const cut = this.utterance?.from === 'pieces' ? undefined : this.begin('pieces', done, now)
    // It may have been concluded, and then gone on after all.
    clearTimeout(this.utterance!.timer)
    this.speech.add(piece, now)
    this.wake()
    cut?.(false)
    return this
  }

  /** No more pieces follow, so it stops once it has said the last, which is soon or now. */
  conclude(): this {
    if (this.utterance?.from !== 'pieces') return this
    if (this.finishAfterLastWord(performance.now()) <= 0) this.finishSpeaking(true)
    return this
  }

  /**
   * Speak whenever a voice does, as loudly, or stop listening to one. `started` gives what to call when
   * that ends, with whether it got to the end. Cut off, it stays quiet until the voice has paused.
   */
  listenTo(source: VoiceSource | null, started?: () => Utterance['done']): this {
    this.voice?.stop()
    this.voice = source ? new Voice(source, (sounding, finished) => this.follow(sounding, finished, started)) : undefined
    if (this.running) this.voice?.start()
    return this
  }

  private follow(sounding: boolean, finished: boolean, started?: () => Utterance['done']) {
    if (!sounding) {
      if (this.hearing) this.finishSpeaking(finished)
      return
    }
    // Words that were put in its mouth win.
    if (this.utterance?.from === 'text') return
    const cut = this.begin('voice', undefined, performance.now())
    const mine = this.utterance!
    cut?.(false)
    if (this.utterance === mine) mine.done = started?.()
    this.wake()
  }

  /** Whether it has something to do: saying something, or looking at something. */
  get busy() {
    return this.speaking || this.looking !== null
  }

  /** Whether it's speaking along with a voice. */
  get hearing() {
    return this.utterance?.from === 'voice'
  }

  /** Cut off whatever is being said. */
  stopSpeaking(): this {
    this.finishSpeaking(false)
    return this
  }

  get speaking() {
    return this.utterance !== undefined
  }

  /** Gives what to call for the one this cuts off, to do last, so that whoever hears of it can already speak again. */
  private begin(from: Utterance['from'], done: Utterance['done'], now: number): Utterance['done'] {
    const cut = this.utterance
    clearTimeout(cut?.timer)
    this.utterance = { from, timer: 0, done }
    this.speech.begin(now, from === 'pieces' ? pace.behind : undefined)
    return cut?.done
  }

  private finishAfterLastWord(now: number): number {
    const utterance = this.utterance!
    this.speech.finish(now)
    const left = this.speech.end - now
    clearTimeout(utterance.timer)
    utterance.timer = window.setTimeout(() => this.finishSpeaking(true), left)
    this.wake()
    return left
  }

  private finishSpeaking(finished: boolean) {
    const utterance = this.utterance
    if (!utterance) return
    this.utterance = undefined
    clearTimeout(utterance.timer)
    this.speech.cut(performance.now())
    this.wake()
    utterance.done?.(finished)
  }

  blink(): this {
    const now = performance.now()
    if (this.instant || now < this.winkStart + WINK_DURATION) return this
    this.blinkStart = now
    return this.wake()
  }

  /** Overrides the system's reduced motion setting, or follows it again. */
  setReducedMotion(reduced: boolean | undefined): this {
    this.reducedOverride = reduced
    this.motionChanged()
    return this
  }

  /* ---------- Inside ---------- */

  private get reduced() {
    return this.reducedOverride ?? this.reducedQuery.matches
  }

  /** Changes made off the page are already there when it appears. */
  private get instant() {
    return this.reduced || !this.running
  }

  private motionChanged = () => {
    if (this.reduced) this.blinkStart = -Infinity
    this.schedule()
    this.wake()
  }

  private poseOf(expression: Expression, strength: number): Pose {
    return strength === 1 ? poses[expression] : between(poses.neutral, poses[expression], strength)
  }

  /** Where the eyes go for a look, in canvas units. */
  private gazeOf(target: Look): [number, number] {
    // Something that has left the page is nowhere in particular.
    if (target === null || (target instanceof Element && !target.isConnected)) {
      const { gazeX, gazeY } = this.poseOf(this.expression, this.strength)
      const [x, y] = target === null && Math.hypot(gazeX, gazeY) < OWN_GAZE ? this.towardPointer() : [0, 0]
      return [gazeX + x + this.idleOffset[0], gazeY + y + this.idleOffset[1]]
    }
    if (target === 'user') return [0, 0]
    if (target instanceof Element) {
      const me = this.svg.getBoundingClientRect()
      const them = target.getBoundingClientRect()
      const dx = them.x + them.width / 2 - (me.x + me.width / 2)
      const dy = them.y + them.height / 2 - (me.y + me.height / 2)
      const length = Math.hypot(dx, dy) || 1
      return [(dx / length) * REACH.x, (dy / length) * REACH.y * 0.6]
    }
    return [clamp(target.x, -1, 1) * REACH.x, clamp(target.y, -1, 1) * REACH.y]
  }

  private towardPointer(): [number, number] {
    if (!this.pointer || this.asleep) return [0, 0]
    const me = this.svg.getBoundingClientRect()
    const dx = this.pointer.x - (me.x + me.width / 2)
    const dy = this.pointer.y - (me.y + me.height / 2)
    const length = Math.hypot(dx, dy) || 1
    // Right in front of its face, it looks straight ahead.
    const far = Math.min(1, length / (me.width / 2 + POINTER_REACH))
    return [(dx / length) * far * REACH.x, (dy / length) * far * REACH.y]
  }

  /** Small glances on their own move only the eyes. A real look turns the head a little too. */
  private glanceTo(to: [number, number], now: number, turn = true) {
    const [x, y] = this.gaze.target
    const distance = Math.hypot(to[0] - x, to[1] - y) / REACH.x
    const duration = this.instant ? 0 : timing.glance + timing.glancePerUnit * distance
    this.gaze.go(to, duration, now)
    if (turn) this.lean.go([(to[0] / REACH.x) * LEAN.turn, (to[0] / REACH.x) * LEAN.shift], this.instant ? 0 : timing.lean, now)
    // People often blink when their eyes move a long way.
    if (distance > 0.6 && Math.random() < 0.4) this.blink()
  }

  private blinkAt(now: number): number {
    const t = now - this.blinkStart
    const { blinkClose: close, blinkShut: shut, blinkOpen: open } = timing
    if (t < 0 || t > close + shut + open) return 0
    if (t < close) return inOut(t / close)
    if (t < close + shut) return 1
    return 1 - out((t - close - shut) / open)
  }

  private winkAt(now: number): number {
    if (this.reduced) return 1
    const t = now - this.winkStart
    if (t < 0 || t >= WINK_DURATION || !this.visible || document.hidden) return 0
    if (t < timing.winkClose) return inOut(t / timing.winkClose)
    return inOut(clamp((WINK_DURATION - t) / timing.winkOpen))
  }

  private moving(now: number) {
    return (
      this.upper.moving(now) ||
      this.mouth.moving(now) ||
      this.gaze.moving(now) ||
      this.lean.moving(now) ||
      this.over.moving(now) ||
      this.shut.moving(now) ||
      now < this.winkStart + WINK_DURATION ||
      now < this.blinkStart + BLINK_DURATION ||
      (!this.reduced && (now < this.speech.end || this.hearing || (this.voice?.open ?? 0) > 0.01))
    )
  }

  private wake(): this {
    if (this.running && !this.frame) this.frame = requestAnimationFrame(this.tick)
    return this
  }

  private tick = (now: number) => {
    this.frame = 0
    this.draw(now)
    if (this.moving(now)) this.wake()
  }

  /** Runs something later, unless it stops first. */
  private after(ms: number, run: () => void) {
    const id = window.setTimeout(() => {
      this.timers.delete(id)
      run()
    }, ms)
    this.timers.add(id)
  }

  private clearTimers() {
    this.timers.forEach((id) => clearTimeout(id))
    this.timers.clear()
  }

  /** Blinks, glances and occasional winks, or nods while asleep. Nothing is scheduled with reduced motion. */
  private schedule(firstWink = false) {
    this.clearTimers()
    this.winkStart = -Infinity
    if (this.instant) return
    const later = (range: number[], run: () => void) =>
      this.after(random(range[0], range[1]), () => {
        if (!document.hidden && this.visible) run()
        later(range, run)
      })
    if (this.asleep) {
      return later(timing.nodEvery, () => {
        this.tip(this.leaning + NOD, timing.nod)
        this.after(timing.nod + 150, () => this.tip(this.leaning, timing.nodBack))
      })
    }
    if (this.winking) {
      const wink = () => {
        if (document.hidden || !this.visible || this.speaking || this.shut.target[0]) return
        const now = performance.now()
        if (now < this.blinkStart + BLINK_DURATION) {
          this.after(350, wink)
          return
        }
        this.winkStart = now
        this.wake()
      }
      if (firstWink) this.after(timing.eyes, wink)
      later(timing.winkEvery, () => {
        if (!this.busy) wink()
      })
    }
    later(timing.blinkEvery, () => {
      this.blink()
      // Now and then, two in a row.
      if (Math.random() < 0.15) this.after(260, () => this.blink())
    })
    later(timing.glanceEvery, () => {
      // Looking at someone, the eyes barely move. Looking at nothing in particular, they wander a little.
      const spread = this.looking === null && !this.pointer ? [1.6, 0.9] : [0.35, 0.25]
      const back = Math.random() < 0.35
      this.idleOffset = back ? [0, 0] : [random(-spread[0], spread[0]), random(-spread[1], spread[1])]
      const base = this.looking === null ? this.gazeOf(null) : this.gazeOf(this.looking)
      const to: [number, number] = this.looking === null ? base : [base[0] + this.idleOffset[0], base[1] + this.idleOffset[1]]
      this.glanceTo(to, performance.now(), false)
      this.wake()
    })
  }

  private mouthAt(now: number) {
    const said = this.speech.at(now)
    const heard = this.voice?.at(now, this.hearing) ?? 0
    return heard > Math.max(said.open, 0.01) ? { open: heard, width: 1 } : said
  }

  private pose(now: number): Pose {
    const pose = { ...poses.neutral }
    const upper = this.upper.value(now)
    const mouth = this.mouth.value(now)
    let u = 0
    let m = 0
    for (const key of KEYS) {
      if (GAZE.has(key)) continue
      pose[key] = MOUTH.has(key) ? mouth[m++] : upper[u++]
    }
    ;[pose.gazeX, pose.gazeY] = this.gaze.value(now)
    pose.blink = Math.max(this.blinkAt(now), this.shut.value(now)[0])
    if (this.expression === 'wink') {
      pose.wink = this.strength * this.winkAt(now)
      pose.browRight = poses.wink.browRight * pose.wink
    }
    const [over] = this.over.value(now)
    if (over > 0) {
      // Less on lids that are already heavy, so that they don't close.
      pose.upper += OVER.lids * over * clamp(1 - pose.upper / 3.4)
      pose.lower += OVER.cheeks * over
      pose.browIn += OVER.brows * over
      pose.browMid += OVER.brows * over
      pose.browOut += OVER.brows * over
      pose.level += (1 - pose.level) * OVER.level * over
      pose.width *= 1 + (OVER.width - 1) * over
    }
    // With reduced motion, speaking takes as long without moving.
    const { open, width } = this.reduced ? { open: 0, width: 1 } : this.mouthAt(now)
    if (open > 0) {
      // The jaw drops and the lips part a little, more on a closed mouth than one that's already open.
      const room = clamp(1 - pose.drop / 12)
      pose.drop += open * 5 * room
      pose.lift += open * 1.1 * room
      pose.round += (0.45 - pose.round) * open * 0.6
      pose.width *= 1 + (width - 1) * open
      pose.teeth = Math.max(pose.teeth, 0.3)
    }
    return pose
  }

  private draw(now: number) {
    let markup = this.who ? picture(this.who.parts, this.who.frame, this.scope, this.pose(now)) : ''
    // The other frames show where the body ends, which would come into view if it leaned.
    if (this.who?.frame === 'close') {
      const [turn, shift] = this.lean.value(now)
      const [over, tip] = this.over.value(now)
      const down = +(OVER.down * over).toFixed(2)
      markup = markup.replace(
        '<g fill="none" fill-rule="evenodd">',
        `<g fill="none" fill-rule="evenodd" transform="translate(${shift.toFixed(2)} ${down}) rotate(${(turn + tip).toFixed(2)} 132 230)">`,
      )
    }
    if (markup === this.markup) return
    this.markup = markup
    this.patch(markup)
  }

  /**
   * Changes only the attributes that changed. Expressions move numbers and keep elements, so most
   * frames are a few attributes. When elements come or go, such as a mouth opening, it starts over.
   */
  private patch(markup: string) {
    const tags = [...markup.matchAll(/<([a-zA-Z]+)([^>]*?)\/?>/g)]
    const signature = tags.map((tag) => tag[1]).join(',')
    if (signature !== this.signature) {
      this.svg.innerHTML = markup
      this.signature = signature
      this.elements = [...this.svg.querySelectorAll('*')]
      this.attributes = tags.map((tag) => tag[2])
      return
    }
    tags.forEach((tag, i) => {
      if (tag[2] === this.attributes[i]) return
      const element = this.elements[i]
      for (const [, name, value] of tag[2].matchAll(/([\w:-]+)="([^"]*)"/g)) {
        if (element.getAttribute(name) !== value) element.setAttribute(name, value)
      }
      this.attributes[i] = tag[2]
    })
  }
}
