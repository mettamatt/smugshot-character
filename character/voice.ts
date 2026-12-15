/**
 * Listens to a real voice, so that a mouth can follow how loud it is. It only listens: whoever plays the
 * sound goes on playing it, and nothing here can be heard, is kept, or goes anywhere.
 *
 * It never reroutes what it listens to, because a sound routed through here would go silent whenever this
 * stopped. Safari has no other way to listen to an audio element, so there the mouth moves in the rhythm
 * of speech while the element plays. An app that wants more there can give an audio node of its own.
 */
import { Speech } from './speech'

/** A call or a recording, something that plays, or a part of the app's own audio graph. */
export type VoiceSource = MediaStream | HTMLMediaElement | AudioNode

/** By what they can do, because something from a frame isn't an instance of this page's classes. */
const isNode = (source: object): source is AudioNode => 'context' in source && 'connect' in source
const isStream = (source: object): source is MediaStream => 'getAudioTracks' in source
const isElement = (source: object): source is HTMLMediaElement => 'currentSrc' in source && 'paused' in source
export const isVoiceSource = (source: unknown): source is VoiceSource =>
  typeof source === 'object' && source !== null && (isNode(source) || isStream(source) || isElement(source))

/** Milliseconds, and decibels. */
export const hearing = {
  /** Between listens. */
  every: 50,
  /** Quiet for this long, and it has stopped speaking. Pauses between sentences are shorter. */
  pause: 800,
  /** Quieter than this is silence, however quiet the voice is. */
  silence: -48,
  /** This far below the voice's loudest, the mouth is shut. */
  shut: 26,
  /** How fast it forgets how loud that was, each second. */
  forget: 3,
  /**
   * Browsers give a page complete silence for what it may not listen to, such as sound from another site.
   * This long with not even a hiss means that, at the start of something.
   */
  refused: 600,
  /** How quickly the mouth opens and closes. */
  opens: 25,
  closes: 45,
}

/* ---------- The page's audio ---------- */

/** One context for every character, because browsers allow few. It's closed when nobody listens. */
let shared: AudioContext | undefined
let listeners = 0

function borrowContext(): AudioContext {
  listeners++
  return (shared ??= new AudioContext({ latencyHint: 'playback' }))
}
function returnContext() {
  if (--listeners) return
  void shared?.close().catch(() => {})
  shared = undefined
}

/* ---------- Listening ---------- */

export class Voice {
  /** How open the mouth is, from 0 to 1, as last drawn. */
  open = 0
  private drawn = 0
  private tap?: AnalyserNode
  private samples = new Float32Array(1024)
  private untap?: () => void
  private listening = new AbortController()
  /** What an element plays, captured as it starts, because Firefox misses a second of it otherwise. */
  private captured?: MediaStream
  /** Since when it has waited for the first sound of that, to know that it may listen. Infinite once it has. */
  private waited = Infinity
  /** It plays something that can't be listened to, so this has to guess what it sounds like. */
  private guessing = false
  private rhythm = new Speech()
  private timer = 0
  private sounding = false
  private heard = -Infinity
  private loudest = -30
  private measured = 0

  /** `change` is told when the voice starts, and when it has stopped, with whether it got to the end. */
  constructor(
    readonly source: VoiceSource,
    private change: (sounding: boolean, finished: boolean) => void,
  ) {}

  start() {
    const { source } = this
    this.listening = new AbortController()
    const on = (type: string, run: () => void) => source.addEventListener(type, run, { signal: this.listening.signal })
    if (isElement(source)) {
      on('play', () => void this.capture(source))
      on('playing', this.play)
      for (const type of ['pause', 'ended', 'emptied']) on(type, this.rest)
      if (!source.paused && !source.ended) this.play()
    } else {
      if (isStream(source)) on('addtrack', this.play)
      this.play()
    }
  }

  /** Lets go of everything. */
  stop() {
    this.listening.abort()
    this.rest()
  }

  /** How open the mouth is now. It closes when it isn't `speaking`, however loud the sound is. */
  at(now: number, speaking: boolean): number {
    const target = speaking ? this.loudness(now) : 0
    const time = target > this.open ? hearing.opens : hearing.closes
    this.open += (target - this.open) * (1 - Math.exp(-Math.max(0, now - this.drawn) / time))
    this.drawn = now
    return this.open
  }

  /* ----- Inside ----- */

  private play = () => {
    this.release()
    const { source } = this
    if (isNode(source)) this.hear(source)
    else {
      // What an element plays may be a stream already, such as a call.
      const given = isStream(source) ? source : source.srcObject && isStream(source.srcObject) ? source.srcObject : undefined
      const stream = given ?? this.capture(source as HTMLMediaElement)
      // A call's sound may come after the call does, and a film may have none.
      if (stream && !stream.getAudioTracks().length) return
      if (stream) this.hearStream(stream)
      this.guessing = !stream
      this.waited = given ? Infinity : performance.now()
    }
    this.listen()
  }

  /** Once for each time it plays, because Chrome goes silent when asked again. */
  private capture(element: HTMLMediaElement): MediaStream | undefined {
    return (this.captured ??= capture(element))
  }

  private rest = () => {
    this.release()
    this.captured?.getTracks().forEach((track) => track.stop())
    this.captured = undefined
    // What plays says it's paused when it ends, too.
    this.settle(false, isElement(this.source) && this.source.ended)
  }

  private hear(node: AudioNode) {
    const tap = node.context.createAnalyser()
    tap.fftSize = this.samples.length
    node.connect(tap)
    this.tap = tap
    this.untap = () => node.disconnect(tap)
  }

  private hearStream(stream: MediaStream) {
    const context = borrowContext()
    const node = context.createMediaStreamSource(stream)
    this.hear(node)
    // Browsers keep it waiting until someone does something on the page.
    const resume = () => void context.resume().catch(() => {})
    const waiting = new AbortController()
    if (context.state !== 'running') {
      resume()
      for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, resume, { signal: waiting.signal })
    }
    this.untap = () => {
      waiting.abort()
      node.disconnect()
      returnContext()
    }
  }

  private release() {
    clearTimeout(this.timer)
    this.untap?.()
    this.untap = undefined
    this.tap = undefined
  }

  private listen = () => {
    const now = performance.now()
    if (this.level(now) > Math.max(hearing.silence, this.loudest - hearing.shut)) {
      this.heard = now
      this.settle(true)
    } else if (now - this.heard >= hearing.pause) {
      this.settle(false)
    }
    this.timer = window.setTimeout(this.listen, hearing.every)
  }

  private settle(sounding: boolean, finished = true) {
    if (sounding === this.sounding) return
    this.sounding = sounding
    this.change(sounding, finished)
  }

  /** How loud it is, in decibels, remembering how loud this voice gets. */
  private level(now: number): number {
    if (this.tap?.context.state !== 'running') return this.guessing ? this.loudest : -Infinity
    this.tap.getFloatTimeDomainData(this.samples)
    const power = this.samples.reduce((sum, n) => sum + n * n, 0) / this.samples.length
    if (power) {
      this.waited = Infinity
      this.guessing = false
    } else if (now - this.waited > hearing.refused) this.guessing = true
    if (this.guessing) return this.loudest
    const level = 10 * Math.log10(power)
    const faded = this.loudest - (Math.max(0, now - this.measured) / 1000) * hearing.forget
    this.loudest = Math.max(level, faded, hearing.silence + 12)
    this.measured = now
    return level
  }

  private loudness(now: number): number {
    const level = this.level(now)
    // Not in decibels, which would leave it half open between syllables.
    if (!this.guessing) return level < this.loudest - hearing.shut ? 0 : 10 ** ((level - this.loudest) / 20)
    while (this.rhythm.end < now + 400) this.rhythm.add('something or other, and then some. ', now)
    return this.rhythm.at(now).open
  }
}

/** The sound of something that plays, without taking it away from the speakers. */
function capture(element: HTMLMediaElement): MediaStream | undefined {
  try {
    return (element as { captureStream?: () => MediaStream }).captureStream?.()
  } catch {
    // From another site, which doesn't let pages listen to it.
  }
}
