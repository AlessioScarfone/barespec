# barespec-band

A Claude Code mod for [BareSpec](../README.md). It adds a row above the prompt that shows where your spec stands and runs the next step of the workflow in one click.

```
──────────────────────────────────────────────────────────────────────────────────────────────────────
user-auth ▾  in-progress  ██████░░░░░░░░░░░░░░ 4/13   New spec  Plan  [ Implement ]  Review  Visualize
next: 1.3 Checkpoint: run unit tests
```

It is Claude Code only. BareSpec itself is an [Agent Plugins](https://agent-plugins.org/) plugin that works in any compatible agent. The band lives in this folder as a separate plugin, so the BareSpec plugin at the repository root stays client-neutral.

## Install

The band runs BareSpec's skills, so install both:

```
/plugin marketplace add AlessioScarfone/barespec
/plugin install barespec@alessioscarfone
/plugin install barespec-band@alessioscarfone
```

## What it shows

| Part | Meaning |
|---|---|
| Spec selector | The spec the band follows. **auto** picks the `in-progress` spec, then the most recently updated `ready` one, then the most recent `draft`. Picking a spec keeps it for the current session. |
| Status | `feature.status` from `spec.yaml`: `draft`, `ready`, `in-progress` or `done`. |
| Progress | Ticked tasks over total tasks in `plan.md`, checkpoints included. Optional tasks (`- [ ]*`) are not counted. |
| `next:` | The first open task in `plan.md`. |
| `⚠ blocked by …` | Specs listed in `requires` that are not `done` yet. |

## Buttons

Each button runs a BareSpec skill for the selected spec, as if you typed it. The one for the next step of the workflow is highlighted.

| Button | Runs | Highlighted when |
|---|---|---|
| Init context | `/barespec:init-context` | `barespec/context.md` is missing (only shown then) |
| New spec | writes `/barespec:spec-create ` in the prompt: add the feature description and press Enter | there are no specs, or every spec is `done` |
| Plan | `/barespec:spec-plan <spec>` | the spec is `draft` |
| Implement | `/barespec:spec-implement <spec>` | the spec is `ready` or `in-progress` |
| Review | `/barespec:spec-code-review <spec>` | the spec is `done` |
| Visualize | `/barespec:spec-visualize <spec>` | never: it is always optional |

If Claude Code refuses to run a command, a notification shows the command to type.

## Show or hide it

```
/barespec-band          # toggle
/barespec-band off      # hide
/barespec-band on       # show
```

The choice is kept across sessions and applies to every project. While hidden, the band reads no files; showing it again reads `barespec/` straight away.

## When it appears

- Only in projects that have a `barespec/` folder. In a new project, start with `/barespec:init-context`; the band appears once the folder exists.
- It refreshes when the session starts, after Claude writes or edits a file under `barespec/`, and at the end of every turn. A change made outside the session (in your editor, with git, from another session) shows after the next turn.

## Limits

- `spec.yaml` and `plan.md` are read line by line, not with a YAML parser. Files written by BareSpec's skills follow the expected layout. A hand-edited spec with different indentation may show the status `unknown`.
- The folder is always `./barespec/` at the project root, as in every BareSpec skill.

## Development

```
claude-code-mod/
  .claude-plugin/plugin.json   manifest (name, version, state contract)
  hooks/hooks.json             names the module
  hooks/register.tsx           hooks, command and rendering
  hooks/barespec.ts            parsing of spec.yaml and plan.md, spec choice, next step
  types/index.d.ts             the band's state, as $.state stores it
  tests/band.test.tsx          tests
```

Load it from this folder in a project that has a `barespec/` folder:

```bash
claude --plugin-dir /path/to/barespec/claude-code-mod
```

An interactive session reloads the mod after every save. Check it with:

```bash
claude plugin validate claude-code-mod
claude plugin test claude-code-mod
```

On load, Claude Code writes type definitions to `.claude-plugin/types/` for the editor and `tsc`. That folder is generated and ignored by git.

The version in `.claude-plugin/plugin.json` must match the `barespec-band` entry in `../.claude-plugin/marketplace.json`; the repository's pre-commit hook checks it. See [RELEASE.md](../RELEASE.md).
