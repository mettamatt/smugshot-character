/**
 * Reads what an AI model or agent streams, and says what it's doing and what it answers. It knows the events of:
 *
 *  - Anthropic's Messages API,
 *  - OpenAI's Responses API, and Chat Completions, which many others copy,
 *  - OpenAI's Realtime API,
 *  - the Vercel AI SDK, both what `streamText` gives on a server and what reaches a page,
 *  - the AG-UI protocol.
 *
 * They name their events differently enough to share one table. Events say when something starts, and
 * it goes on until something else does, so most are left out. Anything it doesn't know changes nothing,
 * because they add new ones all the time.
 */
import type { State } from './states'

/** Events come from anywhere, so nothing about one is certain but that it has fields. */
type Fields = Record<string, any>
type Reading = State | undefined
type Rule = State | ((event: Fields) => Reading)

/** What an event means: that it's doing something else, or more words of its answer. The first of a text are marked. */
export type Step = State | { words: string; first?: true }

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const list = (value: unknown): Fields[] => (Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : [])

/** Why a model stopped. Stopping for a tool means the app runs it and then goes on. */
function stopped(reason: unknown): State {
  switch (text(reason).replace('_', '-')) {
    case 'tool-use':
    case 'tool-calls':
    case 'function-call':
      return 'working'
    case 'pause-turn':
      return 'thinking'
    case 'refusal':
    case 'content-filter':
      return 'refused'
    case 'error':
      return 'error'
    case 'interrupted':
      return 'cancelled'
    default:
      return 'done'
  }
}

/** What a part of an answer is, by its type: Anthropic's blocks and OpenAI's items. */
function part(type: string): Reading {
  if (type === 'text' || type === 'message') return 'speaking'
  if (type === 'thinking' || type === 'redacted_thinking' || type === 'reasoning') return 'thinking'
  if (type === 'mcp_approval_request') return 'needs-input'
  if (/_(tool_use|call)$|^(tool_use|mcp_list_tools)$/.test(type)) return 'working'
  if (/_(tool_result|call_output)$/.test(type)) return 'thinking'
}

/** A whole answer from OpenAI. One that ends in a call is waiting for the app to make it. */
function answer(output: Fields[]): State {
  const types = output.map((item) => text(item.type))
  if (types.includes('mcp_approval_request')) return 'needs-input'
  if (types.includes('function_call') || types.includes('custom_tool_call') || types.at(-1)?.endsWith('_call')) return 'working'
  return output.some((item) => list(item.content).some(({ type }) => type === 'refusal')) ? 'refused' : 'done'
}

/** A new answer begins, whatever came before. */
const starts: ReadonlySet<string> = new Set(['message_start', 'response.created', 'start', 'RUN_STARTED'])

const rules: Record<string, Rule> = {
  // Anthropic
  message_start: 'thinking',
  content_block_start: ({ content_block }) => part(text(content_block?.type)),

  // OpenAI Responses
  'response.created': 'thinking',
  'response.output_item.added': ({ item }) => part(text(item?.type)),
  'response.refusal.delta': 'refused',

  // OpenAI Realtime, which also has the two above
  'input_audio_buffer.speech_started': 'listening',
  'input_audio_buffer.speech_stopped': 'thinking',

  // Vercel AI SDK
  start: 'thinking',
  'start-step': 'thinking',
  'reasoning-start': 'thinking',
  'text-start': 'speaking',
  'tool-input-start': 'working',
  'tool-input-available': 'working',
  'tool-call': 'working',
  'tool-approval-request': ({ isAutomatic }) => (isAutomatic ? undefined : 'needs-input'),
  'tool-approval-response': ({ approved }) => (approved ? 'working' : 'thinking'),

  // AG-UI
  RUN_STARTED: 'thinking',
  REASONING_START: 'thinking',
  REASONING_MESSAGE_START: 'thinking',
  REASONING_MESSAGE_CHUNK: 'thinking',
  TEXT_MESSAGE_START: 'speaking',
  TEXT_MESSAGE_CHUNK: 'speaking',
  TOOL_CALL_START: 'working',
  TOOL_CALL_CHUNK: 'working',
  TOOL_CALL_RESULT: 'thinking',
  SUBAGENT_STARTED: 'working',
}

/** The ends of answers, kept apart because they come after things they shouldn't hide. */
const endings: Record<string, Rule> = {
  // Anthropic
  message_delta: ({ delta }) => (delta?.stop_reason ? stopped(delta.stop_reason) : undefined),

  // OpenAI Responses
  'response.completed': ({ response }) => answer(list(response?.output)),
  'response.incomplete': ({ response }) => {
    const reason = response?.incomplete_details?.reason
    // Steered means that someone added to the question, and another answer follows.
    return reason === 'steered' ? 'thinking' : stopped(reason)
  },
  'response.failed': 'error',

  // OpenAI Realtime
  'response.done': ({ response }) => {
    const { reason } = response?.status_details ?? {}
    if (response?.status === 'failed') return 'error'
    // The person started speaking, so it's listening already.
    if (response?.status === 'cancelled') return reason === 'turn_detected' ? undefined : 'cancelled'
    return response?.status === 'incomplete' ? stopped(reason) : answer(list(response?.output))
  },

  // Vercel AI SDK
  finish: ({ finishReason }) => stopped(finishReason),
  abort: 'cancelled',

  // AG-UI
  RUN_FINISHED: ({ outcome }) => (outcome?.type === 'interrupt' ? 'needs-input' : outcome?.type === 'cancelled' ? 'cancelled' : 'done'),
  RUN_ERROR: 'error',

  // Everyone, except that a Realtime call goes on after one, and says which answer failed if any did.
  error: ({ event_id }) => (event_id ? undefined : 'error'),
}

/** The words of an answer, in the events that carry some. Not its reasoning, or what it gives a tool. */
const said: Record<string, (event: Fields) => unknown> = {
  content_block_delta: ({ delta }) => delta?.type === 'text_delta' && delta.text,
  'response.output_text.delta': ({ delta }) => delta,
  'response.output_audio_transcript.delta': ({ delta }) => delta,
  // The AI SDK calls it `delta` in what reaches a page, and `text` on a server.
  'text-delta': ({ delta, text }) => delta ?? text,
  TEXT_MESSAGE_CONTENT: ({ delta }) => delta,
  TEXT_MESSAGE_CHUNK: ({ delta }) => delta,
}

/** A text begins, which may follow another. Not all say so, so words after thinking or a tool begin one too. */
const texts: ReadonlySet<string> = new Set(['content_block_start', 'response.output_item.added', 'text-start', 'TEXT_MESSAGE_START'])

/** What a piece of a Chat Completions answer is, which has no type. */
function piece(delta: Fields): Reading {
  if (delta.refusal) return 'refused'
  if (delta.tool_calls || delta.function_call) return 'working'
  if (delta.content) return 'speaking'
  // OpenAI keeps its reasoning to itself here, but others show theirs. The first piece has only a role.
  if (delta.reasoning_content || delta.reasoning || delta.role) return 'thinking'
}

/** When the AI SDK uses a tool, and when that tool is finished, one way or another. */
const calls: ReadonlySet<string> = new Set(['tool-input-available', 'tool-call'])
const results: ReadonlySet<string> = new Set([
  'tool-output-available', 'tool-output-error', 'tool-output-denied', 'tool-input-error', 'tool-result', 'tool-error',
])

/** States that the end of an answer doesn't change, such as one that stops to ask for approval, or that someone talks over. */
const holds: ReadonlySet<Reading> = new Set<Reading>(['listening', 'needs-input', 'error', 'refused', 'cancelled'])

/** Reads the events of one thing at a time. It gives a state only when that changes, so that whatever an app does in between stays. */
export class EventReader {
  /** The last state it gave. */
  last: Reading
  /** The AI SDK's tools that haven't finished. */
  private using = new Set<unknown>()
  /** AG-UI's messages that someone else wrote, such as the person, and the one it's on. */
  private others = new Set<unknown>()
  private message: unknown
  /** The next words are the first of a text. */
  private first = true
  /** Realtime's answers on the side, which nobody hears. */
  private aside = new Set<unknown>()
  /** Realtime is playing its answer, which goes on after the answer has ended, and whether it has. */
  private playing = false
  private ended = false

  /** What an event means, in order. Plain text is an answer itself. */
  read(event: unknown): Step[] {
    if (typeof event === 'string') return this.say(event)
    if (!event || typeof event !== 'object') return []
    const fields = event as Fields
    const type = text(fields.type)
    if (type) return this.readType(type, fields)
    // The other choices are other answers to the same question.
    const choice = list(fields.choices).find(({ index }) => !index)
    if (!choice) return []
    const delta: Fields = choice.delta ?? {}
    // Some put the last words, or all of them, in the piece that says why it stopped.
    const steps = this.say(delta.content)
    return [...steps, ...(choice.finish_reason ? this.end(stopped(choice.finish_reason)) : this.enter(piece(delta)))]
  }

  private readType(type: string, fields: Fields): Step[] {
    // Someone else's doing. AG-UI marks everything a helper does, and it isn't this one who is speaking.
    if (fields.subagentRunId && type !== 'SUBAGENT_STARTED') return []
    const id = fields.response_id ?? fields.response?.id
    if (id && fields.response?.conversation_id === null) this.aside.add(id)
    if (this.aside.has(id)) return []
    if (type.startsWith('output_audio_buffer.')) return this.readPlaying(type)
    if (type === 'input_audio_buffer.speech_started') this.ended = false
    if (starts.has(type)) {
      this.ended = false
      this.last = undefined
      this.using.clear()
      this.others.clear()
    }
    if (type.startsWith('TEXT_MESSAGE_') && this.isOthers(type, fields)) return []
    if (texts.has(type)) this.first = true
    if (calls.has(type)) this.using.add(fields.toolCallId)
    if (results.has(type) && !fields.preliminary) this.using.delete(fields.toolCallId)
    const ending = Object.hasOwn(endings, type)
    const rule = ending ? endings[type] : Object.hasOwn(rules, type) ? rules[type] : undefined
    let state = typeof rule === 'function' ? rule(fields) : rule
    // Told to stop after so many steps, it ends on a tool that's already finished, and nothing follows.
    if (type === 'finish' && state === 'working' && !this.using.size) state = 'done'
    if (type === 'response.done' && state === 'done' && this.playing) {
      this.ended = true
      return []
    }
    const steps = ending ? this.end(state) : this.enter(state)
    return Object.hasOwn(said, type) ? [...steps, ...this.say(said[type](fields))] : steps
  }

  /** A call says when its sound has played to the end, or was cut off. */
  private readPlaying(type: string): Step[] {
    if (type === 'output_audio_buffer.started') {
      this.playing = true
      return this.enter('speaking')
    }
    if (type !== 'output_audio_buffer.stopped' && type !== 'output_audio_buffer.cleared') return []
    const { ended } = this
    this.playing = this.ended = false
    return ended ? this.end(type.endsWith('stopped') ? 'done' : 'cancelled') : []
  }

  private enter(state: Reading): Step[] {
    if (!state || state === this.last) return []
    this.last = state
    if (state !== 'speaking') this.first = true
    return [state]
  }

  private end(state: Reading): Step[] {
    return state !== 'error' && holds.has(this.last) ? [] : this.enter(state)
  }

  /** Words mean that it's answering, even if nothing said so. */
  private say(value: unknown): Step[] {
    const words = text(value)
    if (!words || holds.has(this.last)) return []
    const { first } = this
    this.first = false
    return [...this.enter('speaking'), { words, ...(first && { first }) }]
  }

  /** Only a message's first event has to say whose it is, and chunks don't have to say which message they're in. */
  private isOthers(type: string, { role, messageId }: Fields): boolean {
    // Chunks have no start, only another message.
    if (messageId && messageId !== this.message) this.first = true
    if (messageId) this.message = messageId
    if (role && role !== 'assistant') this.others.add(this.message)
    else if (role || type === 'TEXT_MESSAGE_START') this.others.delete(this.message)
    return this.others.has(this.message)
  }
}

/* ---------- Streams ---------- */

export type Stream<T> = AsyncIterable<T> | ReadableStream<T>

/** Goes through a stream. Some browsers can't yet do that with a ReadableStream by themselves. */
export async function* itemsOf<T>(stream: Stream<T>): AsyncGenerator<T, void, undefined> {
  if (Symbol.asyncIterator in stream) return yield* stream
  const reader = (stream as ReadableStream<T>).getReader()
  let finished = false
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      yield value
    }
    finished = true
  } finally {
    // As when a browser does it: leaving early stops the stream.
    if (!finished) await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

/**
 * The OpenAI and Anthropic SDKs end a stopped stream as if it had finished, but their streams can tell.
 * Only for one that ended quietly, because they also stop a stream that failed, and then throw.
 */
export const wasStopped = (stream: unknown): boolean =>
  (stream as { controller?: { signal?: AbortSignal } }).controller?.signal?.aborted === true

/** Stopped on purpose, rather than failed, as browsers say it and as the OpenAI and Anthropic SDKs do. */
export function isAbort(error: unknown): boolean {
  const { name, message } = (error ?? {}) as Partial<Error>
  return name === 'AbortError' || name === 'APIUserAbortError' || message === 'Request was aborted.'
}
