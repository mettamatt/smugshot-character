import * as catalog from '../src/lib/catalog'
import type { Expression } from '../src/lib/catalog'

/**
 * The fifteen feelings a face can show, in plain words, for people and for language models choosing one.
 * Expressions bend a person's own face, so each says what moves.
 */
const descriptions: Record<Expression, string> = {
  neutral: 'Calm, at rest, feeling nothing in particular.',
  smile: 'Pleased and friendly, with a closed smile.',
  happy: 'Glad, with an open smile that shows teeth.',
  laughing: 'Finding something funny, mouth wide open.',
  smirk: 'Smug or sly, one corner of the mouth up and one brow raised.',
  wink: 'Playful, or in on a joke, one eye shut.',
  'side-eye': 'Doubting or judging someone, eyes turned to the side.',
  unimpressed: 'Bored or not amused, with heavy lids and a flat mouth.',
  omg: 'Delighted and amazed, eyes wide and smiling with an open mouth.',
  thinking: 'Working something out, looking up at a thought bubble.',
  skeptical: 'Not convinced, one brow up and looking away.',
  surprised: 'Caught off guard, eyes wide and mouth open in an O.',
  sad: 'Down or disappointed, brows raised in the middle and a small frown.',
  worried: 'Anxious or afraid, with brows up and a tense open mouth.',
  angry: 'Cross, brows pulled down and together, mouth tight.',
}

/**
 * Other people's words for feelings, and the face each one gets. Apps pass on whatever their classifier
 * or model says, so these take the labels of the common ones as they are written. Several have no face
 * of their own, such as fear and disgust, and get the nearest. This mapping is a judgment, not a finding.
 */
export const vocabularies: Record<string, { source: string; words: Record<string, Expression> }> = {
  goEmotions: {
    source: 'The 28 labels of Google\'s GoEmotions dataset, used by many text classifiers',
    words: {
      admiration: 'omg', amusement: 'laughing', anger: 'angry', annoyance: 'unimpressed', approval: 'smile',
      caring: 'smile', confusion: 'skeptical', curiosity: 'thinking', desire: 'happy', disappointment: 'sad',
      disapproval: 'unimpressed', disgust: 'side-eye', embarrassment: 'worried', excitement: 'omg', fear: 'worried',
      gratitude: 'smile', grief: 'sad', joy: 'happy', love: 'happy', nervousness: 'worried',
      optimism: 'smile', pride: 'smirk', realization: 'surprised', relief: 'smile', remorse: 'sad',
      sadness: 'sad', surprise: 'surprised', neutral: 'neutral',
    },
  },
  basic: {
    source: 'The six basic emotions (Ekman), and contempt, as nouns and adjectives',
    words: {
      anger: 'angry', angry: 'angry', disgust: 'side-eye', disgusted: 'side-eye', fear: 'worried', afraid: 'worried',
      scared: 'worried', fearful: 'worried', happiness: 'happy', happy: 'happy', joy: 'happy', sadness: 'sad', sad: 'sad',
      surprise: 'surprised', surprised: 'surprised', contempt: 'unimpressed', contemptuous: 'unimpressed',
    },
  },
  sentiment: {
    source: 'Three-way sentiment, as most sentiment models give it',
    words: { positive: 'smile', neutral: 'neutral', negative: 'sad' },
  },
  agent: {
    source: 'What an AI agent or assistant is doing',
    words: {
      idle: 'neutral', listening: 'neutral', waiting: 'neutral', thinking: 'thinking', reasoning: 'thinking',
      working: 'thinking', speaking: 'smile', done: 'happy', success: 'happy', error: 'worried', failed: 'worried',
    },
  },
  everyday: {
    source: 'Everyday words, and what people and language models often say instead',
    words: {
      calm: 'neutral', glad: 'happy', cheerful: 'happy', joyful: 'happy', pleased: 'smile', content: 'smile',
      friendly: 'smile', grateful: 'smile', thankful: 'smile', amused: 'laughing', funny: 'laughing', lol: 'laughing',
      haha: 'laughing', smug: 'smirk', proud: 'smirk', sly: 'smirk', playful: 'wink', cheeky: 'wink', flirty: 'wink',
      joking: 'wink', judging: 'side-eye', suspicious: 'side-eye', annoyed: 'unimpressed', bored: 'unimpressed',
      meh: 'unimpressed', excited: 'omg', amazed: 'omg', delighted: 'omg', wow: 'omg', curious: 'thinking',
      pondering: 'thinking', confused: 'skeptical', doubtful: 'skeptical', unconvinced: 'skeptical',
      shocked: 'surprised', astonished: 'surprised', startled: 'surprised', upset: 'sad', unhappy: 'sad',
      disappointed: 'sad', crying: 'sad', nervous: 'worried', anxious: 'worried', embarrassed: 'worried',
      concerned: 'worried', mad: 'angry', furious: 'angry', frustrated: 'angry',
    },
  },
}

/** Lowercase, with spaces and underscores as hyphens, so "Side eye" and "side_eye" are side-eye. */
const normal = (word: string) => word.trim().toLowerCase().replace(/[\s_]+/g, '-')

/** Every word accepted, and the feeling it means. A Map, so that words such as "constructor" mean nothing. */
const words = new Map<string, Expression>()
for (const [id, label] of catalog.expressions) {
  words.set(id, id)
  words.set(normal(label), id)
}
for (const { words: theirs } of Object.values(vocabularies)) {
  for (const [word, id] of Object.entries(theirs)) if (!words.has(word)) words.set(word, id)
}

/**
 * The feeling a word means. Anything else, including nothing, is neutral, because a picture in an
 * <img> can't show an error, and a calm face is the least wrong.
 */
export function feeling(word: string): { id: Expression; known: boolean } {
  const id = words.get(normal(word))
  return id ? { id, known: true } : { id: 'neutral', known: false }
}

/** For GET /v1/feelings. */
export function listFeelings() {
  return {
    feelings: catalog.expressions.map(([id, label]) => ({
      id,
      label,
      description: descriptions[id],
      words: [...words].filter(([word, to]) => to === id && word !== id).map(([word]) => word),
    })),
    unknown: 'neutral',
    vocabularies,
  }
}
