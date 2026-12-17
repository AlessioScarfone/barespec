export type Status = 'draft' | 'ready' | 'in-progress' | 'done' | 'unknown'

export type SpecRow = {
  name: string
  status: Status
  requires: string[]
  updated: string
  done: number
  total: number
  next: string
}

export type Band = {
  hasRoot: boolean
  hasContext: boolean
  hidden: boolean
  specs: SpecRow[]
  selected?: string // Chosen in the picker for this session; absent means automatic.
}

declare module 'claude-code' {
  interface PluginState {
    'barespec-band': { band: Shaped<Band> }
  }
}
