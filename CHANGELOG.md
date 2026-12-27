# Changelog

Release notes written for players and GMs. For implementation details, file-level
changes, tests and CI, see [DEV_CHANGELOG.md](DEV_CHANGELOG.md).

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.7.13] - 2026-12-27

### Fixes

- **Reset to defaults now asks for confirmation** before clearing the monster's
  Monster Blocks settings and theme. The prompt defaults to **No**; confirming
  resets the actor, while cancelling leaves its settings unchanged.
- Clicking a recharge roll always updates the ability's charged state, even if
  the roll takes a moment to finish.
- If the math-expression module is missing or fails to load, Monster Blocks
  still starts normally; input expressions are disabled and a console warning
  explains why.
- Saving actor forms no longer shows false "failed to cast" warnings for
  roll-formula fields.

### Compatibility

- Verified compatibility with dnd5e/Sieg5e 2.4.41.

## [3.7.12] - 2026-12-13

### What changed

- **Resistances, vulnerabilities and immunities now use the standard dnd5e
  physical damage types.** The **Physical** shortcut still works in the damage
  menu, but the sheet now saves bludgeoning, piercing and slashing separately so
  the standard dnd5e sheet and other modules understand the data.
- **Existing monsters are repaired automatically.** When a GM loads the world,
  old trait data written by earlier module versions is converted: the old
  physical shortcut is expanded, and free text previously stored in the bypass
  list moves into the new **Special bypass** field.
- **Custom bypasses have their own field.** Enter them in **Special bypass**
  (for example "silvered" or "silvered; cold iron") and they appear inside the
  "non-… physical" phrase. The standard dnd5e sheet remains unaffected. The
  normal **Special** field remains available for arbitrary trait text.

### Fixes

- Monsters whose resistance data contained unsupported bypass values no longer
  prevent the sheet from opening.
- Changing the initiative proficiency bonus only affects monsters where it is
  enabled, and a setting that does not change anything leaves the actor as it
  was. Setting the multiplier to 0 now keeps a 0 value and disables the bonus
  instead of clearing the field.
- Displaying average hit points and the XP label no longer changes the monster's
  saved data.

### Compatibility

- Foundry 10.303 and the Sieg5e system (dnd5e 2.4.x).

### Action needed

- None. Existing world actors and unlinked tokens are upgraded on the next GM
  load.

[3.7.13]: https://github.com/Regateiro/MonsterBlocks/compare/v3.7.12...v3.7.13
[3.7.12]: https://github.com/Regateiro/MonsterBlocks/compare/v3.7.11...v3.7.12
