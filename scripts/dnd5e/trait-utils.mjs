/**
 * Pure helpers for normalising dnd5e damage traits.
 *
 * These functions deliberately avoid Foundry globals so they can be unit
 * tested with Node's built-in test runner.
 *
 * dnd5e 2.4.x represents physical damage resistance as the three canonical
 * damage types (`bludgeoning`, `piercing`, `slashing`) plus the object's
 * `bypasses` set. Older Monster Blocks versions stored a synthetic
 * `"physical"` value instead, so the read path below expands and normalises
 * both representations without writing during `getData()`.
 *
 * @module trait-utils
 */

/** The canonical damage types that make up physical damage. */
export const PHYSICAL_TYPES = Object.freeze(["bludgeoning", "piercing", "slashing"]);

/* -------------------------------------------- */

/**
 * Return a new array containing only the first occurrence of each value.
 *
 * @param {Iterable<string>} [values] - Values to de-duplicate.
 * @returns {string[]}
 */
function unique(values) {
	const out = [];
	for (const value of Array.from(values ?? [])) {
		if (!out.includes(value)) out.push(value);
	}
	return out;
}

/* -------------------------------------------- */

/**
 * Split a semi-colon separated custom trait string into an array,
 * trimming entries and discarding empty ones.
 *
 * @param {string} [custom] - The custom trait string stored on the actor.
 * @returns {string[]}
 */
export function splitCustom(custom) {
	return (custom ?? "").split(";").map(entry => entry.trim()).filter(entry => entry);
}

/* -------------------------------------------- */

/**
 * Normalise a stored damage-trait value for display.
 *
 * Physical damage counts as present when either all three canonical types are
 * selected or a legacy literal `"physical"` entry is found. When physical is
 * present the individual physical types are removed from the returned list so
 * they can be rendered as one combined phrase.
 *
 * @param {Iterable<string>} [values] - Stored trait values.
 * @returns {{values: string[], physical: boolean}}
 */
export function expandPhysical(values = []) {
	const input = Array.from(values ?? []);
	const selected = new Set(input);
	const legacyPhysical = selected.delete("physical");
	const canonicalPhysical = PHYSICAL_TYPES.every(type => selected.has(type));
	const physical = legacyPhysical || canonicalPhysical;

	const remaining = [];
	for (const value of input) {
		if (value === "physical") continue;
		if (physical && PHYSICAL_TYPES.includes(value)) continue;
		if (!remaining.includes(value)) remaining.push(value);
	}

	return { values: remaining, physical };
}

/* -------------------------------------------- */

/**
 * Expand the UI-only `"physical"` option into its canonical damage types.
 *
 * This is used when persisting a damage-trait selection so the synthetic
 * value never reaches `system.traits.<trait>.value`.
 *
 * @param {Iterable<string>} [options] - Selected menu options.
 * @returns {string[]}
 */
export function expandSelectedDamageTypes(options = []) {
	const values = [];
	for (const option of Array.from(options ?? [])) {
		const expanded = option === "physical" ? PHYSICAL_TYPES : [option];
		for (const value of expanded) {
			if (!values.includes(value)) values.push(value);
		}
	}
	return values;
}

/* -------------------------------------------- */

/**
 * Keep only known weapon-property keys in a bypass list.
 *
 * Free-text bypasses are stored separately in the module flag, so unknown keys
 * must not be persisted into `system.traits.<trait>.bypasses`.
 *
 * @param {Iterable<string>} [bypasses] - Selected bypass keys.
 * @param {Iterable<string>} [knownKeys] - Valid weapon-property keys.
 * @returns {string[]}
 */
export function sanitiseBypasses(bypasses = [], knownKeys = []) {
	const allowed = new Set(knownKeys);
	return unique(Array.from(bypasses ?? []).filter(bypass => allowed.has(bypass)));
}

/* -------------------------------------------- */

/**
 * Merge special bypass text into a de-duplicated list.
 *
 * Sources may be a semi-colon separated string or an iterable of entries.
 * Entries are trimmed, blanks are dropped, and the first occurrence wins.
 *
 * @param {string|Iterable<string>|null} [existing] - Existing special bypass data.
 * @param {string|Iterable<string>|null} [incoming] - Additional special bypass data.
 * @returns {string[]}
 */
export function mergeSpecialBypasses(existing, incoming) {
	const out = [];
	const push = (entry) => {
		const text = String(entry ?? "").trim();
		if (text && !out.includes(text)) out.push(text);
	};
	const add = (source) => {
		if (source === undefined || source === null) return;
		if (typeof source === "string") {
			for (const part of source.split(";")) push(part);
			return;
		}
		for (const entry of Array.from(source)) {
			for (const part of String(entry ?? "").split(";")) push(part);
		}
	};

	add(existing);
	add(incoming);
	return out;
}

/* -------------------------------------------- */

/**
 * Normalise the stored data of a damage trait.
 *
 * Handles data written by older Monster Blocks versions:
 * - expands the legacy literal `"physical"` value into the canonical damage
 *   types;
 * - keeps only known weapon-property keys in `bypasses`;
 * - returns unknown bypass strings as `specialBypasses` so the caller can move
 *   them into the module-owned flag rather than dnd5e's trait data.
 *
 * Existing `custom` content is left intact apart from whitespace normalisation.
 * Returns `null` when nothing would change, so callers can skip the write.
 *
 * @param {object} [trait] - Stored trait data.
 * @param {Iterable<string>} [trait.value] - Selected damage-type keys.
 * @param {Iterable<string>} [trait.bypasses] - Selected bypass keys or legacy text.
 * @param {string} [trait.custom] - Semi-colon separated custom entries.
 * @param {Iterable<string>} [knownBypassKeys] - Valid weapon-property keys.
 * @returns {{value: string[], bypasses: string[], custom: string, specialBypasses: string[]}|null}
 */
export function normaliseTraitData(trait = {}, knownBypassKeys = []) {
	const known = new Set(knownBypassKeys);
	const originalValues = Array.from(trait.value ?? []);
	const originalBypasses = Array.from(trait.bypasses ?? []);
	const originalCustom = trait.custom ?? "";

	const value = [];
	const pushValue = (entry) => {
		if (!value.includes(entry)) value.push(entry);
	};
	for (const entry of originalValues) {
		if (entry === "physical") PHYSICAL_TYPES.forEach(pushValue);
		else pushValue(entry);
	}

	const bypasses = unique(originalBypasses.filter(entry => known.has(entry)));
	const specialBypasses = mergeSpecialBypasses(
		null,
		originalBypasses.filter(entry => !known.has(entry))
	);
	const normalisedCustom = splitCustom(originalCustom).join("; ");

	const valuesMatch = value.length === originalValues.length
		&& value.every((entry, index) => entry === originalValues[index]);
	const bypassesMatch = bypasses.length === originalBypasses.length
		&& bypasses.every((entry, index) => entry === originalBypasses[index]);

	if (valuesMatch && bypassesMatch && normalisedCustom === originalCustom) return null;
	return { value, bypasses, custom: normalisedCustom, specialBypasses };
}

/* -------------------------------------------- */

/**
 * Summarise a stored damage trait for the sheet.
 *
 * Returns localized individual values, a combined physical phrase (when
 * present) and the parsed custom entries. Callers supply the localization so
 * the helper remains free of Foundry globals.
 *
 * When physical damage is fully selected the phrase uses `physicalLabel`.
 * A partial physical selection only gets a phrase when bypasses are present,
 * in which case the selected physical type names are localized instead.
 *
 * @param {object} [trait] - Stored trait data.
 * @param {Iterable<string>} [trait.value] - Selected damage-type keys.
 * @param {Iterable<string>} [trait.bypasses] - Selected physical bypass keys.
 * @param {string} [trait.custom] - Semi-colon separated custom entries.
 * @param {object} [options] - Formatting callbacks.
 * @param {(value: string) => string} [options.localizeValue] - Localizes a damage type.
 * @param {(bypass: string) => string} [options.localizeBypass] - Localizes a bypass key.
 * @param {string} [options.physicalLabel] - Label for the physical damage type.
 * @param {(bypass: string) => string} [options.nonBypass] - Formats a "non-..." bypass phrase.
 * @returns {{values: string[], physical: string|null, custom: string[]}}
 */
export function summariseTrait(trait = {}, options = {}) {
	const {
		localizeValue = value => value,
		localizeBypass = bypass => bypass,
		physicalLabel = "physical",
		nonBypass = bypass => `non-${bypass}`
	} = options;

	const rawValues = Array.from(trait.value ?? []);
	const bypasses = unique(trait.bypasses);
	const custom = splitCustom(trait.custom);

	const legacyPhysical = rawValues.includes("physical");
	const selectedPhysical = PHYSICAL_TYPES.filter(type => rawValues.includes(type));
	const fullPhysical = legacyPhysical || selectedPhysical.length === PHYSICAL_TYPES.length;
	const physicalTypes = fullPhysical ? PHYSICAL_TYPES : selectedPhysical;
	const showPhysical = fullPhysical || (physicalTypes.length > 0 && bypasses.length > 0);

	let values = rawValues.filter(value => value !== "physical");
	if (showPhysical) values = values.filter(value => !physicalTypes.includes(value));
	values = unique(values);

	let physical = null;
	if (showPhysical) {
		const tokens = bypasses.map(bypass => nonBypass(localizeBypass(bypass)));
		tokens.push(fullPhysical
			? physicalLabel
			: physicalTypes.map(type => localizeValue(type)).join(", "));
		physical = tokens.join(" ");
	}

	return { values: values.map(value => localizeValue(value)), physical, custom };
}

/* -------------------------------------------- */

/**
 * Resolve the initiative bonus contribution implied by a proficiency multiplier.
 *
 * The three cases are intentionally distinct:
 * - The flag is absent (`undefined`, `null`, or `""`) → `null`, meaning the
 *   actor is untouched and the caller must not write anything.
 * - The flag is explicitly `0` → `0`, so a stale previously-written bonus can
 *   be cleared.
 * - The flag is nonzero → `floor(prof * multiplier)`. Non-finite results fall
 *   back to `0` rather than `NaN`.
 *
 * @param {number|string} prof - The actor's proficiency bonus.
 * @param {number|string|null|undefined} multiplier - The flag-controlled proficiency multiplier.
 * @returns {number|null} The desired bonus, or `null` when the flag is absent.
 */
export function resolveInitiativeBonus(prof, multiplier) {
	if (multiplier === undefined || multiplier === null || multiplier === "") return null;
	const bonus = Math.floor(Number(prof) * Number(multiplier));
	return Number.isFinite(bonus) ? bonus : 0;
}

/* -------------------------------------------- */

/**
 * Decide whether the initiative bonus needs to be written.
 *
 * This is the pure version of `MonsterBlock5e#prepInitiative`'s decision: it
 * returns `null` when no update is needed (absent flag, or the stored value
 * already matches) and the number to write otherwise.
 *
 * A non-numeric `currentBonus` is treated as a mismatch so a malformed stored
 * value is replaced by the computed bonus. A non-numeric flag value resolves to
 * `0` via {@link resolveInitiativeBonus}, which clears the field.
 *
 * @param {number|string|null|undefined} flagValue - The raw `initProfMult` flag.
 * @param {number|string} prof - The actor's proficiency bonus.
 * @param {number|string|null|undefined} currentBonus - The stored `init.bonus`.
 * @returns {number|null} The bonus to write, or `null` for no write.
 */
export function planInitiativeBonus(flagValue, prof, currentBonus) {
	const desired = resolveInitiativeBonus(prof, flagValue);
	if (desired === null) return null;

	const current = Number(currentBonus ?? 0);
	if (Number.isFinite(current) && current === desired) return null;

	return desired;
}
