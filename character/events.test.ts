import { describe, expect, it } from 'vitest'
import { EventReader, itemsOf } from './events'
import { call, samples } from './samples'

/** The states a list of events goes through. */
function through(events: unknown[], reader = new EventReader()) {
  return events.flatMap((event) => reader.read(event)).filter((step) => typeof step === 'string')
}
/** The words in them. */
function heard(events: unknown[], reader = new EventReader()) {
  return events.flatMap((event) => reader.read(event)).flatMap((step) => (typeof step === 'string' ? [] : step.words))
}
const piece = (delta: object, finish_reason: string | null = null) => ({ object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] })
const completed = (...output: object[]) => ({ type: 'response.completed', response: { output } })

describe('reading events', () => {
  it('follows the same turn from every provider', () => {
    for (const [provider, events] of Object.entries(samples)) {
      expect(through(events), provider).toEqual(['thinking', 'working', 'thinking', 'speaking', 'done'])
    }
  })

  it('gives the words of the answer from every provider, and nothing else', () => {
    for (const [provider, events] of Object.entries(samples)) {
      expect(heard(events), provider).toEqual(['It will ', 'rain in ', 'Oslo until ', 'about four, ', 'so take ', 'a coat.'])
    }
    const cases: [string, object[], string[]][] = [
      ['The AI SDK on a server', [{ type: 'text-start', id: '0' }, { type: 'text-delta', id: '0', text: 'Hi' }], ['Hi']],
      ['AG-UI in chunks', [{ type: 'TEXT_MESSAGE_CHUNK', messageId: 'a', role: 'assistant', delta: 'Hi' }, { type: 'TEXT_MESSAGE_CHUNK', delta: ' you' }], ['Hi', ' you']],
      ['Anthropic citing something', [{ type: 'content_block_delta', delta: { type: 'citations_delta', citation: { cited_text: 'No' } } }], []],
      ['Reasoning', [{ type: 'reasoning-delta', text: 'No' }, { type: 'REASONING_MESSAGE_CONTENT', delta: 'No' }, { type: 'response.reasoning_text.delta', delta: 'No' }, piece({ reasoning_content: 'No' })], []],
      ['Another answer to the same question', [{ choices: [{ index: 1, delta: { content: 'No' }, finish_reason: 'stop' }] }, piece({ content: 'Yes' })], ['Yes']],
      ['Plain text', ['Hel', '', 'lo'] as unknown as object[], ['Hel', 'lo']],
    ]
    for (const [name, events, words] of cases) expect(heard(events), name).toEqual(words)
  })

  it('gives words before the end that comes with them, and knows they are an answer', () => {
    expect(new EventReader().read(piece({ role: 'assistant', content: 'Hi' }, 'stop'))).toEqual(['speaking', { words: 'Hi', first: true }, 'done'])
    // Nothing said that text was starting.
    expect(new EventReader().read({ type: 'response.output_text.delta', delta: 'Hi' })).toEqual(['speaking', { words: 'Hi', first: true }])
  })

  it('gives no words after it has stopped for something', () => {
    for (const end of [{ type: 'error' }, { type: 'abort' }, { type: 'tool-approval-request' }]) {
      expect(heard([{ type: 'text-start' }, end, { type: 'text-delta', delta: 'Late' }])).toEqual([])
      expect(through([end, { type: 'text-delta', delta: 'Late' }])).toHaveLength(1)
    }
  })

  it('knows why an answer ended', () => {
    const cases: [string, object[], string | undefined][] = [
      ['Anthropic refuses', [{ type: 'message_delta', delta: { stop_reason: 'refusal' } }, { type: 'message_stop' }], 'refused'],
      ['Anthropic runs out of room', [{ type: 'message_delta', delta: { stop_reason: 'max_tokens' } }], 'done'],
      ['Anthropic pauses a long turn', [{ type: 'message_delta', delta: { stop_reason: 'pause_turn' } }], 'thinking'],
      ['Anthropic is overloaded', [{ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }], 'error'],
      ['OpenAI refuses', [{ type: 'response.refusal.delta', delta: 'I' }, completed({ type: 'message', content: [{ type: 'refusal', refusal: 'I can’t.' }] })], 'refused'],
      ['OpenAI filters it', [{ type: 'response.incomplete', response: { incomplete_details: { reason: 'content_filter' } } }], 'refused'],
      ['OpenAI runs out of room', [{ type: 'response.incomplete', response: { incomplete_details: { reason: 'max_output_tokens' } } }], 'done'],
      ['OpenAI is steered', [{ type: 'response.incomplete', response: { incomplete_details: { reason: 'steered' } } }], 'thinking'],
      ['OpenAI fails', [{ type: 'response.failed', response: { error: {} } }], 'error'],
      ['OpenAI leaves a call to the app', [completed({ type: 'message' }, { type: 'function_call' })], 'working'],
      ['OpenAI asks for approval', [completed({ type: 'mcp_approval_request' })], 'needs-input'],
      ['Chat Completions refuses', [piece({ refusal: 'I can’t.' }), piece({}, 'stop')], 'refused'],
      ['Chat Completions filters it', [piece({ content: 'Well' }), piece({}, 'content_filter')], 'refused'],
      ['The AI SDK is stopped', [{ type: 'text-start', id: '0' }, { type: 'abort' }, { type: 'finish', finishReason: 'stop' }], 'cancelled'],
      ['The AI SDK fails', [{ type: 'error', errorText: 'No' }, { type: 'finish', finishReason: 'error' }], 'error'],
      ['The AI SDK asks for approval', [{ type: 'tool-approval-request', approvalId: 'a' }, { type: 'finish', finishReason: 'tool-calls' }], 'needs-input'],
      ['The AI SDK approves by itself', [{ type: 'tool-call' }, { type: 'tool-approval-request', isAutomatic: true }], 'working'],
      ['The AI SDK leaves a tool to the app', [{ type: 'tool-call', toolCallId: 'a' }, { type: 'tool-result', toolCallId: 'a', preliminary: true }, { type: 'finish', finishReason: 'tool-calls' }], 'working'],
      ['The AI SDK was told when to stop', [{ type: 'tool-call', toolCallId: 'a' }, { type: 'tool-result', toolCallId: 'a' }, { type: 'finish', finishReason: 'tool-calls' }], 'done'],
      ['AG-UI asks for something', [{ type: 'RUN_FINISHED', outcome: { type: 'interrupt', interrupts: [] } }], 'needs-input'],
      ['AG-UI is stopped', [{ type: 'RUN_FINISHED', outcome: { type: 'cancelled' } }], 'cancelled'],
      ['AG-UI says nothing about how it went', [{ type: 'RUN_FINISHED' }], 'done'],
      ['AG-UI fails', [{ type: 'RUN_ERROR', message: 'No' }], 'error'],
    ]
    for (const [name, events, state] of cases) expect(through(events).at(-1), name).toBe(state)
  })

  it('starts again after anything', () => {
    const reader = new EventReader()
    for (const end of [{ type: 'message_delta', delta: { stop_reason: 'refusal' } }, { type: 'error' }, { type: 'abort' }]) {
      reader.read(end)
      expect(through(samples.Anthropic, reader)).toEqual(['thinking', 'working', 'thinking', 'speaking', 'done'])
    }
  })

  it('leaves out what a helper does, but not that it has one', () => {
    const helper = [{ type: 'SUBAGENT_STARTED' }, { type: 'TEXT_MESSAGE_START' }, { type: 'TEXT_MESSAGE_CONTENT', delta: 'No' }, { type: 'TOOL_CALL_START' }, { type: 'SUBAGENT_ERROR' }]
    const events = [{ type: 'RUN_STARTED' }, ...helper.map((event) => ({ ...event, subagentRunId: 's1' }))]
    expect([through(events), heard(events)]).toEqual([['thinking', 'working'], []])
  })

  it('leaves out words that are not its own', () => {
    const theirs = [
      { type: 'TEXT_MESSAGE_START', messageId: 'a', role: 'user' }, { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a', delta: 'No' },
      { type: 'TEXT_MESSAGE_CHUNK', messageId: 'b', role: 'system', delta: 'No' }, { type: 'TEXT_MESSAGE_CHUNK', delta: 'No' },
    ]
    expect([through(theirs), heard(theirs)]).toEqual([[], []])
    const mine = { type: 'TEXT_MESSAGE_CONTENT', messageId: 'c', delta: 'Yes' }
    expect(heard([...theirs, { type: 'TEXT_MESSAGE_START', messageId: 'c' }, mine, theirs[1], mine])).toEqual(['Yes', 'Yes'])
  })

  it('changes nothing for anything it does not know', () => {
    const odd = [
      null, undefined, 7, '', [], {}, new Uint8Array(4), { type: 7 }, { type: 'constructor' }, { type: '__proto__' }, { type: 'toString' },
      { type: 'ping' }, { type: 'response.something_new' }, { type: 'content_block_start' }, { type: 'content_block_start', content_block: null },
      { type: 'content_block_start', content_block: { type: 'something_new' } }, { type: 'message_delta' }, { type: 'message_delta', delta: {} },
      { type: 'response.output_item.added', item: 'x' }, { choices: 'x' }, { choices: [] }, { choices: [null] }, { choices: [{}] }, { choices: [{ delta: 'x' }] }, { type: 'data-weather', data: {} },
      { type: 'content_block_delta' }, { type: 'content_block_delta', delta: { type: 'text_delta', text: 7 } }, { type: 'text-delta' }, { type: 'text-delta', delta: {} },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: {} },
    ]
    expect(odd.flatMap((event) => new EventReader().read(event))).toEqual([])
    // Ends that don't say how they went are ends all the same.
    expect(through([{ type: 'response.completed' }])).toEqual(['done'])
    expect(through([{ type: 'response.completed', response: { output: [null, 'x', { content: 'x' }] } }])).toEqual(['done'])
  })
})

describe('reading a Realtime call', () => {
  const started = { type: 'output_audio_buffer.started', response_id: 'r' }
  const stopped = { type: 'output_audio_buffer.stopped', response_id: 'r' }
  const cleared = { type: 'output_audio_buffer.cleared', response_id: 'r' }
  const created = { type: 'response.created', response: { id: 'r', conversation_id: 'c' } }
  const done = (status = 'completed', reason?: string, ...output: object[]) => ({ type: 'response.done', response: { id: 'r', conversation_id: 'c', status, status_details: { reason }, output } })
  const speech = { type: 'input_audio_buffer.speech_started' }

  it('follows a call, and is only done once its sound is', () => {
    // The second is for the answer, after the one for having heard.
    expect(through(call)).toEqual(['listening', 'thinking', 'thinking', 'working', 'thinking', 'speaking', 'done'])
    expect(through(call.slice(0, -1)).at(-1)).toBe('speaking')
    expect(heard(call).join('')).toBe('It will rain in Oslo until about four, so take a coat.')
  })

  it('knows why an answer ended', () => {
    const cases: [string, object[], string][] = [
      ['Over a WebSocket, which says nothing about the sound', [created, done()], 'done'],
      ['Someone talks over it', [created, started, speech, done('cancelled', 'turn_detected'), cleared], 'listening'],
      ['Someone talks over the end of it', [created, started, done(), speech, cleared], 'listening'],
      ['The app stops it', [created, started, done('cancelled', 'client_cancelled'), cleared], 'cancelled'],
      ['The app stops the end of it', [created, started, done(), cleared], 'cancelled'],
      ['Another answer begins before the sound ends', [created, started, done(), created, stopped], 'thinking'],
      ['It fails', [created, done('failed')], 'error'],
      ['It is filtered', [created, started, done('incomplete', 'content_filter'), stopped], 'refused'],
      ['It runs out of room', [created, started, done('incomplete', 'max_output_tokens'), stopped], 'done'],
      ['It asks for approval', [created, done('completed', undefined, { type: 'mcp_approval_request' })], 'needs-input'],
      // Such as stopping an answer that has already ended.
      ['An error that a call goes on after', [created, started, { type: 'error', event_id: 'e', error: { message: 'No' } }], 'speaking'],
    ]
    for (const [name, events, state] of cases) expect(through(events).at(-1), name).toBe(state)
  })

  it('leaves out what the person says, and answers on the side', () => {
    const side = [
      { type: 'response.created', response: { id: 's', conversation_id: null } },
      { type: 'response.output_text.delta', response_id: 's', delta: 'No' },
      { type: 'response.done', response: { id: 's', conversation_id: null, status: 'completed' } },
    ]
    const theirs = [{ type: 'conversation.item.input_audio_transcription.delta', delta: 'No' }]
    const events = [created, started, ...side, ...theirs]
    expect([through(events), heard(events)]).toEqual([['thinking', 'speaking'], []])
  })
})

describe('going through a stream', () => {
  /** Like a browser whose streams can't be looped over. */
  function plain(items: string[], cancelled: () => void) {
    const stream = new ReadableStream<string>({
      pull: (controller) => (items.length ? controller.enqueue(items.shift()!) : controller.close()),
      cancel: cancelled,
    }, { highWaterMark: 0 })
    return { getReader: () => stream.getReader() } as ReadableStream<string>
  }

  it('reads one that browsers cannot loop over, and stops it when left early', async () => {
    let cancelled = 0
    const all: string[] = []
    for await (const item of itemsOf(plain(['a', 'b', 'c'], () => cancelled++))) all.push(item)
    expect([all, cancelled]).toEqual([['a', 'b', 'c'], 0])
    for await (const item of itemsOf(plain(['a', 'b', 'c'], () => cancelled++))) if (item === 'b') break
    expect(cancelled).toBe(1)
  })
})
