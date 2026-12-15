import { expect, it } from 'vitest'

it('can be imported where there is no page, as when a server renders one', async () => {
  expect(typeof document).toBe('undefined')
  const { TAG, CharacterElement } = await import('.')
  expect([TAG, typeof CharacterElement]).toEqual(['smugshot-character', 'function'])
})
