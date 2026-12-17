// Pure readers of barespec's own files. Line parsing, not YAML: the module has no Node,
// and spec.yaml / plan.md come from barespec's templates.
import type { SpecRow, Status } from '../types'

const STATUSES: Status[] = ['draft', 'ready', 'in-progress', 'done']

// The `feature:` block of spec.yaml: status, requires and updated.
export function parseSpec(text: string): Pick<SpecRow, 'status' | 'requires' | 'updated'> {
  const feature = text.split(/^feature:\s*$/m)[1]?.split(/^\S/m)[0] ?? ''
  const field = (key: string) => feature.match(new RegExp(`^ {2}${key}:[ \\t]*(.*)$`, 'm'))?.[1]?.replace(/\s+#.*$/, '').trim()
  const raw = field('status') ?? ''
  const status = (STATUSES as string[]).includes(raw) ? (raw as Status) : 'unknown'
  const inline = field('requires') ?? ''
  const requires = inline.startsWith('[')
    ? inline.slice(1, inline.indexOf(']')).split(',').map(s => s.trim()).filter(Boolean)
    : [...((feature.split(/^ {2}requires:.*$/m)[1] ?? '').split(/^ {2}\S/m)[0] ?? '').matchAll(/^ {4}- +(\S+)/gm)].map(m => m[1] ?? '')
  return { status, requires, updated: field('updated') ?? '' }
}

// Every `- [ ]` / `- [x]` line is a task, checkpoints included; `- [ ]*` is optional and not counted.
export function parsePlan(text: string): Pick<SpecRow, 'done' | 'total' | 'next'> {
  let done = 0
  let total = 0
  let next = ''
  for (const m of text.matchAll(/^\s*- \[([ xX])\](\*?)[ \t]+(.*)$/gm)) {
    if (m[2] === '*') continue
    total++
    if (m[1] !== ' ') done++
    else if (next === '') next = (m[3] ?? '').replace(/\s*_\(.*\)_\s*$/, '').trim()
  }
  return { done, total, next }
}

// in-progress first, then the most recently updated ready, then draft.
export function pickActive(specs: SpecRow[]): SpecRow | undefined {
  for (const status of ['in-progress', 'ready', 'draft'] as const) {
    const found = specs.filter(s => s.status === status).sort((a, b) => b.updated.localeCompare(a.updated))[0]
    if (found) return found
  }
  return undefined
}

export type Skill = 'init-context' | 'spec-create' | 'spec-plan' | 'spec-implement' | 'spec-code-review' | 'spec-visualize'

// The router of skills/barespec-guide ("Assessing project state"), for the spec shown.
export function suggest(hasContext: boolean, specs: SpecRow[], spec: SpecRow | undefined): { skill: Skill; blockedBy: string[] } {
  if (!hasContext) return { skill: 'init-context', blockedBy: [] }
  if (!spec || specs.every(s => s.status === 'done')) return { skill: 'spec-create', blockedBy: [] }
  const doneNames = new Set(specs.filter(s => s.status === 'done').map(s => s.name))
  const blockedBy = spec.requires.filter(r => !doneNames.has(r))
  const skill: Skill = spec.status === 'draft' || spec.status === 'unknown' ? 'spec-plan'
    : spec.status === 'done' ? 'spec-code-review' : 'spec-implement'
  return { skill, blockedBy }
}
