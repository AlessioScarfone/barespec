# Releasing BareSpec

How the manifest files let users install BareSpec in **Claude Code** and **GitHub Copilot** (VS Code and Copilot CLI), and how to ship a new version.

## The files

| File | Standard | Read by |
|---|---|---|
| `plugin.json` | [Agent Plugins 1.1.0](https://agent-plugins.org/) plugin manifest | Copilot (VS Code, CLI), other Agent Plugins clients |
| `.claude-plugin/marketplace.json` | Claude Code marketplace catalog | Claude Code, Copilot (VS Code, CLI) |
| `claude-code-mod/.claude-plugin/plugin.json` | Claude Code plugin manifest of the optional `barespec-band` mod | Claude Code |
| `skills/<name>/SKILL.md` | [Agent Skills](https://agentskills.io/) | every client |

There is no `.claude-plugin/plugin.json` and no `.github/plugin/`. BareSpec ships only skills from the standard `skills/` folder, so it needs no client-specific manifest.

## How installation works

The repository is both the **marketplace** (the catalog) and the **plugin** (`"source": "./"` points at the repository root).

```
user adds marketplace  ──►  client clones AlessioScarfone/barespec
                            reads .claude-plugin/marketplace.json
                            finds marketplace "barespec" with plugin "barespec"
user installs plugin   ──►  client copies the plugin root ("./") to its cache
                            loads skills/*/SKILL.md
```

The install id `barespec@barespec` is `<plugins[].name>@<marketplace name>` from `marketplace.json`.

### Claude Code

```
/plugin marketplace add AlessioScarfone/barespec
/plugin install barespec@barespec
```

- The client reads `.claude-plugin/marketplace.json`.
- It ignores the root `plugin.json`. Without `.claude-plugin/plugin.json`, the name, version and description come from the marketplace entry, so that entry must stay complete.
- It discovers skills in `skills/` automatically.
- Skills are namespaced: `/barespec:spec-create`, not `/spec-create`.
- The marketplace entry's `version` decides whether users get an update.

### GitHub Copilot (VS Code)

```json
"chat.plugins.marketplaces": ["AlessioScarfone/barespec"]
```

Then install **barespec** from the Extensions view (`@agentPlugins`), or run `Chat: Install Plugin From Source` with the repository URL.

- The client looks for `.github/plugin/marketplace.json` first, then falls back to `.claude-plugin/marketplace.json`.
- It reads the plugin manifest from the root `plugin.json`.

### GitHub Copilot CLI

```bash
copilot plugin marketplace add AlessioScarfone/barespec
copilot plugin install barespec@barespec
```

It uses the same lookup as VS Code.

## Version: one number, two places

The version lives in `plugin.json` (`version`) and in `.claude-plugin/marketplace.json` (the `barespec` entry's `version`). Claude Code reads the second; Copilot and Agent Plugins clients read the first.

`.githooks/pre-commit` blocks a commit when the two differ. Git does not enable it on clone, so run once per clone:

```bash
git config core.hooksPath .githooks
```

### The barespec-band mod

`barespec-band` (in `claude-code-mod/`) has its own version, in `claude-code-mod/.claude-plugin/plugin.json` and in its `marketplace.json` entry. Bump it only when the mod changes; the pre-commit hook checks that those two match too. Run its checks with `claude plugin validate claude-code-mod` and `claude plugin test claude-code-mod`.

## Release checklist

1. Bump `version` in `plugin.json` and the `barespec` entry's `version` in `.claude-plugin/marketplace.json` ([SemVer](https://semver.org/)).
2. Commit (the pre-commit hook checks that the two versions match) and push to `main`. Clients read the default branch, so the push is the release.
3. Optional: tag the commit (`git tag v<version> && git push --tags`) to keep a history.

Users get the new version when their client refreshes the marketplace. In Claude Code: `/plugin marketplace update barespec`.

## Changing the manifests

- `plugin.json` must validate against `https://agent-plugins.org/schemas/1.1.0/plugin.schema.json`. That schema rejects unknown fields (`additionalProperties: false`), so client-specific keys such as `hooks`, `commands` or `skills` don't belong here.
- Renaming the plugin or the marketplace changes the install id and breaks existing installs and the README commands.
- If you add hooks, commands or MCP servers later, you will need client-specific manifests (`.claude-plugin/plugin.json`, `.github/plugin/plugin.json`), because each client uses its own format for those.

### Upgrading from the `alessioscarfone` marketplace

The marketplace was renamed from `alessioscarfone` to `barespec`, so install ids changed from `<plugin>@alessioscarfone` to `<plugin>@barespec`. If you installed before the rename, remove the old marketplace, add it again and reinstall. In Claude Code:

```
/plugin uninstall barespec@alessioscarfone
/plugin uninstall barespec-band@alessioscarfone
/plugin marketplace remove alessioscarfone
/plugin marketplace add AlessioScarfone/barespec
/plugin install barespec@barespec
/plugin install barespec-band@barespec
```

In Copilot CLI, do the same with `copilot plugin marketplace remove alessioscarfone`, `copilot plugin marketplace add AlessioScarfone/barespec` and `copilot plugin install barespec@barespec`.
