import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Band, SpecRow } from '../types'
import { parsePlan, parseSpec, pickActive, suggest } from './barespec'
import type { Skill } from './barespec'

const EMPTY: Band = { hasRoot: false, hasContext: false, hidden: false, specs: [] }
// Change the tag when Band's fields change: it declines what an older version stored.
const band = atom({ plugin: 'barespec-band', key: 'band' } as const, EMPTY, { shape: 'band-1' })
const AUTO = '*auto' // Not a valid spec folder name, so it cannot collide with one.
const COMMAND = 'barespec-band'

const STATUS_COLOR = { done: 'success', 'in-progress': 'suggestion', ready: undefined, draft: 'inactive', unknown: 'warning' } as const

// Reads ./barespec/ from the project root into the band.
async function scan($: EngineInterface) {
  const dir = `${await $.session.root()}/barespec`
  const text = (path: string) => $.fs.read(path).catch(() => '')
  const hasRoot = await $.fs.exists(dir).catch(() => false)
  const hasContext = hasRoot && (await $.fs.exists(`${dir}/context.md`).catch(() => false))
  const folders = hasRoot ? (await $.fs.list(`${dir}/specs`).catch(() => [])).filter(f => f.kind === 'dir') : []
  const specs: SpecRow[] = []
  for (const { name } of folders) {
    const spec = await text(`${dir}/specs/${name}/spec.yaml`)
    if (spec === '') continue
    specs.push({ name, ...parseSpec(spec), ...parsePlan(await text(`${dir}/specs/${name}/plan.md`)) })
  }
  await update($, band, b => {
    const selected = specs.some(s => s.name === b.selected) ? b.selected : undefined
    return { ...b, hasRoot, hasContext, specs, selected }
  })
}

// Runs the skill as if typed; if the engine refuses, tell the person what to type.
async function runSkill($: EngineInterface, skill: Skill, spec?: string) {
  const args = spec && skill !== 'spec-create' && skill !== 'init-context' ? spec : ''
  await $.command.run({ command: `barespec:${skill}`, args }).catch(() => $.ui.toast(`Run /barespec:${skill} ${args}`.trim()))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    const hidden = (await $.store.get('hidden')) === true
    await update($, band, b => ({ ...EMPTY, ...b, hidden }))
    await scan($).catch(() => undefined)
    await $.command.register({ name: COMMAND, description: 'Show or hide the barespec band', argumentHint: '[on|off]' })
    return result
  }).catch(($, e, next) => next(e))

  on('command.run', { command: COMMAND }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg !== '' && arg !== 'on' && arg !== 'off') return { text: `Usage: /${COMMAND} [on|off]` }
    const b = await read($, band)
    const hidden = arg === '' ? !b.hidden : arg === 'off'
    await $.store.set('hidden', hidden)
    await update($, band, x => ({ ...x, hidden }))
    const text = `barespec band ${hidden ? 'hidden' : 'shown'}`
    $.ui.toast(text)
    return { text }
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: ['Write', 'Edit', 'NotebookEdit'] }, async ($, e, next) => {
    const result = await next(e)
    const path = 'file_path' in e ? e.file_path : 'notebook_path' in e ? e.notebook_path : ''
    if (String(path).includes('/barespec/')) await scan($).catch(() => undefined)
    return result
  }).catch(($, e, next) => next(e))

  // Catches what Bash, git or another tool changed.
  on('turn.complete', async ($, e, next) => {
    await scan($).catch(() => undefined)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const b = { ...EMPTY, ...(await read($, band)) }
    if (e.props.hasSurvey || b.hidden || !b.hasRoot) return next(e)
    // Other mods share this slot: draw theirs below ours.
    const below = await next(e).catch(() => undefined)

    const spec = b.specs.find(s => s.name === b.selected) ?? pickActive(b.specs)
    const { skill: suggested, blockedBy } = suggest(b.hasContext, b.specs, spec)
    const { Box, Text, Button, Progress, Select } = $.ui.resolve(e)
    const width = e.surface === 'terminal' ? e.props.bodyColumns : undefined

    const button = (skill: Skill, label: string) => (
      <Button
        key={skill}
        label={label}
        {...(skill === suggested ? { variant: 'primary' as const } : { plain: true as const })}
        onPress={() => runSkill($, skill, spec?.name)}
      />
    )
    const auto = pickActive(b.specs)

    const mine = (
      <Box flexDirection="row" alignItems="center" gap={2} width={width}>
        {b.specs.length > 0 ? (
          <Select
            key="spec"
            value={b.selected ?? AUTO}
            options={[
              { value: AUTO, label: auto ? `auto: ${auto.name}` : 'auto' },
              ...b.specs.map(s => ({ value: s.name, label: `${s.name} · ${s.status} · ${s.done}/${s.total}` })),
            ]}
            onSelect={value => update($, band, x => ({ ...x, selected: value === AUTO ? undefined : value }))}
          />
        ) : (
          <Text dimColor>{b.hasContext ? 'no spec yet' : 'no context'}</Text>
        )}
        {spec && <Text color={STATUS_COLOR[spec.status]}>{spec.status}</Text>}
        {spec && spec.total > 0 && (
          <Progress label="plan" value={spec.done} max={spec.total} valueText={`${spec.done}/${spec.total}`} />
        )}
        {spec?.next && (
          <Text dimColor wrap="truncate-end">
            next: {spec.next}
          </Text>
        )}
        {blockedBy.length > 0 && <Text color="warning">⚠ blocked by {blockedBy.join(', ')}</Text>}
        <Box flexGrow={1} />
        {!b.hasContext && button('init-context', 'Init context')}
        {button('spec-create', 'New spec')}
        {spec && button('spec-plan', 'Plan')}
        {spec && button('spec-implement', 'Implement')}
        {spec && button('spec-code-review', 'Review')}
        {spec && button('spec-visualize', 'Visualize')}
      </Box>
    )
    return below ? <Box flexDirection="column">{mine}{below}</Box> : mine
  }).catch(($, e, next) => next(e))
}
