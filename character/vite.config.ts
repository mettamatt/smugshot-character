import { defineConfig } from 'vite'

/**
 * The element as a package, built apart from the website and the API. The artwork goes inside it, so a
 * version always draws the same people, and there is nothing to fetch. `npm run package` runs this.
 */
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist-character/dist',
    emptyOutDir: true,
    sourcemap: true,
    target: 'es2022',
    lib: {
      // feeling and match are for servers, which have no use for the element.
      entry: { index: 'character/index.ts', feeling: 'character/feeling.ts', match: 'character/match.ts' },
      formats: ['es'],
    },
  },
})
