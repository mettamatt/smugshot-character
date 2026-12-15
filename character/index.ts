/** Importing this makes <smugshot-character> work. */
import { CharacterElement } from './element'

/** The name goes with the project's, which may still change, so it's only set here and in its warnings. */
export const TAG = 'smugshot-character'

// Not on a server, and not twice when a page has two copies of this.
if (typeof customElements !== 'undefined' && !customElements.get(TAG)) customElements.define(TAG, CharacterElement)

declare global {
  interface HTMLElementTagNameMap {
    'smugshot-character': CharacterElement
  }
}

export { CharacterElement }
export type { CharacterEvents, Feeling, StateSettings } from './element'
export { feelingPrompt, readFeeling, type ReplyFeeling } from './feeling'
export type { Look } from './character'
export type { Stream } from './events'
export type { VoiceSource } from './voice'
export { states, type State, type StateDefaults } from './states'
