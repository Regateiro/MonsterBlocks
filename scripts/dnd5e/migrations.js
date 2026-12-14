import { mergeSpecialBypasses, normaliseTraitData } from "./trait-utils.mjs";

/* -------------------------------------------- */

/** Damage traits that older module versions could leave in a legacy shape. */
const LEGACY_TRAITS = ["dv", "dr", "di"];

/* -------------------------------------------- */

/**
 * Collect every actor whose legacy damage-trait data should be normalised.
 *
 * World actors are included directly. Unlinked token actors are synthetic
 * documents created from each token's override data, so they are not in
 * `game.actors` and must be visited through every scene. Linked tokens reuse
 * their world actor and are skipped here.
 *
 * @returns {Actor[]} De-duplicated actor documents.
 */
export function collectTraitActors() {
	const actors = [];
	const seen = new Set();

	const add = (actor) => {
		if (!actor) return;
		const key = actor.uuid ?? actor.id;
		if (!key || seen.has(key)) return;
		seen.add(key);
		actors.push(actor);
	};

	for (const actor of game.actors ?? []) add(actor);
	for (const scene of game.scenes ?? []) {
		for (const token of scene.tokens ?? []) {
			if (token.actorLink) continue;
			add(token.actor);
		}
	}

	return actors;
}

/* -------------------------------------------- */

/**
 * Build the `actor.update()` payload for one actor, or `null` when its traits
 * are already in the current format.
 *
 * @param {Actor} actor - Actor to inspect.
 * @param {string[]} knownBypassKeys - Valid weapon-property keys.
 * @returns {object|null}
 */
function buildTraitUpdate(actor, knownBypassKeys) {
	const update = {};
	const flagBypasses = actor.getFlag("monsterblock", "bypasses") ?? {};

	for (const traitId of LEGACY_TRAITS) {
		const normalised = normaliseTraitData(actor.system?.traits?.[traitId], knownBypassKeys);
		if (!normalised) continue;

		update[`system.traits.${traitId}.value`] = normalised.value;
		update[`system.traits.${traitId}.bypasses`] = normalised.bypasses;
		update[`system.traits.${traitId}.custom`] = normalised.custom;

		if (normalised.specialBypasses.length) {
			// Merge into the module-owned flag so sibling traits and previously
			// migrated specials are preserved.
			const merged = mergeSpecialBypasses(flagBypasses[traitId], normalised.specialBypasses);
			update[`flags.monsterblock.bypasses.${traitId}`] = merged.join("; ");
		}
	}

	return Object.keys(update).length ? update : null;
}

/* -------------------------------------------- */

/**
 * Migrate legacy damage-trait data written by older Monster Blocks versions.
 *
 * Runs for the GM only, over world actors and unlinked token actors, and is
 * idempotent: actors whose traits are already normalised are skipped and each
 * actor is updated with a single `actor.update()` call.
 *
 * @returns {Promise<number>} Number of actors updated.
 */
export async function migrateLegacyTraits() {
	if (!game.user?.isGM) return 0;

	const knownBypassKeys = Object.keys(CONFIG.DND5E.physicalWeaponProperties ?? {});
	let migrated = 0;

	for (const actor of collectTraitActors()) {
		if (!actor.isOwner) continue;

		try {
			const update = buildTraitUpdate(actor, knownBypassKeys);
			if (!update) continue;

			await actor.update(update);
			migrated++;
		}
		catch (err) {
			console.error(`Monster Blocks: failed to migrate legacy traits for "${actor.name}"`, err);
		}
	}

	return migrated;
}
