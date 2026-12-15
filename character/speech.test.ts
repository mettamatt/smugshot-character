import { describe, expect, it } from 'vitest'
import { pace, Speech } from './speech'

/** How many times the mouth opens, and when it's all said. */
function say(pieces: string[], behind?: number) {
  const speech = new Speech()
  speech.begin(0, behind)
  for (const piece of pieces) speech.add(piece, 0)
  speech.finish(0)
  let count = 0
  let before = 0
  for (let ms = 0; ms < speech.end; ms += 5) {
    const { open } = speech.at(ms)
    if (open > 0.3 && before <= 0.3) count++
    before = open
  }
  return { count, end: speech.end }
}
const count = (...pieces: string[]) => say(pieces).count

describe('speech', () => {
  it('says the same however the words are split', () => {
    const text = 'It will rain in Oslo until about four, so take a coat.'
    expect(count(text)).toBe(16)
    for (const size of [1, 2, 3, 7]) expect(count(...text.match(new RegExp(`.{1,${size}}`, 'g'))!), `${size}`).toBe(16)
  })

  it('opens for words in any writing, and not for symbols', () => {
    expect(count('ét', 'é')).toBe(2)
    expect(count('明日は雨です。')).toBe(6)
    expect(count('오늘은 비가')).toBe(5)
    expect(count('Сегодня дождь')).toBeGreaterThan(3)
    expect(count('## - **Rain** | — | 🌧')).toBe(1)
    expect(count('')).toBe(0)
  })

  it('pauses after a sentence, even in quotes', () => {
    const { syllable, pauses } = pace
    for (const text of ['Oh.', '“Oh.”', '**Oh!**', 'Oh。']) expect(say([text]).end, text).toBeGreaterThanOrEqual(syllable[0] + pauses[2])
    expect(say(['Oh']).end).toBeLessThanOrEqual(syllable[1] + pauses[0])
  })

  it('says a word once it is whole, and does not wait for one that never ends', () => {
    const speech = new Speech()
    speech.begin(0)
    speech.add('rai', 0)
    expect(speech.end).toBe(0)
    speech.add('n ', 0)
    const one = speech.end
    expect(one).toBeGreaterThan(0)
    speech.add('https://example.com/a/rather/long/address', 0)
    expect(speech.end).toBeGreaterThan(one)
  })

  it('never falls far behind, and goes on from now when it was waiting', () => {
    const most = pace.behind + pace.syllable[1] + pace.pauses[2]
    const speech = new Speech()
    speech.begin(0, pace.behind)
    for (let now = 0; now < 5000; now += 10) {
      speech.add('extraordinarily many words. ', now)
      expect(speech.end - now).toBeLessThanOrEqual(most)
      expect(speech.end - now).toBeGreaterThan(pace.behind - 10)
    }
    speech.add('again ', 20_000)
    expect(speech.at(20_050).open).toBeGreaterThan(0)
  })
})
