/** What an app or an AI agent is doing, and what a character does about it unless told otherwise. */
import type { Expression } from '../src/lib/catalog'
import type { Look } from './character'

export interface StateDefaults {
  expression?: Expression
  strength?: number
  /** Where to look. Leave it out to keep looking where it was. */
  look?: Look
  /** How far it leans over its work, from 0 to 1. Left out, it sits up. */
  lean?: number
  /** How far its eyes are shut, from 0 to 1. Left out, they're open. */
  shut?: number
}

/**
 * A state only sets defaults: whatever is passed with it, or done afterwards, wins. Most change little,
 * because a face that reacts to everything becomes a status light. Those that come after another keep
 * none of its feeling, so nobody speaks under a thought bubble.
 */
const defaults = {
  idle: { expression: 'neutral', look: null },
  /** The person is writing something. */
  typing: { expression: 'neutral', look: { x: 0, y: 1 } },
  /** The person is speaking. */
  listening: { expression: 'neutral', look: 'user' },
  thinking: { expression: 'thinking', look: null },
  /** Using a tool. Bent over the work, because eyes looking down are too small to tell from idle in a chat. */
  working: { expression: 'neutral', look: { x: -0.5, y: 0.9 }, lean: 1 },
  /** Answering. */
  speaking: { expression: 'neutral', look: 'user' },
  /** Waiting for the person to approve or answer something. */
  'needs-input': { expression: 'neutral', look: 'user' },
  /** Finished, which isn't the same as having succeeded. Only the app knows that. */
  done: { expression: 'smile', strength: 0.5, look: 'user' },
  success: { expression: 'happy', strength: 0.8 },
  error: { expression: 'worried', strength: 0.8 },
  /** Won't or can't do what was asked. Sorry about it, rather than cross. */
  refused: { expression: 'sad', strength: 0.5, look: 'user' },
  cancelled: { expression: 'neutral', look: null },
  /** Nothing has happened for a while. Anything that does wakes it. */
  dozing: { expression: 'neutral', look: null, lean: 0.9, shut: 1 },
} satisfies Record<string, StateDefaults>

export type State = keyof typeof defaults

/** A page can change these, for every character on it. */
export const states: Record<State, StateDefaults> = defaults

export const isState = (name: string): name is State => Object.hasOwn(states, name)

/** Settings with others on top. A strength belongs to its expression, so asking for another expression drops it. */
export const settle = (usual: StateDefaults, asked: StateDefaults): StateDefaults => ({
  ...usual,
  ...(asked.expression && { strength: 1 }),
  ...asked,
})
