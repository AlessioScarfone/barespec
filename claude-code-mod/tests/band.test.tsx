import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { parsePlan, parseSpec, pickActive, suggest } from '../hooks/barespec'
import type { SpecRow } from '../types'

const SPEC = `feature:
  name: user-auth
  description: >-
    Email login.
  status: in-progress
  requires: []
  created: 2026-10-08
  updated: 2026-10-14

components:
  LOGIN:
    requirements:
      1: A user can sign in.
`
const PLAN = `## Task List

### 1. Login endpoint
- [x] 1.1 Add POST /login handler. _(LOGIN.1)_
- [ ] 1.2 Checkpoint: run unit tests
- [ ]* 1.3 Optional extra test. _(LOGIN.1)_

### Checkpoint: Complete
- [ ] Unit tests passed
`

const row = (name: string, status: SpecRow['status'], extra: Partial<SpecRow> = {}): SpecRow =>
  ({ name, status, requires: [], updated: '2026-01-01', done: 0, total: 0, next: '', ...extra })

test('parseSpec reads status, requires and updated from the feature block', () => {
  expect(parseSpec(SPEC)).toEqual({ status: 'in-progress', requires: [], updated: '2026-10-14' })
  expect(parseSpec(SPEC.replace('requires: []', 'requires: [a, b]')).requires).toEqual(['a', 'b'])
  expect(parseSpec(SPEC.replace('requires: []', 'requires:\n    - a\n    - b')).requires).toEqual(['a', 'b'])
  expect(parseSpec(SPEC.replace('in-progress', 'weird')).status).toBe('unknown')
  expect(parseSpec('nonsense').status).toBe('unknown')
})

test('parsePlan counts tasks and checkpoints, skips optional ones, finds the next task', () => {
  expect(parsePlan(PLAN)).toEqual({ done: 1, total: 3, next: '1.2 Checkpoint: run unit tests' })
  expect(parsePlan('')).toEqual({ done: 0, total: 0, next: '' })
})

test('pickActive prefers in-progress, then the latest ready, then draft', () => {
  expect(pickActive([row('a', 'ready', { updated: '2026-01-01' }), row('b', 'ready', { updated: '2026-02-01' })])?.name).toBe('b')
  expect(pickActive([row('a', 'draft'), row('b', 'in-progress'), row('c', 'ready')])?.name).toBe('b')
  expect(pickActive([row('a', 'done')])).toBeUndefined()
})

test('suggest follows the barespec router', () => {
  expect(suggest(false, [], undefined).skill).toBe('init-context')
  expect(suggest(true, [], undefined).skill).toBe('spec-create')
  expect(suggest(true, [row('a', 'done')], row('a', 'done')).skill).toBe('spec-create')
  expect(suggest(true, [row('a', 'draft')], row('a', 'draft')).skill).toBe('spec-plan')
  const blocked = suggest(true, [row('a', 'ready', { requires: ['b'] }), row('b', 'draft')], row('a', 'ready', { requires: ['b'] }))
  expect(blocked).toEqual({ skill: 'spec-implement', blockedBy: ['b'] })
  expect(suggest(true, [row('a', 'done'), row('b', 'ready')], row('a', 'done')).skill).toBe('spec-code-review')
})

// The engine beneath the mod: a project at /p with one spec, or no barespec folder.
function engine(on: On, { hasRoot = true, hidden = false, reads = { list: 0 } } = {}) {
  const files: Record<string, string> = { '/p/barespec/specs/user-auth/spec.yaml': SPEC, '/p/barespec/specs/user-auth/plan.md': PLAN }
  let stored: unknown = hidden
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/p' }))
  on('fs.exists', (_, e) => ({ value: hasRoot && (e.path === '/p/barespec' || e.path === '/p/barespec/context.md') }))
  on('fs.list', () => (reads.list++, { value: [{ name: 'user-auth', kind: 'dir', size: 0, mtimeMs: 0, isLink: false }] }))
  on('fs.read', (_, e) => (e.path in files ? { value: files[e.path] ?? '' } : { deny: 'ENOENT' }))
  on('store.get', () => ({ value: stored }))
  on('store.set', (_, e) => { stored = e.value; return { value: undefined } })
  on('command.register', () => ({ value: { command: 'barespec-band' } }))
}

// What the engine stamps on a typed command.
const RUN = { command: 'barespec-band', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as const

const BAND = {
  plugin: 'barespec-band',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 120, scroll: { offset: 0, bodyRows: 4 }, view: {} },
} as const

test('the band shows the active spec and highlights Implement', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /in-progress/ }))?.text).toBe('in-progress')
  expect((await ui.find({ type: 'Button', key: 'spec-implement' }))?.props?.variant).toBe('primary')
  expect(await ui.find({ type: 'Button', key: 'init-context' })).toBeUndefined()
  await ui.select({ key: 'spec', value: 'user-auth' })
  expect((await ui.find({ type: 'Select', key: 'spec' }))?.props?.value).toBe('user-auth')
  await ui.unmount()
})

test('New spec prefills the prompt instead of running spec-create bare', async ($, on) => {
  engine(on)
  let filled = ''
  on('prompt.fill', (_, e) => { filled = e.text; return { isFilled: true } })
  on('command.run', () => { throw new Error('spec-create must not run without a description') })
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'spec-create' })
  expect(filled).toBe('/barespec:spec-create ')
  await ui.unmount()
})

test('a hidden band reads nothing until it is shown again', async ($, on) => {
  const reads = { list: 0 }
  engine(on, { hidden: true, reads })
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  expect(reads.list).toBe(0)
  await $.command.run({ ...RUN, args: 'on' })
  expect(reads.list).toBe(1)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Button', key: 'spec-implement' }))?.props?.variant).toBe('primary')
  await ui.unmount()
})

test('the band is absent without ./barespec/ and when hidden', async ($, on) => {
  engine(on, { hasRoot: false })
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('/barespec-band toggles, and on|off set the band', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  expect((await $.command.run({ ...RUN, args: '' })).text).toBe('barespec band hidden')
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
  expect((await $.command.run({ ...RUN, args: 'on' })).text).toBe('barespec band shown')
  expect((await $.command.run({ ...RUN, args: 'off' })).text).toBe('barespec band hidden')
  expect((await $.command.run({ ...RUN, args: 'maybe' })).text).toBe('Usage: /barespec-band [on|off]')
})
