/**
 * The same turn, as each provider streams it: it thinks, uses a tool, thinks about the result and answers.
 * For the tests and the demo. Each has only the fields that matter here, and follows the provider's own types.
 */
const answer = ['It will ', 'rain in ', 'Oslo until ', 'about four, ', 'so take ', 'a coat.']

/** The turn with these words as its answer, in these pieces. */
export const answering = (words: string[]): Record<string, object[]> => ({
  Anthropic: [
    { type: 'message_start', message: { role: 'assistant', content: [] } },
    { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'I need the forecast.' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 't1', name: 'weather', input: {} } },
    { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"city":"Oslo"}' } },
    { type: 'content_block_stop', index: 1 },
    { type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null } },
    { type: 'message_stop' },
    // The app runs the tool and asks again.
    { type: 'message_start', message: { role: 'assistant', content: [] } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '', citations: null } },
    ...words.map((text) => ({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } })),
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null } },
    { type: 'message_stop' },
  ],
  'OpenAI Responses': [
    { type: 'response.created', response: { status: 'in_progress', output: [] } },
    { type: 'response.in_progress', response: { status: 'in_progress', output: [] } },
    { type: 'response.output_item.added', output_index: 0, item: { type: 'reasoning', id: 'r1', summary: [] } },
    { type: 'response.output_item.added', output_index: 1, item: { type: 'web_search_call', id: 'w1', status: 'in_progress' } },
    { type: 'response.web_search_call.searching', output_index: 1, item_id: 'w1' },
    { type: 'response.web_search_call.completed', output_index: 1, item_id: 'w1' },
    { type: 'response.output_item.added', output_index: 2, item: { type: 'reasoning', id: 'r2', summary: [] } },
    { type: 'response.output_item.added', output_index: 3, item: { type: 'message', id: 'm1', role: 'assistant', content: [] } },
    ...words.map((delta) => ({ type: 'response.output_text.delta', output_index: 3, item_id: 'm1', delta })),
    {
      type: 'response.completed',
      response: {
        status: 'completed',
        output: [{ type: 'reasoning' }, { type: 'web_search_call' }, { type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: words.join('') }] }],
      },
    },
  ],
  'Chat Completions': [
    { object: 'chat.completion.chunk', choices: [{ index: 0, delta: { role: 'assistant', content: null }, finish_reason: null }] },
    { object: 'chat.completion.chunk', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'weather', arguments: '' } }] }, finish_reason: null }] },
    { object: 'chat.completion.chunk', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: '{"city":"Oslo"}' } }] }, finish_reason: null }] },
    { object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] },
    { object: 'chat.completion.chunk', choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }] },
    ...words.map((content) => ({ object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content }, finish_reason: null }] })),
    { object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
    // With usage turned on, one more comes with nothing in it.
    { object: 'chat.completion.chunk', choices: [], usage: { total_tokens: 80 } },
  ],
  'AI SDK': [
    { type: 'start', messageId: 'm1' },
    { type: 'start-step' },
    { type: 'reasoning-start', id: '0' },
    { type: 'reasoning-delta', id: '0', delta: 'I need the forecast.' },
    { type: 'reasoning-end', id: '0' },
    { type: 'tool-input-start', toolCallId: 'c1', toolName: 'weather' },
    { type: 'tool-input-delta', toolCallId: 'c1', inputTextDelta: '{"city":"Oslo"}' },
    { type: 'tool-input-available', toolCallId: 'c1', toolName: 'weather', input: { city: 'Oslo' } },
    { type: 'tool-output-available', toolCallId: 'c1', output: 'Rain until 16:00' },
    { type: 'finish-step' },
    { type: 'start-step' },
    { type: 'text-start', id: '1' },
    ...words.map((delta) => ({ type: 'text-delta', id: '1', delta })),
    { type: 'text-end', id: '1' },
    { type: 'finish-step' },
    { type: 'finish', finishReason: 'stop' },
  ],
  'AG-UI': [
    { type: 'RUN_STARTED', threadId: 't1', runId: 'r1' },
    { type: 'TOOL_CALL_START', toolCallId: 'c1', toolCallName: 'weather' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 'c1', delta: '{"city":"Oslo"}' },
    { type: 'TOOL_CALL_END', toolCallId: 'c1' },
    { type: 'TOOL_CALL_RESULT', messageId: 'm1', toolCallId: 'c1', content: 'Rain until 16:00' },
    { type: 'TEXT_MESSAGE_START', messageId: 'm2', role: 'assistant' },
    ...words.map((delta) => ({ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm2', delta })),
    { type: 'TEXT_MESSAGE_END', messageId: 'm2' },
    { type: 'RUN_FINISHED', threadId: 't1', runId: 'r1', outcome: { type: 'success' } },
  ],
})

export const samples = answering(answer)

/**
 * The same turn spoken over a Realtime call, which starts with the person speaking. The answer has all
 * been made long before it has been heard, so `response.done` comes while it's still playing.
 */
export const calling = (words: string[]): object[] => [
  { type: 'input_audio_buffer.speech_started', event_id: 'e1', item_id: 'u1', audio_start_ms: 300 },
  { type: 'input_audio_buffer.speech_stopped', event_id: 'e2', item_id: 'u1', audio_end_ms: 1900 },
  { type: 'response.created', event_id: 'e3', response: { id: 'r1', conversation_id: 'c1', status: 'in_progress', output: [] } },
  { type: 'response.output_item.added', event_id: 'e4', response_id: 'r1', output_index: 0, item: { type: 'function_call', id: 'f1', call_id: 't1', name: 'weather', arguments: '' } },
  { type: 'response.done', event_id: 'e5', response: { id: 'r1', conversation_id: 'c1', status: 'completed', output: [{ type: 'function_call', call_id: 't1', name: 'weather', arguments: '{"city":"Oslo"}' }] } },
  { type: 'response.created', event_id: 'e6', response: { id: 'r2', conversation_id: 'c1', status: 'in_progress', output: [] } },
  { type: 'response.output_item.added', event_id: 'e7', response_id: 'r2', output_index: 0, item: { type: 'message', id: 'm1', role: 'assistant', content: [] } },
  { type: 'output_audio_buffer.started', event_id: 'e8', response_id: 'r2' },
  ...words.map((delta) => ({ type: 'response.output_audio_transcript.delta', event_id: 'e9', response_id: 'r2', item_id: 'm1', output_index: 0, content_index: 0, delta })),
  { type: 'response.done', event_id: 'e10', response: { id: 'r2', conversation_id: 'c1', status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_audio', transcript: words.join('') }] }] } },
  { type: 'output_audio_buffer.stopped', event_id: 'e11', response_id: 'r2' },
]

export const call = calling(answer)
