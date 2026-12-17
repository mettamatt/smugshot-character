# Smugshot

Characters for AI conversations. They think, talk, and react to each other, right in your page.
One HTML tag per character. Give it the stream you already have, and it shows what the agent is doing and speaks its answer.

- **Small and self-contained.** Every character and expression is inside, about 75 KB gzipped. It makes no requests.
- **Any page.** It's a custom element, so it works with React, Vue, Svelte or none, and under a strict Content Security Policy.
- **Knows the streams.** Anthropic, OpenAI (Responses, Chat Completions, Realtime), the Vercel AI SDK and AG-UI, or plain text.

To start from a working app instead, [smugshot-starter](https://github.com/mettamatt/smugshot-starter) is three agents and you in one
thread, in plain TypeScript or React. It plays a recording with no key, and talks to Claude after a one-line change.

## Quickstart

### 1. Install

```sh
npm install smugshot-character
```

```js
import 'smugshot-character' // once, anywhere in your app. It defines <smugshot-character>
```

Without a bundler, serve `node_modules/smugshot-character/dist/index.js` and load it with `<script type="module" src="…">`.

### 2. Put a cast on the page

```html
<smugshot-character id="ada" seed="ada" size="96" aria-label="Ada"></smugshot-character>
<smugshot-character id="theo" seed="theo" size="96" aria-label="Theo"></smugshot-character>
```

`seed` is any text, and the same text is the same person within a version. For someone made on [the website](https://getsmugshot.com),
use `character` with the short code from Copy code instead, which is the same person in every version. Set `aria-label` to the name you show, or screen readers say "Character".

### 3. Hand it the stream

When you have the events as a stream:

```js
const ada = document.querySelector('#ada')

const stream = await anthropic.messages.create({ model, max_tokens, messages, stream: true })
for await (const event of ada.follow(stream)) {
  // show the answer as you already do. The events come through unchanged
}
```

When they arrive one at a time, such as from your server over Server-Sent Events, use `notice()`:

```js
source.onmessage = ({ data }) => ada.notice(JSON.parse(data)) // the provider's own events, not the raw bytes
```

With the Vercel AI SDK's `useChat`, pass it the status: `ada.notice(status)`. More in [Following an AI](#following-an-ai).

`follow()` starts thinking as soon as it's called, and `notice()` at the first event. If your request takes a while before the stream
begins, enter the state yourself first:

```js
ada.enter('thinking')
const response = await fetch('/api/chat', …) // then follow() or notice() its events
```

### 4. Let them react to each other

Whoever speaks, the others look at them. Anything else is yours: they can look, feel and react at the same time.

```js
const cast = [...document.querySelectorAll('smugshot-character')]
for (const character of cast) {
  character.addEventListener('speechstart', () => {
    for (const other of cast) if (other !== character) other.look(character)
  })
}

theo.express('skeptical', 0.7) // until his state changes
```

Events carry their data in `event.detail`, as in `event.detail.text`. A look lasts until the next state: every state but `success`
and `error` says where to look, so when Theo starts speaking himself, he turns to the person, and when he's idle again, his eyes
wander. `look(null)` lets them wander now.

### 5. Let the agent say how it feels (optional)

Add `feelingPrompt()` to the agent's instructions, and it starts each reply with a feeling such as `[feeling:worried]`. `follow()`
and `notice()` find it, and the face shows it. Hide it from people with `readFeeling()`, and keep it in your saved history.
See [Letting the agent say what it feels](#letting-the-agent-say-what-it-feels).

```js
import { feelingPrompt, readFeeling } from 'smugshot-character'

const system = `${yourInstructions}\n\n${feelingPrompt()}`
bubble.textContent = readFeeling(reply).text
```

The prompt is about 200 tokens. It asks for an honest feeling, mostly neutral, never to charm or pressure anyone, and never mentioned
in the reply. Print `feelingPrompt()` to read all of it.

## TypeScript and React

The package has its own types: `CharacterElement`, typed events and everything it exports. `document.querySelector('smugshot-character')`
is typed already. JSX needs to be told about the tag, once, in a `.d.ts` file of yours:

```ts
import type { DetailedHTMLProps, HTMLAttributes } from 'react'
import type { CharacterElement } from 'smugshot-character'

// Not "Attributes", which inside the module below would mean React's own type.
type CharacterAttributes = Partial<Pick<CharacterElement, 'seed' | 'character' | 'expression' | 'strength' | 'state' | 'size' | 'motion' | 'gaze' | 'doze' | 'linger'>>

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'smugshot-character': DetailedHTMLProps<HTMLAttributes<CharacterElement>, CharacterElement> & CharacterAttributes
    }
  }
}
```

Then reach it with a ref to call its methods:

```tsx
const ada = useRef<CharacterElement>(null)
useEffect(() => { ada.current?.notice(status) }, [status])

<smugshot-character ref={ada} seed="ada" size={96} aria-label="Ada" />
```

React 19 sets properties on custom elements, and older versions set attributes. Both work.

## Good to know

- **Frameworks:** every attribute is also a property of the same name, so frameworks can set either.
- **Many characters:** a character only draws while something on it moves, and does nothing while scrolled out of sight, so a page
  can have dozens. For small copies that only show who's who, such as next to each message, use `motion="reduce"` and `doze="0"`:
  they change at once when told, and don't blink, glance or move on their own. Hide them from screen readers with `aria-hidden="true"`.
- **Speech events** come once for each stretch of speech. A reply that uses a tool halfway speaks twice, and so fires both twice.
- **Errors:** it shows `error` when a stream it follows throws, or when the provider says it failed (such as Anthropic's `error`
  event, OpenAI's `response.failed` or AG-UI's `RUN_ERROR`). A stream you stop shows `cancelled`. A request that fails before
  there's a stream is yours to show: `ada.enter('error')`.
- **No state yet:** `state` is an empty string until one is entered.
- **The same state again:** entering the state it's already in applies that state's defaults again, without a `statechange`.
- **`notice()` and feelings:** it reads a feeling at the start of each text and after a tool, as `follow()` does.
- **Strict pages:** it adds no `<style>` and no style attributes to markup, sets its colors from script, which policies allow, and
  makes no requests. So it works under a Content Security Policy without `unsafe-inline`.
- **Servers:** importing it where there is no page does nothing, so server rendering is safe. It comes alive in the browser.
- **Leaving the page:** a character that's removed stops its timers, listeners and sound analysis.
- **Motion:** it follows the system's Reduce Motion setting unless you set `motion`.
- **Versions:** a short code is the same person in every version. A seed is the same person within a version, and a minor version
  that changes the artwork may change who a seed draws, so pin the version if that matters.

## The element

| Attribute | What it does |
| --- | --- |
| `seed` | Any text that doesn't start with `~`, which makes up the same person as the API does |
| `character` | Someone's short code, from Copy code on [the website](https://getsmugshot.com), or written out as in the API's addresses. Wins over `seed`. A wrong one draws nobody, and the console says why |
| `expression` | One of the 15 feelings, or another word the API knows for one: `neutral`, `smile`, `happy`, `laughing`, `smirk`, `wink`, `side-eye`, `unimpressed`, `omg`, `thinking`, `skeptical`, `surprised`, `sad`, `worried` or `angry` |
| `strength` | From 0, neutral, to 1, the full feeling |
| `state` | What the app or agent is doing, from the list below. It sets defaults, and `expression` and `strength` win over them |
| `size` | Pixels across, 64 unless given. The page's own styles win |
| `motion` | `reduce` holds it still and `full` lets it move. Otherwise it follows the system's setting |
| `gaze` | `pointer` makes its eyes follow the pointer when it has nothing else to look at |
| `doze` | Seconds without anything happening until it dozes off. 180 unless given, and 0 for never |
| `linger` | Seconds it stays `done` after an answer it followed. 4 unless given, 0 for not at all, and `Infinity` for until something else happens |

Each is a property too. Attributes are what the page asked for, and properties are what's true now.

```js
ada.look(theo)                     // or { x: -1, y: 0 }, 'user', any element, or null for nowhere in particular
ada.express('worried', 0.5)        // now
ada.feel('worried')                // about the answer it's giving
ada.enter('error', { expression: 'sad' })
await ada.speak('It broke again.') // true if it got to the end, false if it was cut off
ada.stopSpeaking()
```

They combine, so a character can look left, be skeptical and speak all at once. `speak` only moves the mouth. It makes no sound.

With the `wink` expression, the character winks once, keeps the crooked smile and winks again occasionally while idle.
Reduced motion and still pictures show the wink with one eye closed.

With `gaze="pointer"`, a `look()` or a state that looks somewhere wins, and so does an expression that looks away, such as
`thinking`. `look(null)` gives its eyes back to the pointer. It loses interest in a pointer that hasn't moved for four seconds.

- `expressionchange` has `expression` and `strength`.
- `statechange` has `state` and `previous`, for a status line next to the face.
- `speechstart` has `text` and `duration`, in milliseconds, for showing the words as they're said. Along with a stream
  there's no `duration`, and `text` is only the first piece. With a voice, `text` is empty.
- `speechend` has the whole `text` and `finished`. Check `finished` before speaking again, or cutting one thing off starts another.

## Following an AI

Hand a character what an AI streams, and it thinks, works, speaks the answer and finishes along with it. The events come
through unchanged.

```js
const stream = await anthropic.messages.create({ …, stream: true })
for await (const event of ada.follow(stream)) {
  // show the answer as usual
}
```

It knows the events of Anthropic's Messages, OpenAI's Responses, Chat Completions and Realtime, the Vercel AI SDK (both `fullStream`
and what reaches the page) and AG-UI, and takes a stream of plain text. Give it events, not the bytes of a response. For events
that come one at a time, use `ada.notice(event)`, which also takes the `status` from `useChat`. A status has no words in it,
so the mouth stays still.

| State | When | What it does |
| --- | --- | --- |
| `idle` | Nothing is happening | Neutral |
| `typing` | The person is writing. Yours to set | Looks down |
| `listening` | The person is speaking. Yours to set, except on a Realtime call | Looks at them |
| `thinking` | Waiting for the model, or it's reasoning | Looks up, with a thought bubble |
| `working` | Using a tool | Leans over its work |
| `speaking` | Answering | Looks at the person |
| `needs-input` | Waiting for approval or an answer | Looks at the person |
| `done` | The answer ended | A small smile, unless the agent said how it feels, then `idle` after four seconds |
| `success` | Yours to set, because the end of an answer doesn't mean it worked | Happy |
| `error` | It failed | Worried |
| `refused` | The model refused, or a filter stopped it | A little sad |
| `cancelled` | Someone stopped it | Neutral |
| `dozing` | Nothing has happened for three minutes | Shuts its eyes, and nods now and then |

It only dozes off from `idle`, `cancelled` or no state, and only if it wasn't asked to feel or look at anything. Anything you
tell it wakes it up, and so does the pointer if it follows that.

Change what a state does for one character, or add your own, with `states`. Each takes `expression`, `strength`, `look`,
`lean`, which is how far it leans over its work, and `shut`, which is how far its eyes are shut. Both go from 0 to 1,
whatever it feels. Change it for all of them in the `states` this exports.

```js
ada.states = { working: { expression: 'skeptical', look: toolPanel }, deploying: { expression: 'worried', strength: 0.4, lean: 1 } }
ada.enter('deploying')
```

The mouth moves while the words of an answer come in. They come faster than anyone speaks, so it skips some rather
than fall more than 1.5 seconds behind, and waits with its mouth closed when none come.

- It's `done` when its mouth is, up to about two seconds after the stream ends. So right after the loop the state is usually still
  `speaking`. Whatever you ask for in between still holds when it's done, and entering a state yourself replaces it.
- It finishes its words while it starts `working` or waits for approval. Thinking again, failing and being stopped cut it off.
- Your own `speak()` wins over the stream's words, and `stopSpeaking()` silences them, until the stream starts answering again.
- A newer stream cuts off an older one.

To let someone else answer once a character has finished speaking, wait for its state to move on. `speechend` comes once for each
stretch of speech, and an answer that uses a tool has two.

```js
for await (const event of ada.follow(stream)) { … }
if (ada.state === 'speaking') {
  await new Promise((resolve) => ada.addEventListener('statechange', resolve, { once: true }))
}
// now Theo
```

### What each event means

Useful when you fake a stream, or pass on events from your server. Anything else changes nothing.

| State | From |
| --- | --- |
| `thinking` | The start of an answer (Anthropic's `message_start`, OpenAI's `response.created`, the AI SDK's `start`, AG-UI's `RUN_STARTED`), thinking and reasoning, a tool's result, and Anthropic's `pause_turn` |
| `working` | A tool call: Anthropic's `tool_use` blocks, OpenAI's `*_call` items and `tool_calls`, the AI SDK's `tool-input-start` and `tool-call`, AG-UI's `TOOL_CALL_START`. An answer that ends on one, such as with `stop_reason: "tool_use"`, stays `working` until your next request |
| `speaking` | The words of the answer: Anthropic's `text_delta`, OpenAI's `response.output_text.delta` or a Chat Completions `content`, the AI SDK's `text-delta`, AG-UI's `TEXT_MESSAGE_CONTENT`, or plain text |
| `needs-input` | A request for approval: OpenAI's `mcp_approval_request`, the AI SDK's `tool-approval-request`, AG-UI's `RUN_FINISHED` with an interrupt |
| `done` | Any other end of an answer: Anthropic's `stop_reason`, OpenAI's `response.completed` or `finish_reason`, the AI SDK's `finish`, AG-UI's `RUN_FINISHED`. That includes running out of tokens |
| `refused` | A `stop_reason` of `refusal`, a `refusal` part, or a `content_filter` |
| `error` | Anthropic's `error` event, OpenAI's `response.failed`, AG-UI's `RUN_ERROR`, or a stream that throws |
| `cancelled` | A stream you stop, which throws an `AbortError`, the AI SDK's `abort`, or a cancelled run |
| `listening` | Only on a Realtime call, when the person starts speaking |

## People in the cast

A person is the same element, with the short code they made on [the website](https://getsmugshot.com) as `character`, or a seed.
Nothing streams for them, so their states are yours to set:

```js
sam.enter('typing')            // while they write
sam.enter('idle')              // when the message posts
sam.express('smirk')           // if you know how it comes across, until their next state
```

Don't `speak()` what people type: in a thread, only agents talk. While an agent answers, have the others look at it, people too,
as in [Let them react to each other](#4-let-them-react-to-each-other).

## Letting the agent say what it feels

A state says what an agent is doing, not how it feels about its answer. `feel()` does, wherever that comes from:

```js
ada.feel('worried')
```

| | What it's for | How long it lasts |
| --- | --- | --- |
| `enter()`, or a state from a stream | What the agent is doing. Sets a default expression | Until the next state |
| `feel()` | How the agent feels about its answer. Wins over the state's expression | While it's `speaking`, waiting in `needs-input` and `done`. Any other state ends it, and so does speaking again after `done` |
| `express()`, or an expression given to `enter()` | What the app wants to show right now. Wins over both | Until the next state, when the agent's feeling shows again if it still lasts |
| The `expression` attribute | What the page wants. The agent's feelings don't show while it's there, though a stream's states still change the face | As long as it's there |

- So an answer never inherits the last one's feeling, whether that finished, failed, was stopped or is being tried again. `linger`
  doesn't change that: a new answer ends it at once.
- `error`, `refused` and `cancelled` show their own face, whatever it felt.
- `feel('neutral')` is a feeling, so the answer ends without a smile. `feel(undefined)` is none, so it ends with the usual one.
- A word that isn't a feeling changes nothing, and nor does `thinking`, because nobody speaks under a thought bubble.
- The `strength` attribute applies to the agent's feelings too, for a calmer or livelier character.
- Saying the same again does nothing, so it can be called on every render.

### With a word at the start of its text

The simplest way to get a feeling from a model is to ask for one. It costs about 200 tokens in the prompt and 9 in each reply, and no
extra call. `follow()` and `notice()` find it by themselves, and the mouth never says it.

```js
import { feelingPrompt, readFeeling } from 'smugshot-character'

system: `${yours}\n\n${feelingPrompt()}` // "[feeling:worried] Don't send that yet."

const texts = new Map() // one text for each content block, because each can start with a marker
for await (const event of ada.follow(stream)) {
  if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
    texts.set(event.index, (texts.get(event.index) ?? '') + event.delta.text)
    // Never shows any of a marker, even half arrived
    bubble.textContent = [...texts.values()].map((text) => readFeeling(text).text).join('\n\n')
  }
}
history.push({ role: 'assistant', content: [...texts.values()].join('\n\n') }) // markers and all
```

**Keep the marker in what you save and send back to the model.** In our tests, agents whose earlier replies had lost it stopped writing it in about
40% of their next ones. Take it off wherever a person meets the text: on the page, and in what's copied, announced, put in a
notification or sent to a text-to-speech service.

- **One text at a time.** A marker counts at the start of a text. Agents write another after using a tool, and that's often the one that
  matters. So call `readFeeling` on each text of a reply (a content block, an output item or a message part), and not on all
  of them joined. `follow()` also starts again after thinking or a tool. A plain text stream has only one start.
- **Unfinished markers** stay hidden, also when the stream stops there. A marker with an unknown word is hidden too, and has no feeling.
  Anything else, such as `[1]` or `[feeling:]`, is ordinary text.
- **Fewer feelings:** `feelingPrompt(['smile', 'worried'])`, for an agent that shouldn't look skeptical or unimpressed. Neutral is always
  offered. It only asks, and nothing enforces it. To be strict, check the word and use `feel()` yourself.
- **On a server,** import `smugshot-character/feeling`, which has no artwork in it.

With `useChat`, the status has no words in it, so pass on the feeling as well. It's that of the last step, because a tool starts another:

```jsx
const { messages, status } = useChat()
const last = messages.at(-1)
const step = last?.role === 'assistant' ? last.parts.slice(last.parts.findLastIndex(({ type }) => type === 'step-start') + 1) : []
const feeling = step.map((part) => part.type === 'text' && readFeeling(part.text).feeling).findLast(Boolean) || undefined

useEffect(() => { ada.current.notice(status) }, [status])
useEffect(() => { if (status === 'streaming') ada.current.feel(feeling) }, [status, feeling])

// and for each part: <p>{readFeeling(part.text).text}</p>
```

### Without one

Don't ask for a marker in a reply that must be JSON, because it ends up in front of it. Give the JSON a field instead:

```js
ada.enter('thinking')
const { feeling, say } = JSON.parse(await ask())
ada.enter('speaking').feel(feeling)
await ada.speak(say)
ada.enter('done')
```

And not with a model that speaks, such as on a Realtime call, because it would say it out loud.


## Giving it a voice

Give a character the sound it speaks with, and its mouth follows how loud that is, instead of the words of a stream.

```js
ada.voice = audioElement  // or a MediaStream, such as a call, or an AudioNode of your own. null for none
realtime.on('event', (event) => ada.notice(event))
```

It only listens. You still play the sound, and nothing is rerouted, recorded or sent.

- It's `done` when the sound has been quiet for 0.8 seconds. If no sound has started, it waits up to two seconds for one.
- On a Realtime call, `response.done` often comes while the sound is still playing. Over WebRTC, OpenAI also says when the sound
  has ended. Over a WebSocket nothing does, so give it a voice, or it will be `done` too soon. Play the chunks through one
  `GainNode` and give it that.
- Browsers only let a page listen after someone has clicked or typed on it, and Chrome only hears a WebRTC call that's also playing.
- Safari can't listen to an audio element, and no browser lets a page listen to sound from another site unless that site allows it.
  There the mouth moves in a speaking rhythm while the element plays. In Safari, an `AudioNode` gets around that.

## Making someone from a photo

`smugshot-character/match` turns a photo into a character, so people can start from a selfie instead of from scratch. It runs on
your server, with your own Anthropic key, which must never reach a browser. It has no artwork for the page, and needs
`@anthropic-ai/sdk`, which you already have if you use Claude.

```ts
import Anthropic from '@anthropic-ai/sdk'
import { matchPhoto } from 'smugshot-character/match'

const match = await matchPhoto({ data: base64Jpeg, type: 'image/jpeg' }, { client: new Anthropic() })
if ('code' in match) {
  // <smugshot-character character={match.code}>, and match.likely to offer second guesses
} else if ('people' in match) {
  // "none" or "several": ask for a photo of just them
}
```

- It only ever chooses from the same parts and colors people choose from, and measures nothing. So a character holds
  nothing of the face for face recognition to go on, which we tested.
- `likely` is the same person with one part changed each: other hair, `"lines"`, a face, eyes, brows, a nose or a mouth.
  Lines of age are never in the best match, so nobody feels judged. Show "With lines" as one of the choices.
- **A second look makes it much better.** Draw the match from `secondLookPicture(match.avatar)`, an SVG, as a PNG with a
  canvas or any rasterizer, then match again with `previous: { avatar: match.avatar, picture: { data, type: 'image/png' } }`.
  In our blind test, it doubled how often the match was picked over one made by hand.
- It uses Claude Opus 5.5. A match costs about 1 to 2 cents with the parts sheets cached, and a whole selfie with its second
  look about 3 cents and 9 seconds. The first after a quiet spell costs up to about 9 cents, while the cache fills.
- Shrink photos to about 1024 pixels first. Tell people where their photo goes, and keep nothing: no files, no logs.
- Everything it answers is checked against the catalog, so nothing it says can become markup.

## Pictures at an address

Where a script can't go, such as an email, a README or a chat app, a character is also a picture, from the free API at
`https://api.getsmugshot.com`. It needs no key. [The playground](https://api.getsmugshot.com/playground) tries them out.

```html
<img src="https://api.getsmugshot.com/v1/ada.svg?expression=happy" width="96" height="96" alt="Ada, happy">
```

- `/v1/<any text>.svg` is whoever that text makes up, the same one as `seed`. `?expression=` is one of the 15 feelings or another
  word for one (`GET /v1/feelings`), `?strength=` from 0 to 1, `?frame=` `close`, `square`, `pop` or `cutout`, and `?size=` in pixels.
- `/v1/character/<code>/emotion/<feeling>` is someone's short code instead, and `/animate` on the end moves there from `?from=`.
- Like any link, an address can end up in caches, logs and chat apps. To keep someone's choices out of them, use the element,
  or `POST /v1/avatars`, which takes the choices in its body (`GET /v1/options` lists them) and answers with the SVG.
- Pictures may be kept for a day. The artwork still changes, so a seed may draw someone a little different later. A code always means the same choices.
- The API keeps no record of what it draws, and its request logs are off. It runs on Cloudflare, which carries each request.
  Each network address may make 120 requests a minute.
- You may use its pictures as you like, in your products too. It's free, and may change or stop.

## License

MIT, in `LICENSE`. Some of the artwork is adapted from Avataaars, by Pablo Stanley and Fang-Pen Lin, under its own MIT License,
in `THIRD-PARTY-NOTICES`. The license doesn't cover the name Smugshot or its logo, which are trademarks of Matt Westgate.
