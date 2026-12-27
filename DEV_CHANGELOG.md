# Development changelog

Technical notes for maintainers. Player- and GM-facing notes live in
[CHANGELOG.md](CHANGELOG.md). Older technical history is available in the git
log and release tags.

## [3.7.13] - 2026-12-27

### Fixed

- `resetDefaults()` presents a `Dialog.confirm` prompt defaulting to No before
  resetting; added English localization strings and registered `Dialog` in the
  ESLint globals.
- Recharge click handling captures `dataset.itemId` before awaiting the roll and
  passes it to `setCharged()`; stale `currentTarget` is no longer dereferenced
  after the async gap, and `super._onChangeInput()` is only called when the
  event is still valid.
- `castType()` detects class constructors and invokes them with `new`, fixing
  `Roll` validation warnings while preserving existing
  Boolean/Number/JSON/string casts.
- `inputExprInitHandler()` guards missing `window.math`/`import` instead of
  throwing during `init`.
- dnd5e relationship verified version bumped to 2.4.41.

### Tests

- Existing 34 trait/initiative tests and lint continue to pass.
- Added Makefile `test`, `check` and `clean` targets for the standard module
  development cycle.

## [3.7.12] - 2026-12-13

### Changed

- Damage vulnerabilities, resistances and immunities now store the canonical
  dnd5e 2.4.x physical damage types (`bludgeoning`, `piercing`, `slashing`)
  instead of the module-only `"physical"` value. The "Physical" menu entry is UI
  sugar that expands on submit; the literal value is never written again.
- Physical bypass free text is stored in the module-owned flag
  `flags.monsterblock.bypasses.<trait>` as a semi-colon separated string, so it
  renders inside the physical phrase without touching dnd5e's trait schema.
  `system.traits.<trait>.bypasses` only contains known weapon-property keys
  (`ada`/`mgc`/`sil`). The standard `custom` field remains available for
  arbitrary trait text.
- The module declares `root: true` in its ESLint config and runs on Node's
  built-in test runner instead of a placeholder test script.
- Foundry compatibility is now `10.303` (minimum and verified) and the dnd5e
  relationship is verified on `2.4.39`.
- The dnd5e relationship no longer advertises the upstream dnd5e manifest URL.
- Release workflow publishes `module.zip` and a versioned manifest from `v*`
  tags, requires a tag ref, and matches the dnd5e release pattern.

### Added

- `scripts/dnd5e/trait-utils.mjs` with pure helpers for physical damage
  expansion, trait normalisation/summarisation, bypass sanitisation, special
  bypass merging and initiative bonuses.
- `scripts/dnd5e/migrations.js`, which normalises legacy damage-trait data for
  world actors and unlinked token actors once per GM session at `ready`:
  expands `"physical"`, filters `bypasses` to known keys, and moves unknown
  bypass text into `flags.monsterblock.bypasses.<trait>` for `dr`/`di`/`dv`.
  Migration merges with any existing flag entries using
  `mergeSpecialBypasses()` and writes dotted flag paths so sibling traits are
  preserved.
- `normaliseTraitData()` now returns
  `{ value, bypasses, custom, specialBypasses }`; unknown legacy bypasses are
  returned as `specialBypasses` instead of being folded into `custom`.
- Unit tests under `test/` covering the pure helpers, normalisation rules and
  special-bypass merging (34 tests total).

### Fixed

- Display-only values such as average hit points and the XP label are no longer
  written onto the live actor data model. Ability abbreviations are set on the
  sheet context's cloned ability data; shared ability entries may still receive
  the transient display-only `abbr` value, but it is never persisted.
- Initiative proficiency bonuses are only written when the `initProfMult` flag
  is present, only when the stored value actually differs, and resetting the
  multiplier to `0` writes a numeric `0` (stored as `"0"`), neutralising the
  bonus without blanking the field.
- Partial physical selections that carry bypasses now render the bypass clause
  instead of dropping it.

### Notes

- Legacy data that cannot be repaired (for example actors nobody owns) is left
  untouched until someone with ownership saves the damage menu.
- The migration walks `game.actors` and every scene's token actors; each actor
  is updated once per load and only when something changed.
