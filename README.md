# smugshot-character

<p align="center">
  <img src="https://api.getsmugshot.com/v1/rosa.svg?expression=smirk&amp;from=neutral&amp;loop&amp;frame=pop&amp;size=192" width="96" height="96" alt="Rosa, smirking">
  <img src="https://api.getsmugshot.com/v1/theo.svg?expression=thinking&amp;from=neutral&amp;loop&amp;frame=pop&amp;size=192" width="96" height="96" alt="Theo, thinking">
  <img src="https://api.getsmugshot.com/v1/june%20l.svg?expression=skeptical&amp;from=neutral&amp;loop&amp;frame=pop&amp;size=192" width="96" height="96" alt="June, skeptical">
  <img src="https://api.getsmugshot.com/v1/sam.svg?expression=happy&amp;from=neutral&amp;loop&amp;frame=pop&amp;size=192" width="96" height="96" alt="Sam, happy">
  <img src="https://api.getsmugshot.com/v1/ada.svg?expression=wink&amp;from=neutral&amp;loop&amp;frame=pop&amp;size=192" width="96" height="96" alt="Ada, winking">
</p>

Characters for AI conversations. They think, talk, and react to each other, right in your page.
One HTML tag per character. Give it the stream you already have, and it shows what the agent is doing and speaks its answer.

- **Small and self-contained.** Every character and expression is inside, about 75 KB gzipped. It makes no requests.
- **Any page.** It's a custom element, so it works with React, Vue, Svelte or none, and under a strict Content Security Policy.
- **Knows the streams.** Anthropic, OpenAI (Responses, Chat Completions, Realtime), the Vercel AI SDK and AG-UI, or plain text.

To start from a working app instead, [smugshot-starter](https://github.com/mettamatt/smugshot-starter) is three agents and you in one
thread, in plain TypeScript or React. It plays a recording with no key, and talks to Claude after a one-line change.

[See them in a thread](https://getsmugshot.com) · [Documentation](https://getsmugshot.com/docs/) · [Make someone](https://getsmugshot.com/make/) · [npm](https://www.npmjs.com/package/smugshot-character)

## Try it

```sh
npm install smugshot-character
```

```html
<smugshot-character id="ada" seed="ada" size="96" aria-label="Ada"></smugshot-character>
```

```js
import 'smugshot-character'

const ada = document.querySelector('#ada')
const stream = await anthropic.messages.create({ model, max_tokens, messages, stream: true })
for await (const event of ada.follow(stream)) {
  // show the answer as you already do. The events come through unchanged
}
```

The same text in `seed` is the same person within a version, and a short code in `character` is the same person in every version. Letting a cast react to each other, a feeling from the agent, a real voice,
and starting from a photo are all in [the documentation](character/README.md), which is also on [the website](https://getsmugshot.com/docs/).

## This repository

The complete source of each published version of `smugshot-character`, now 0.3.1, with the tests.
I work on it in a private repository, alongside the Smugshot website and API, and copy each release here.
That's why it has `src/` and `api/` folders: the package shares that code with them, and keeps the same layout
so nothing has to be rewritten on the way out. The website and API themselves aren't here.

```sh
npm ci
npm test
npm run build    # the package, in dist-character/
npm run sheets   # the parts sheets the matcher shows a model, after changing artwork. Needs rsvg-convert, from librsvg
```

Bug reports and feature requests are welcome. I'm not taking pull requests for now.

## License

MIT, in [LICENSE](LICENSE). The artwork that came from Avataaars, by Pablo Stanley and Fang-Pen Lin, is MIT too:
[third-party/avataaars-LICENSE](third-party/avataaars-LICENSE). Smugshot is a trademark, which the license doesn't cover.
