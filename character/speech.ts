/**
 * How a mouth moves to words: the syllables of a text, roughly, and when each is said. Nothing is heard,
 * so it only has to look like someone saying something like it.
 *
 * Words can come in pieces, split anywhere, and faster than anyone speaks. Those it can't get to soon
 * enough are skipped, because nobody can tell which word a mouth is on, but everyone can tell when a
 * face goes on talking about something they've finished reading.
 */

/** Milliseconds. */
export const pace = {
  syllable: [130, 210],
  /** After a word, a comma and a full stop. */
  pauses: [30, 180, 320],
  /** How far a mouth may be behind words that are still coming, which is also how long it goes on after the last. */
  behind: 1500,
}

const random = (low: number, high: number) => low + Math.random() * (high - low)

/** Writing without spaces, where a character is about a syllable. */
const TIGHT = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}'
/** A word with whatever is attached to it. */
const WORD = new RegExp(`[${TIGHT}][^\\s\\p{L}\\p{N}]*|[^\\s${TIGHT}]+`, 'gu')
/** Letters in a row that are no longer worth waiting for the end of, such as an address, or Thai. */
const LONG = 30

/** Vowel groups, or a guess by length for other alphabets and abbreviations. Symbols on their own aren't said. */
function syllablesIn(word: string): number {
  const plain = word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const letters = plain.match(/[\p{L}\p{N}]/gu)?.length ?? 0
  return letters && (plain.match(/[aeiouy]+/g)?.length ?? Math.ceil(letters / 3))
}

/** The pause after a word, which may end in a quote or a star as well. */
function pauseAfter(word: string): number {
  const [short, comma, stop] = pace.pauses
  const end = word.replace(/["'”’»)\]*_]+$/, '')
  return /[.!?…。！？]$/.test(end) ? stop : /[,;:、，；：]$/.test(end) ? comma : short
}

interface Syllable {
  start: number
  duration: number
  open: number
  width: number
}

export class Speech {
  private syllables: Syllable[] = []
  /** The last word so far, which may go on in the next piece. */
  private held = ''
  private behind = Infinity
  /** When the last of it has been said, with the pause after it. */
  end = 0

  /** Starts over. Give how far it may fall behind if the words are still coming. */
  begin(now: number, behind = Infinity) {
    this.cut(now)
    this.behind = behind
  }

  /** More words. A space shows that a word is whole. */
  add(text: string, now: number) {
    this.syllables = this.syllables.filter((s) => now < s.start + s.duration)
    const words = (this.held + text).match(WORD) ?? []
    const whole = /\s$/.test(text || this.held) || (words.at(-1)?.length ?? 0) > LONG
    this.held = whole ? '' : (words.pop() ?? '')
    for (const word of words) this.say(word, now)
  }

  /** Nothing follows, so the last word is whole too. */
  finish(now: number) {
    this.say(this.held, now)
    this.held = ''
  }

  /** Nothing more is said after the syllable underway, which is finished so that the mouth doesn't snap shut. */
  cut(now: number) {
    this.syllables = this.syllables.filter((s) => s.start <= now && now < s.start + s.duration)
    this.held = ''
    this.end = Math.max(now, ...this.syllables.map((s) => s.start + s.duration))
  }

  /** How open the mouth is, from 0 to 1, and how wide. */
  at(now: number): { open: number; width: number } {
    for (const s of this.syllables) {
      if (now < s.start) break
      if (now < s.start + s.duration) {
        const t = (now - s.start) / s.duration
        return { open: s.open * Math.sin(Math.PI * t) ** 0.8, width: s.width }
      }
    }
    return { open: 0, width: 1 }
  }

  private say(word: string, now: number) {
    const latest = now + this.behind
    let at = Math.max(now, this.end)
    if (!word || at >= latest) return
    for (let i = syllablesIn(word); i > 0 && at < latest; i--) {
      const duration = random(pace.syllable[0], pace.syllable[1])
      this.syllables.push({ start: at, duration, open: random(0.55, 1), width: random(0.9, 1.04) })
      at += duration
    }
    this.end = at + pauseAfter(word)
  }
}
