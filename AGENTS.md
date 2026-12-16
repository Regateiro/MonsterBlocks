# Monster Blocks - Agent Guide

## Project Type
FoundryVTT module (D&D 5e NPC statblock sheet)

## Key Commands

```bash
# Run the Node built-in unit tests (no dependencies required)
npm test
# or: node --test test/*.test.mjs

# Lint code (source files only, excludes submodules)
make lint
# or: npx eslint monsterblock.js scripts/ macros.js
# Create a release tag from module.json and push it (CI publishes the release):
make release

# Create release zip (module distribution)
npx gulp zip
```

## Build & Release
- **Release process**: Tag a commit with `v*` (e.g., `v3.7.12`) and push. The
  GitHub Actions workflow runs `npm test`, checks that the tag matches
  `module.json`'s version, and creates a published GitHub release.
- **Release file**: `module.zip` contains: `module.json`, `monsterblock.js`, `monsterblock.css`, `templates/`, `scripts/`, `lang/`, `input-expressions/handler.js`
- **Tests**: `test/*.test.mjs` uses Node's built-in `node:test` + `node:assert/strict`. No dependencies are installed in CI.

## Damage Traits
- Physical damage is represented in dnd5e 2.4.x by the canonical
  `bludgeoning`/`piercing`/`slashing` keys plus `system.traits.<trait>.bypasses`.
  The menu's "Physical" entry is UI sugar only and is expanded on submit; the
  literal string `"physical"` is never written to `system.traits.*.value`.
- The menu's **Special bypass** field stores free text in the module-owned
  `flags.monsterblock.bypasses.<trait>` flag (semicolon separated) so it renders
  inside the physical phrase. The standard **Special** field
  (`system.traits.<trait>.custom`) remains for arbitrary trait text.
  `system.traits.<trait>.bypasses` only keeps known weapon-property keys.
- `scripts/dnd5e/migrations.js` normalises legacy data for the GM at `ready`,
  covering world actors and unlinked token actors (de-duplicated and
  idempotent). Unknown legacy bypass text is merged into
  `flags.monsterblock.bypasses.<trait>`; the next damage-trait toggle also
  normalises that actor.
- Pure normalisation helpers live in `scripts/dnd5e/trait-utils.mjs` and are
  covered by the unit tests.

## Module Entry Points
- `monsterblock.js` - main module (ES module)
- `monsterblock.css` - styles
- `templates/dnd5e/` - Handlebars templates
- `scripts/dnd5e/` - 5e-specific logic (actions, attacks, casting, items, etc.)
- `scripts/utilities.js`, `scripts/handler.js` - core utilities

## External Dependencies
- `_mathjs` module (required, defined in module.json relationships)
- dnd5e system (minimum 2.4.4)
- Foundry 10.303+

## Submodules
- `input-expressions/` is a git submodule (used for expression parsing)

## Style Notes
- ESLint uses a flat config (`eslint.config.mjs`) with ES2020+ and jQuery globals
- Double quotes preferred, with allowTemplateLiterals
- Many Foundry globals are pre-defined in the `eslint.config.mjs` globals section