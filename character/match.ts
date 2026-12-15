import type Anthropic from '@anthropic-ai/sdk'
import { readAvatar, writeAvatar, type Problem } from '../api/options'
import { toSvg } from '../src/lib/avatar'
import * as catalog from '../src/lib/catalog'
import type { Choice } from '../src/lib/catalog'
import { writeCode } from '../src/lib/code'
import { sheets as drawnSheets } from './sheets'

/**
 * Matching a photo to parts and colors, with a vision model. Only ever picks from the catalog, and nothing is
 * measured from the face, so the avatar holds nothing of it for face recognition to go on, which we tested.
 * The photo is used for one request and kept nowhere. For servers: it needs an Anthropic client, with a key
 * that must never reach a browser. `smugshot-character/match` in the package, and POST /v1/match in the API.
 */

/** Tested against other models on real photos: Opus, with a second look, was as recognizable as a match by hand. */
export const MODEL = 'claude-opus-5-5'

/** What a photo is matched to. Clothes, background and the rest are made up, and stay the person's to choose. */
const kinds = {
  hair: catalog.hairGroups.flatMap((group): Choice[] => [...group.choices]),
  face: catalog.faces,
  eyes: catalog.eyes,
  brows: catalog.brows,
  nose: catalog.noses,
  mouth: catalog.mouths,
  beard: catalog.beards,
  glasses: catalog.glasses,
  liner: catalog.liners,
  expression: catalog.expressions.filter(([id]) => ['neutral', 'smile', 'happy'].includes(id)),
} satisfies Record<string, readonly Choice[]>

type Kind = keyof typeof kinds

const details: readonly Choice[] = [...catalog.skinDetails, ...catalog.earDetails]

/**
 * Lines of age are never in the first match. Nobody should feel judged, so it errs on the side of younger, and
 * the lines the photo shows are offered as a second guess, for the person to choose.
 */
const lines: ReadonlySet<string> = new Set(['smile-lines', 'eye-lines', 'forehead-lines', 'frown-lines'])

/** Kinds that can be wrong in ways that matter, so the person is offered a second guess. */
const uncertain = ['hair', 'face', 'eyes', 'brows', 'nose', 'mouth'] as const satisfies readonly Kind[]

const ids = (list: readonly Choice[]) => list.map(([id]) => id)
const hex = (description: string) => ({ type: 'string', description: `${description} Six hex digits, without #.` })

/** Structured output, so every id is one the catalog has. Colors are checked afterwards, by readAvatar. */
export const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['people', ...Object.keys(kinds), 'details', 'skinColor', 'hairColor', 'beardColor', 'eyesColor', 'lipstickColor', 'eyeshadowColor', 'alsoLikely'],
  properties: {
    people: { type: 'string', enum: ['one', 'none', 'several'], description: 'How many faces the photo clearly shows.' },
    ...Object.fromEntries(Object.entries(kinds).map(([kind, list]) => [kind, { type: 'string', enum: ids(list) }])),
    details: { type: 'array', items: { type: 'string', enum: ids(details).filter((id) => !lines.has(id)) } },
    skinColor: hex('The midtone of the cheek in even light, not a shadow or a highlight.'),
    hairColor: hex('The hair, or the brows when there is no hair.'),
    beardColor: { type: 'string', description: 'Six hex digits without #, or "same" when it matches the hair.' },
    eyesColor: hex('The iris.'),
    lipstickColor: { type: 'string', description: 'Six hex digits without #, or "none" unless lipstick is plainly worn.' },
    eyeshadowColor: { type: 'string', description: 'Six hex digits without #, or "none" unless eyeshadow is plainly worn.' },
    alsoLikely: {
      type: 'object',
      additionalProperties: false,
      required: [...uncertain, 'lines'],
      description: 'For each kind, up to two other ids that could also fit, most likely first. Empty when sure.',
      properties: {
        ...Object.fromEntries(uncertain.map((kind) => [kind, { type: 'array', items: { type: 'string', enum: ids(kinds[kind]) } }])),
        lines: { type: 'array', items: { type: 'string', enum: [...lines] }, description: 'The lines the photo plainly shows. Empty when none.' },
      },
    },
  },
} as const

export const instructions = `You turn a photo of a person into choices for a cartoon avatar made only of ready-made parts. People use it to make an avatar of themselves that their friends and coworkers would recognize.

The images before the photo are sheets of every part of each kind, each labeled with its id. Pick the closest part of each kind, and the colors by eye.

- Look hardest at the hair: cut, length, texture, where it parts, and whether it falls over the forehead or is swept back off it. Then glasses and facial hair. They are what people recognize first.
- Colors are what the photo shows in even light, not in shadow or highlight. The suggested colors are only a guide: don't round to one unless it matches.
- Add freckles wherever the photo shows them. Lines around the eyes, mouth and forehead never go in details: list the ones the photo plainly shows in alsoLikely.lines, and the person can add them. Stubble only where hair shows, not shadow.
- Go only by what the photo shows. When something is hidden or unclear, pick the most ordinary choice.
- Be kind. Lean toward how they would like to look. Never pick short-balding as the main choice: pick the full cut it is closest to, and put short-balding first in alsoLikely if it fits.
- Don't guess who they are: not their race, gender, age or religion. Choose a hijab, turban, hat, makeup or earrings only when the photo shows one.
- expression is whichever of neutral, smile or happy the photo shows.
- If the photo does not clearly show one person's face, say so in people, and fill in the rest with anything.`

export interface Sheet {
  /** Which kind of part it shows, such as "hair". */
  kind: string
  source: Anthropic.ImageBlockParam['source']
}

export interface Photo {
  /** Base64, without a data: prefix. */
  data: string
  type: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'
}

export interface MatchOptions {
  /** Your own, such as `new Anthropic()`, which reads ANTHROPIC_API_KEY. Nothing else is needed from it. */
  client: Pick<Anthropic, 'messages'>
  model?: string
  /** The parts sheets. Only for testing others: the ones inside are what was tested. */
  sheets?: readonly Sheet[]
  effort?: Anthropic.OutputConfig['effort']
  /**
   * A first match and a picture of it, so that a second look can correct it, which makes a much better match.
   * Draw the picture from `secondLookPicture()`, as a PNG.
   */
  previous?: { avatar: Record<string, unknown>; picture: Photo }
}

/** What a second guess changes. Lines are never in the best match, so "lines" adds the ones the photo shows. */
export type Change = Kind | 'lines'

export type Match =
  | {
      people: 'one'
      /** As a request to POST /v1/avatars. Clothes and background are made up. */
      avatar: Record<string, unknown>
      /** The same person as a short code, for `<smugshot-character character="…">`. */
      code: string
      /** The same person with one second guess each, for the person to choose from, and what it changes. */
      likely: { change: Change; avatar: Record<string, unknown>; code: string }[]
      usage: Anthropic.Usage
    }
  | { people: 'none' | 'several'; usage: Anthropic.Usage }
  | { problems: Problem[]; usage: Anthropic.Usage }

const noUsage = { input_tokens: 0, output_tokens: 0 } as Anthropic.Usage

/** The parts sheets, then the photo. The sheets never change, so they are cached between people. */
function content(photo: Photo, sheets: readonly Sheet[], previous?: MatchOptions['previous']): Anthropic.ContentBlockParam[] {
  const blocks = sheets.flatMap((sheet, n): Anthropic.ContentBlockParam[] => [
    { type: 'text', text: `Every ${sheet.kind}:` },
    { type: 'image', source: sheet.source, ...(n === sheets.length - 1 && { cache_control: { type: 'ephemeral' } }) },
  ])
  return [
    ...blocks,
    { type: 'text', text: 'The photo:' },
    { type: 'image', source: { type: 'base64', media_type: photo.type, data: photo.data } },
    ...(previous ? second(previous) : []),
  ]
}

/** A second look: the avatar a first match made, beside the photo, to correct part by part. */
function second({ avatar, picture }: NonNullable<MatchOptions['previous']>): Anthropic.ContentBlockParam[] {
  return [
    { type: 'text', text: `An avatar made for them from these choices:\n${JSON.stringify(avatar)}` },
    { type: 'image', source: { type: 'base64', media_type: picture.type, data: picture.data } },
    { type: 'text', text: 'Compare it with the photo, part by part and color by color, and answer again with whatever would make it look more like them. Keep what already fits. people is about the photo alone, so it stays one.' },
  ]
}

/** What the model answered, as a request to readAvatar. */
function asRequest(answer: Record<string, unknown>): Record<string, unknown> {
  const request: Record<string, unknown> = {}
  for (const kind of Object.keys(kinds)) request[kind] = answer[kind]
  request.details = (answer.details as unknown[] | undefined)?.filter((id) => !lines.has(id as string))
  for (const color of ['skinColor', 'hairColor', 'eyesColor', 'lipstickColor', 'eyeshadowColor']) request[color] = answer[color]
  if (answer.beardColor !== 'same') request.beardColor = answer.beardColor
  return request
}

/**
 * Matches a photo to parts and colors. Everything it answers goes through readAvatar, like any request,
 * so a bad color or a missing part is a problem, never markup.
 */
export async function matchPhoto(
  photo: Photo,
  { client, model = MODEL, sheets = drawnSheets, effort = 'medium', previous }: MatchOptions,
  random = Math.random,
): Promise<Match> {
  // It goes into the prompt, so only choices from the catalog, written by us, ever do.
  if (previous) {
    const read = readAvatar(previous.avatar)
    if ('problems' in read) return { problems: read.problems.map((p) => ({ ...p, option: `previous.${p.option}` })), usage: noUsage }
    previous = { avatar: writeAvatar(read.avatar), picture: previous.picture }
  }
  const response = await client.messages.create({
    model,
    max_tokens: 16000,
    system: instructions,
    messages: [{ role: 'user', content: content(photo, sheets, previous) }],
    output_config: { effort, format: { type: 'json_schema', schema } },
  })
  const { usage } = response
  const text = response.content.find((block) => block.type === 'text')
  if (response.stop_reason !== 'end_turn' || !text) {
    return { problems: [{ option: 'photo', message: `The model stopped without an answer (${response.stop_reason})` }], usage }
  }
  let answer: Record<string, unknown>
  try {
    answer = JSON.parse(text.text) as Record<string, unknown>
  } catch {
    return { problems: [{ option: 'photo', message: 'The model did not answer in JSON' }], usage }
  }
  // A second look sees the avatar too, which is a face, so only the first look says who is in the photo.
  if (answer.people !== 'one' && !previous) return { people: answer.people === 'several' ? 'several' : 'none', usage }

  const main = readAvatar(asRequest(answer), random)
  if ('problems' in main) return { problems: main.problems, usage }
  const avatar = writeAvatar(main.avatar)
  const code = writeCode(main.avatar)

  // The whole avatar is given, so nothing is made up again, and only the one part differs.
  const also = (answer.alsoLikely ?? {}) as Partial<Record<Kind | 'lines', string[]>>
  const shown = (also.lines ?? []).filter((id) => lines.has(id))
  const swaps: [Change, Record<string, unknown>][] = [
    ...uncertain.flatMap((kind): [Kind, Record<string, unknown>][] => {
      const second = also[kind]?.find((id) => id !== answer[kind])
      return second ? [[kind, { [kind]: second }]] : []
    }),
    ...(shown.length ? [['lines', { details: [...(avatar.details as string[]), ...shown] }] as [Change, Record<string, unknown>]] : []),
  ]
  const likely = swaps.flatMap(([change, swap]) => {
    const result = readAvatar({ ...avatar, ...swap })
    return 'avatar' in result ? [{ change, avatar: writeAvatar(result.avatar), code: writeCode(result.avatar) }] : []
  })
  return { people: 'one', avatar, code, likely, usage }
}

/** What the second look was tested with: the same gray shirt on the same gray, close up, so only the person shows. */
export const secondLookLook = { clothes: 'shirt-crew-neck', clothesColor: '929598', backgroundColor: 'e6e6e6', frame: 'close' } as const

/**
 * A match drawn for its second look, as an SVG 512 pixels square. Draw it as a PNG, with a canvas or anything
 * else, and pass it as `previous.picture`, with the match's avatar as `previous.avatar`.
 */
export function secondLookPicture(avatar: Record<string, unknown>): string {
  const result = readAvatar({ ...avatar, ...secondLookLook })
  if ('problems' in result) throw new TypeError(`Not an avatar: ${result.problems.map((p) => p.option).join(', ')}`)
  return toSvg(result.avatar, 512)
}
