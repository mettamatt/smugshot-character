/**
 * Builds the element as a package in dist-character/, and packs it into a .tgz there, for installing with npm.
 * Publish what it packs with `npm publish ./dist-character/smugshot-character-<version>.tgz`, after a new version here.
 *
 *   npm run package
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

/**
 * The same version draws the same people. A seed may draw someone else after a minor version changes the
 * artwork, and a short code never does, so the version says which.
 */
const VERSION = '0.3.1'

const out = 'dist-character'
const run = (command, ...args) => execFileSync(command, args, { stdio: 'inherit' })

run('npx', 'vite', 'build', '-c', 'character/vite.config.ts')
run('npx', 'tsc', '-p', 'character/tsconfig.package.json')

// match.js holds the parts sheets as pictures, and its map would hold them all again.
rmSync(`${out}/dist/match.js.map`)
const match = `${out}/dist/match.js`
writeFileSync(match, readFileSync(match, 'utf8').replace(/\n\/\/# sourceMappingURL=match\.js\.map\s*$/, '\n'))

// Projects that resolve imports as Node does need the extension, which our own code leaves out.
for (const file of readdirSync(`${out}/dist/types`, { recursive: true })) {
  if (!file.endsWith('.d.ts')) continue
  const path = `${out}/dist/types/${file}`
  writeFileSync(path, readFileSync(path, 'utf8').replace(/((?:from|import\()\s*['"])(\.{1,2}\/[^'"]+?)(?<!\.js)(['"])/g, '$1$2.js$3'))
}

const types = (name) => `./dist/types/character/${name}.d.ts`
const manifest = {
  name: 'smugshot-character',
  version: VERSION,
  description: 'Characters for AI conversations: they think, talk, and react to each other, right in your page.',
  homepage: 'https://getsmugshot.com',
  repository: { type: 'git', url: 'git+https://github.com/mettamatt/smugshot-character.git' },
  bugs: 'https://github.com/mettamatt/smugshot-character/issues',
  license: 'MIT',
  type: 'module',
  sideEffects: ['./dist/index.js'],
  exports: {
    '.': { types: types('index'), import: './dist/index.js' },
    './feeling': { types: types('feeling'), import: './dist/feeling.js' },
    './match': { types: types('match'), import: './dist/match.js' },
  },
  // Only for smugshot-character/match, which is given a client made with it, and only uses its types.
  peerDependencies: { '@anthropic-ai/sdk': '>=1.20.0' },
  peerDependenciesMeta: { '@anthropic-ai/sdk': { optional: true } },
  types: types('index'),
  files: ['dist', 'README.md', 'LICENSE', 'THIRD-PARTY-NOTICES'],
  keywords: ['ai', 'agents', 'multi-agent', 'llm', 'chat', 'avatar', 'character', 'expressions', 'web-component', 'custom-element', 'streaming', 'anthropic', 'openai', 'ai-sdk', 'ag-ui'],
}
writeFileSync(`${out}/package.json`, `${JSON.stringify(manifest, null, 2)}\n`)

copyFileSync('character/README.md', `${out}/README.md`)
copyFileSync('character/LICENSE', `${out}/LICENSE`)
// The artwork that came from Avataaars is inside, and its license asks for this notice wherever it goes.
writeFileSync(`${out}/THIRD-PARTY-NOTICES`, `Avataaars, by Pablo Stanley and Fang-Pen Lin\n\n${readFileSync('third-party/avataaars-LICENSE', 'utf8')}`)

run('npm', 'pack', `./${out}`, '--pack-destination', out)
