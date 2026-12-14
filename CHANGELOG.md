# Changelog

Release notes written for players and GMs. For implementation details, file-level
changes, tests and CI, see [DEV_CHANGELOG.md](DEV_CHANGELOG.md).

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.7.12] - 2026-12-13

### What changed

- **Resistances, vulnerabilities and immunities now use the system's normal
  physical damage types.** The "Physical" shortcut still works in the menu, but
  the sheet now saves bludgeoning/piercing/slashing, so the standard dnd5e sheet
  and other modules understand the data.
- **Existing monsters are repaired automatically.** When a GM loads the world,
  old trait data written by earlier versions is converted: the shortcut value is
  expanded, and free text that was stored in the bypass list is moved into the
  new **Special bypass** field.
- **Custom bypasses have their own field.** Enter them in **Special bypass**
  (for example "silvered" or "silvered; cold iron") and they appear inside the
  "non-… physical" phrase. They are stored separately from dnd5e's trait data,
  so the standard sheet is unaffected. The normal **Special** field remains
  available for arbitrary trait text.

### Fixes

- Monsters whose resistance data contained unsupported bypass values no longer
  cause the sheet to fail when opened.
- The initiative proficiency bonus is only written on actors where you enabled
  it, only when the value actually changes, and setting the multiplier back to
  0 writes a 0 bonus (it does not blank the field).
- Average HP and the XP label no longer write temporary values onto the actor;
  the values displayed on the sheet are unchanged.

### Compatibility

- Foundry 10.303 and the Sieg5e system (dnd5e 2.4.x).

### Action needed

- None. Existing world actors and unlinked tokens are upgraded on the next GM
  load.

[3.7.12]: https://github.com/Regateiro/MonsterBlocks/compare/v3.7.11...v3.7.12
