/**
 * How an agent can say what it feels: it starts its text with one feeling, such as [feeling:worried].
 * This is a convenience. A character only needs its `feel()`, and doesn't care where the feeling came from.
 *
 *  - `feelingPrompt()` asks a model for it, where the model is called.
 *  - `readFeeling()` takes it out of any text that's shown, copied, announced or read aloud.
 *  - `FeelingReader` does the same for words that are still coming, for `follow()` and `notice()`.
 *
 * Saved history keeps the marker. Agents who see earlier replies without one soon stop writing it.
 */
import { feeling as known } from '../api/feelings'
import { expressions, type Expression } from '../src/lib/catalog'
import type { Step } from './events'

/** What an agent can feel about what it says. Not `thinking`, because nobody speaks under a thought bubble. */
export type ReplyFeeling = Exclude<Expression, 'thinking'>

const all = expressions.map(([id]) => id).filter((id): id is ReplyFeeling => id !== 'thinking')

/** Models take this one for shock. */
const hints: Partial<Record<ReplyFeeling, string>> = { omg: 'omg (delighted)' }

/**
 * What to add to a system prompt. Give it fewer feelings for an agent that shouldn't have them all. That
 * only asks the agent, and nothing stops it from writing another. Neutral is always one of them.
 */
export function feelingPrompt(feelings: readonly ReplyFeeling[] = all): string {
  const unknown = feelings.filter((id) => !all.includes(id))
  if (unknown.length) throw new RangeError(`No feeling called "${unknown.join('", "')}" for a reply. There are: ${all.join(', ')}`)
  const offered = all.filter((id) => id === 'neutral' || feelings.includes(id))
  const when = [
    offered.includes('skeptical') && 'skeptical when you doubt a claim or your own answer',
    offered.includes('worried') && 'worried when you see a problem',
  ].filter(Boolean)
  return (
    `Begin every reply with the expression that honestly fits what you're saying, written like [feeling:neutral]. Choose from: ${offered.map((id) => hints[id] ?? id).join(', ')}.\n\n` +
    `Most replies are neutral, and so is any answer to an ordinary question. ${when.length ? `Be ${when.join(', and ')}. ` : ''}` +
    "Never choose one to charm or pressure anyone, and don't guess how they feel. They can't see the word, so never mention it."
  )
}

const OPENING = '[feeling:'
/** The longest word a marker can have. Anything longer isn't one. */
const LONGEST = 32
const MARKER = new RegExp(`^\\s*\\[feeling:(?=[^\\[\\]\\n]*[^\\s\\[\\]])([^\\[\\]\\n]{1,${LONGEST}})\\]`, 'i')

/** Could still become a marker, if more text comes. */
function isBeginning(text: string): boolean {
  const start = text.trimStart().toLowerCase()
  if (start.length <= OPENING.length) return OPENING.startsWith(start)
  return start.startsWith(OPENING) && /^[^[\]\n]*$/.test(start.slice(1)) && start.length <= OPENING.length + LONGEST
}

/**
 * Takes the feeling off the start of a text. Also for text that's still arriving: what it gives only ever
 * grows, and never has part of a marker in it. It can't know whether more is coming, so a marker that was
 * cut off stays hidden, and so does one with a word that isn't a feeling.
 *
 * There's a feeling only once the marker is whole, and only if it's one to show. Give it each text of an
 * answer on its own, because an agent that uses a tool in between starts again with another.
 */
export function readFeeling(text: string | null | undefined): { feeling?: ReplyFeeling; text: string } {
  if (!text || isBeginning(text)) return { text: '' }
  const marker = MARKER.exec(text)
  if (!marker) return { text }
  const { id, known: isKnown } = known(marker[1])
  const rest = text.slice(marker[0].length)
  return {
    ...(isKnown && id !== 'thinking' && { feeling: id }),
    // Without the empty lines before it, but with its own indent if that's on a line of its own.
    text: rest.trim() && rest.replace(/^(?:\s*\n|[^\S\n]+)/, ''),
  }
}

/** What an event means, or how the agent feels about the words that follow. */
export type FeltStep = Step | { feeling: ReplyFeeling }

/** Turns the marker at the start of an answer's words into a step of its own. */
export class FeelingReader {
  /** A text's words so far, until something of it can be shown. */
  private start?: string
  private told = false

  read(steps: Step[]): FeltStep[] {
    return steps.flatMap((step): FeltStep[] => {
      if (typeof step === 'string') return [step]
      if (step.first) {
        this.start = ''
        this.told = false
      }
      // Nothing to hide, or not yet.
      if (this.start === undefined || !(this.start + step.words).trim()) return [step]
      this.start += step.words
      const { feeling, text } = readFeeling(this.start)
      const tell = feeling && !this.told
      if (tell) this.told = true
      if (text) this.start = undefined
      return [...(tell ? [{ feeling }] : []), ...(text ? [{ words: text }] : [])]
    })
  }
}
