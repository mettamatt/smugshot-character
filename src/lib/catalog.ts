/** Everything a person can choose, in the order it is shown. */

export type Choice = readonly [id: string, label: string]
export type Swatch = readonly [hex: string, label: string]

export const NONE = 'none'

export const hairGroups = [
  {
    label: 'Short',
    choices: [
      ['no-hair', 'Bald'],
      ['short-caesar', 'Caesar'],
      ['short-side-part', 'Side part'],
      ['short-flat', 'Short flat'],
      ['short-round', 'Short round'],
      ['short-pixie', 'Pixie'],
      ['short-wavy', 'Short wavy'],
      ['short-curly', 'Short curly'],
      ['short-curly-top', 'Curly top'],
      ['short-balding', 'Balding'],
      ['short-shaggy', 'Shaggy'],
      ['short-messy', 'Messy'],
      ['short-mullet', 'Mullet'],
      ['short-coils', 'Short coils'],
      ['short-frizzy', 'Frizzy'],
    ],
  },
  {
    label: 'Long',
    choices: [
      ['long-bob', 'Bob'],
      ['long-bob-bangs', 'Bob with bangs'],
      ['long-shoulder-length', 'Shoulder length'],
      ['long-straight', 'Straight'],
      ['long-straight-swept', 'Straight, swept'],
      ['long-straight-bangs', 'Straight with bangs'],
      ['long-wavy', 'Wavy'],
      ['long-curly', 'Curly'],
      ['long-big-hair', 'Big hair'],
      ['long-afro', 'Afro'],
      ['long-afro-band', 'Afro with band'],
      ['long-locs', 'Long locs'],
      ['long-bun', 'Bun'],
      ['long-shaved-sides', 'Shaved sides'],
      ['long-flower-crown', 'Flower crown'],
    ],
  },
  {
    label: 'Covered',
    choices: [
      ['hijab', 'Hijab'],
      ['turban', 'Turban'],
      ['brimmed-hat', 'Brimmed hat'],
      ['trapper-hat', 'Trapper hat'],
      ['earflap-hat', 'Earflap hat'],
      ['rolled-beanie', 'Rolled beanie'],
      ['cat-beanie', 'Cat beanie'],
    ],
  },
] as const satisfies readonly { label: string; choices: readonly Choice[] }[]

export const beards = [
  [NONE, 'None'],
  ['stubble', 'Stubble'],
  ['beard-short', 'Short beard'],
  ['beard-full', 'Full beard'],
  ['beard-long', 'Long beard'],
  ['moustache-curled', 'Curled moustache'],
  ['moustache-thick', 'Thick moustache'],
] as const satisfies readonly Choice[]

export const faces = [
  ['oval', 'Oval'],
  ['round', 'Round'],
  ['square', 'Square'],
  ['heart', 'Heart'],
  ['long', 'Long'],
  ['soft', 'Soft'],
  ['wide', 'Wide'],
  ['pointed', 'Pointed'],
] as const satisfies readonly Choice[]

export const noses = [
  ['straight', 'Straight'],
  ['small', 'Small'],
  ['button', 'Button'],
  ['narrow', 'Narrow'],
  ['broad', 'Broad'],
  ['round', 'Round'],
  ['arched', 'Arched'],
  ['roman', 'Roman'],
  ['long', 'Long'],
] as const satisfies readonly Choice[]

export const eyes = [
  ['almond', 'Almond'],
  ['round', 'Round'],
  ['wide', 'Wide'],
  ['big', 'Big'],
  ['narrow', 'Narrow'],
  ['hooded', 'Hooded'],
  ['smooth', 'Smooth lids'],
  ['upturned', 'Upturned'],
  ['downturned', 'Downturned'],
  ['deep-set', 'Deep set'],
  ['almond-lashes', 'Almond, lashes'],
  ['round-lashes', 'Round, lashes'],
  ['smooth-lashes', 'Smooth, lashes'],
] as const satisfies readonly Choice[]

export const brows = [
  ['natural', 'Natural'],
  ['soft', 'Soft'],
  ['straight', 'Straight'],
  ['rising', 'Rising'],
  ['arched', 'Arched'],
  ['thin', 'Thin'],
  ['bold', 'Bold'],
  ['thick', 'Thick'],
  ['low', 'Low'],
] as const satisfies readonly Choice[]

export const mouths = [
  ['natural', 'Natural'],
  ['wide', 'Wide'],
  ['straight', 'Straight'],
  ['small', 'Small'],
  ['thin', 'Thin'],
  ['full', 'Full'],
  ['bow', 'Bow'],
] as const satisfies readonly Choice[]

/** Makeup is for anyone, so nothing else a person chooses decides it. Drawn by makeup.ts. */
export const liners = [
  [NONE, 'None'],
  ['tightline', 'Tightline'],
  ['wing', 'Wing'],
] as const satisfies readonly Choice[]

/** The face they're making. Everything else on the face is what they look like, whatever they feel. */
export const expressions = [
  ['neutral', 'Neutral'],
  ['smile', 'Smile'],
  ['happy', 'Happy'],
  ['laughing', 'Laughing'],
  ['smirk', 'Smirk'],
  ['wink', 'Wink'],
  ['side-eye', 'Side-eye'],
  ['unimpressed', 'Unimpressed'],
  ['omg', 'OMG'],
  ['thinking', 'Thinking'],
  ['skeptical', 'Skeptical'],
  ['surprised', 'Surprised'],
  ['sad', 'Sad'],
  ['worried', 'Worried'],
  ['angry', 'Angry'],
] as const satisfies readonly Choice[]

export type Expression = (typeof expressions)[number][0]

export const glasses = [
  [NONE, 'None'],
  ['dark-frames', 'Dark frames'],
  ['light-frames', 'Light frames'],
  ['round', 'Round'],
  ['thin-frames', 'Thin frames'],
  ['thin-round', 'Thin round'],
  ['half-rim', 'Half-rim'],
  ['classic-shades', 'Classic shades'],
  ['sunglasses', 'Sunglasses'],
  ['white-shades', 'White shades'],
  ['eyepatch', 'Eyepatch'],
] as const satisfies readonly Choice[]

export const skinDetails = [
  ['freckles', 'Freckles'],
  ['blush', 'Rosy cheeks'],
  ['beauty-mark', 'Beauty mark'],
  ['smile-lines', 'Smile lines'],
  ['eye-lines', 'Eye lines'],
  ['forehead-lines', 'Forehead lines'],
  ['frown-lines', 'Frown lines'],
] as const satisfies readonly Choice[]

export const earDetails = [
  ['studs', 'Studs'],
  ['hoops', 'Hoops'],
  ['hearing-aid', 'Hearing aid'],
] as const satisfies readonly Choice[]

export const clothes = [
  ['shirt-crew-neck', 'Crew neck'],
  ['shirt-v-neck', 'V-neck'],
  ['shirt-scoop-neck', 'Scoop neck'],
  ['graphic-shirt', 'Graphic tee'],
  ['hoodie', 'Hoodie'],
  ['collared-sweater', 'Collared sweater'],
  ['blazer-tee', 'Blazer and tee'],
  ['blazer-shirt', 'Blazer and shirt'],
  ['overalls', 'Overalls'],
] as const satisfies readonly Choice[]

export const graphics = [
  ['diamond', 'Diamond'],
  ['bat', 'Bat'],
  ['bear', 'Bear'],
  ['deer', 'Deer'],
  ['pizza', 'Pizza'],
  ['hola', 'Hola'],
  ['cumbia', 'Cumbia'],
  ['resist', 'Resist'],
  ['skull', 'Skull'],
  ['skull-outline', 'Skull outline'],
] as const satisfies readonly Choice[]

export const frames = [
  ['close', 'Close-up'],
  ['square', 'Square'],
  ['pop', 'Pop-out'],
  ['cutout', 'Cut-out'],
] as const satisfies readonly Choice[]

/** Hairstyles that are really hats and scarves, tinted with the hat color. */
export const covered: ReadonlySet<string> = new Set(hairGroups[2].choices.map(([id]) => id))

/** Hairstyles with something in the hat color. */
export const wearsFabric: ReadonlySet<string> = new Set([...covered, 'long-afro-band'])

/** Hairstyles that leave no hair showing. Other hats have some at the sides. */
export const hidesHair: ReadonlySet<string> = new Set(['hijab', 'turban', 'trapper-hat', 'earflap-hat'])

/** Hairstyles long enough to lie on clothes. */
export const onClothes: ReadonlySet<string> = new Set([
  'long-shoulder-length',
  'long-straight',
  'long-straight-swept',
  'long-straight-bangs',
  'long-wavy',
  'long-big-hair',
  'long-locs',
  'long-shaved-sides',
])

/** Hairstyles that fall over the ears, so whatever is on them is left off. */
export const hidesEars: ReadonlySet<string> = new Set([
  'long-bob',
  'long-bob-bangs',
  'long-shoulder-length',
  'long-straight',
  'long-straight-swept',
  'long-straight-bangs',
  'long-wavy',
  'long-big-hair',
  'long-locs',
  'hijab',
  'trapper-hat',
  'earflap-hat',
])

/** Hairstyles with no ears at all, because bits of them would poke through. Earrings can still hang below. */
export const coversEars: ReadonlySet<string> = new Set([...hidesEars, 'long-curly', 'long-afro', 'long-afro-band'])

/** Frizzy hair and curls reach the lobes. A hoop hangs low enough to touch more styles. */
export const meetsStuds: ReadonlySet<string> = new Set(['short-frizzy', 'long-curly', 'long-afro', 'long-afro-band'])
export const meetsHoops: ReadonlySet<string> = new Set([...meetsStuds, 'short-mullet', 'long-shaved-sides', 'long-flower-crown'])

/** Hairstyles that run into a beard, which is shaded so that the two don't merge. */
export const meetsBeard: ReadonlySet<string> = new Set([
  'long-bob',
  'long-bob-bangs',
  'long-shoulder-length',
  'long-straight',
  'long-straight-swept',
  'long-straight-bangs',
  'long-wavy',
  'long-curly',
  'long-big-hair',
  'long-afro',
  'long-afro-band',
  'long-locs',
])

/** How high every pair of glasses reaches, line and all. Brows stay above it, so the frames never hide them. */
export const glassesTop = 93.5

/**
 * How far down the forehead hair comes over the brows, line and all, if it would hide raised ones. They stop
 * there instead. The tests check these against the artwork.
 */
export const browCeilings: ReadonlyMap<string, number> = new Map([
  ['long-bob-bangs', 90.2],
  ['long-straight-bangs', 90.2],
  ['trapper-hat', 90],
  ['rolled-beanie', 90.4],
  ['cat-beanie', 90.4],
  ['brimmed-hat', 90.6],
  ['earflap-hat', 87],
])

export const skinColors = [
  ['#ffe6d5', 'Porcelain'],
  ['#ffdbb4', 'Pale'],
  ['#f4cba3', 'Fair'],
  ['#edb98a', 'Light'],
  ['#dfa273', 'Medium'],
  ['#d08b5b', 'Tan'],
  ['#bd7544', 'Bronze'],
  ['#ae5d29', 'Brown'],
  ['#8c4f2e', 'Deep brown'],
  ['#744631', 'Dark brown'],
  ['#614335', 'Dark'],
  ['#462d24', 'Deepest'],
] as const satisfies readonly Swatch[]

export const naturalHairColors = [
  ['#2c1b18', 'Black'],
  ['#4a312c', 'Dark brown'],
  ['#724133', 'Brown'],
  ['#a55728', 'Auburn'],
  ['#c93305', 'Red'],
  ['#b58143', 'Dark blonde'],
  ['#d6b370', 'Golden blonde'],
  ['#ecdcbf', 'Platinum'],
  ['#8f8a88', 'Gray'],
  ['#e8e1e1', 'Silver'],
] as const satisfies readonly Swatch[]

export const hairColors: readonly Swatch[] = [
  ...naturalHairColors,
  ['#f59797', 'Pink'],
  ['#7d54c9', 'Purple'],
  ['#3a58d6', 'Blue'],
  ['#2f9273', 'Green'],
]

export const eyeColors = [
  ['#2e1c15', 'Darkest brown'],
  ['#4a2f22', 'Dark brown'],
  ['#6b4423', 'Brown'],
  ['#a06a2c', 'Amber'],
  ['#7d6a35', 'Hazel'],
  ['#56703f', 'Green'],
  ['#4f7f9f', 'Blue'],
  ['#7b8790', 'Gray'],
] as const satisfies readonly Swatch[]

/** Suggestions, since any color can be chosen. tones.ts keeps it clear of skin and the inside of the mouth. */
export const lipstickColors = [
  ['#c62a3a', 'Red'],
  ['#e5654e', 'Coral'],
  ['#e0708c', 'Pink'],
  ['#9c2559', 'Berry'],
  ['#5c2049', 'Plum'],
  ['#c08a76', 'Nude'],
  ['#7b3c2c', 'Brown'],
] as const satisfies readonly Swatch[]

/** Warm and bright first. Dull greens and purples next to an eye can look like a bruise, so they're left to "any color". */
export const eyeshadowColors = [
  ['#c99a3a', 'Gold'],
  ['#a8683a', 'Bronze'],
  ['#d77a8f', 'Rose'],
  ['#4a6fc0', 'Blue'],
  ['#2a8f8a', 'Teal'],
  ['#8a55c8', 'Purple'],
  ['#4a4250', 'Smoky'],
] as const satisfies readonly Swatch[]

export const fabricColors = [
  ['#262e33', 'Black'],
  ['#3c4f5c', 'Heather'],
  ['#929598', 'Gray'],
  ['#e6e6e6', 'Light gray'],
  ['#ffffff', 'White'],
  ['#25557c', 'Navy'],
  ['#5199e4', 'Blue'],
  ['#65c9ff', 'Sky'],
  ['#2f9273', 'Green'],
  ['#a7ffc4', 'Mint'],
  ['#ffffb1', 'Lemon'],
  ['#ffdeb5', 'Peach'],
  ['#ff5c5c', 'Red'],
  ['#ff488e', 'Pink'],
  ['#7d54c9', 'Purple'],
] as const satisfies readonly Swatch[]

/** Bright ones first, then quiet ones, then deep ones, for people who would rather not shout. */
export const backgroundColors = [
  ['#65c9ff', 'Sky'],
  ['#4f7cff', 'Blue'],
  ['#7d6bf2', 'Violet'],
  ['#ff8fb8', 'Pink'],
  ['#ff6f59', 'Coral'],
  ['#ffb238', 'Marigold'],
  ['#ffe066', 'Yellow'],
  ['#7ad69b', 'Green'],
  ['#1f9d8f', 'Teal'],
  ['#7fae8c', 'Sage'],
  ['#d9d3f0', 'Lilac'],
  ['#e6e6e6', 'Gray'],
  ['#2d7d73', 'Pine'],
  ['#5b4a8a', 'Plum'],
  ['#262e33', 'Charcoal'],
] as const satisfies readonly Swatch[]
