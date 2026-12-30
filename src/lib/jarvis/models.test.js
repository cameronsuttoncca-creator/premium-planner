// Automatic checks for choosing which Claude answers (Step 281).

import { describe, expect, it } from 'vitest'
import { answer } from './commands'
import { route } from './mind'
import { askedByName, modelOf } from './models'
import { NOW, pretend } from './pretend'
import { cleanPrefs } from './prefs'

const ctx = (more) => ({ data: pretend(), now: NOW, places: [], name: 'Sir', free: true, model: 'haiku', ...more })
const ask = (said, more) => answer(said, ctx(more))

describe('switching', () => {
  it.each(['Switch to Sonnet', 'please switch to sonnet', 'Can you switch over to Claude Sonnet?', 'use Sonnet from now on', 'Use sonnet', 'switch to sonic', 'change the model to Sonnet'])('to Sonnet: %s', (said) => {
    expect(ask(said)).toMatchObject({ id: 'model', model: 'sonnet' })
    expect(askedByName(said)).toBeNull()
  })
  it.each(['Switch back to Haiku', 'go back to haiku please', 'switch to high coo', 'switch to hi ku'])('to Haiku: %s', (said) => expect(ask(said, { model: 'sonnet' })).toMatchObject({ id: 'model', model: 'haiku' }))
  it('says which one it is, and changes nothing when it is that one already', () => {
    for (const said of ['Which model are you using?', 'Are you using Sonnet?', 'What model are you?']) expect(ask(said).show[0]).toMatch(/^Haiku is doing the thinking/)
    expect(ask('switch to Haiku').model).toBeUndefined()
  })
  it('needs “Talk freely”', () => {
    for (const said of ['switch to Sonnet', 'Ask Sonnet to plan my week']) {
      const out = ask(said, { free: false })
      expect([out.id, out.model, out.once, out.choices[0].view]).toEqual(['model', undefined, undefined, 'settings:jarvis'])
    }
  })
  it('is answered on the device, and is no part of the planner', () => {
    expect(route('switch to Sonnet', ctx(), {})).toMatchObject({ here: true, hidden: false })
    expect(ask('switch to Sonnet').change).toBeUndefined()
  })
})

describe('one question', () => {
  it.each([
    ['Ask Sonnet to plan my week', 'sonnet', 'Plan my week'],
    ['Ask Sonnet, how does Friday look?', 'sonnet', 'How does Friday look?'],
    ['ask sonnet what can wait until Dr. Lee calls', 'sonnet', 'What can wait until Dr. Lee calls'],
    ['Use Sonnet for this: what should I cook?', 'sonnet', 'What should I cook?'],
    ['use Sonnet to plan dinner', 'sonnet', 'Plan dinner'],
    ['Ask Haiku how my day looks', 'haiku', 'How my day looks'],
    ['Ask Sonnet the same thing', 'sonnet', 'Before'],
    ['Ask Sonnet', 'sonnet', ''],
    ['Use Sonnet for this one', 'sonnet', ''],
  ])('%s', (said, model, words) => expect(askedByName(said, 'Before')).toEqual({ model, words }))
  it.each(['Write me a haiku', 'Try Sonic for lunch tomorrow', 'ask Sam about the car', 'Add read a sonnet to my list', 'What is a sonnet?', 'Remind me to use sonnet 18 in class'])('not: %s', (said) => {
    expect(askedByName(said)).toBeNull()
    expect(ask(said).id).not.toBe('model')
  })
  it('only its name: it asks what, and the next one goes there', () => expect(ask('Ask Sonnet')).toMatchObject({ once: 'sonnet' }))
})

it('starts with Haiku, and takes no other', () => {
  expect([cleanPrefs(null).model, cleanPrefs({ model: 'sonnet' }).model, cleanPrefs({ model: 'dearest' }).model]).toEqual(['haiku', 'sonnet', 'haiku'])
  expect([modelOf('claude-sonnet-5-6'), modelOf('claude-haiku-5-5'), modelOf('')]).toEqual(['sonnet', 'haiku', 'haiku'])
})
