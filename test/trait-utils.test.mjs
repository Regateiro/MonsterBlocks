import test from "node:test";
import assert from "node:assert/strict";

import {
	PHYSICAL_TYPES,
	expandPhysical,
	expandSelectedDamageTypes,
	mergeSpecialBypasses,
	normaliseTraitData,
	planInitiativeBonus,
	resolveInitiativeBonus,
	sanitiseBypasses,
	splitCustom,
	summariseTrait
} from "../scripts/dnd5e/trait-utils.mjs";

test("PHYSICAL_TYPES lists the three canonical physical damage types", () => {
	assert.deepEqual([...PHYSICAL_TYPES], ["bludgeoning", "piercing", "slashing"]);
});

test("expandPhysical collapses all three canonical types into a physical flag", () => {
	const result = expandPhysical(["fire", "slashing", "bludgeoning", "piercing"]);
	assert.equal(result.physical, true);
	assert.deepEqual(result.values, ["fire"]);
});

test("expandPhysical keeps partial physical selections as individual types", () => {
	const result = expandPhysical(["bludgeoning", "piercing"]);
	assert.equal(result.physical, false);
	assert.deepEqual(result.values, ["bludgeoning", "piercing"]);
});

test("expandPhysical normalises the legacy literal physical value", () => {
	const result = expandPhysical(["physical", "fire"]);
	assert.equal(result.physical, true);
	assert.deepEqual(result.values, ["fire"]);
});

test("expandPhysical deduplicates values without reordering them", () => {
	const result = expandPhysical(["fire", "cold", "fire"]);
	assert.equal(result.physical, false);
	assert.deepEqual(result.values, ["fire", "cold"]);
});

test("expandSelectedDamageTypes expands the UI physical option to canonical keys", () => {
	assert.deepEqual(
		expandSelectedDamageTypes(["physical", "fire"]),
		["bludgeoning", "piercing", "slashing", "fire"]
	);
});

test("expandSelectedDamageTypes does not duplicate canonical types", () => {
	assert.deepEqual(
		expandSelectedDamageTypes(["slashing", "physical", "bludgeoning"]),
		["slashing", "bludgeoning", "piercing"]
	);
});

test("sanitiseBypasses keeps only known weapon-property keys", () => {
	assert.deepEqual(
		sanitiseBypasses(["ada", "custom-text", "mgc", "ada"], ["ada", "mgc", "sil"]),
		["ada", "mgc"]
	);
});

test("splitCustom trims entries and drops blanks", () => {
	assert.deepEqual(splitCustom(" silvered;  magical ;; "), ["silvered", "magical"]);
	assert.deepEqual(splitCustom(null), []);
});

test("summariseTrait formats physical with bypasses and custom entries", () => {
	const result = summariseTrait(
		{
			value: ["bludgeoning", "piercing", "slashing", "fire"],
			bypasses: ["mgc"],
			custom: "silvered; holy"
		},
		{
			localizeValue: value => value.toUpperCase(),
			localizeBypass: bypass => ({ mgc: "magical" })[bypass] ?? bypass,
			physicalLabel: "physical",
			nonBypass: bypass => `non-${bypass}`
		}
	);

	assert.deepEqual(result.values, ["FIRE"]);
	assert.equal(result.physical, "non-magical physical");
	assert.deepEqual(result.custom, ["silvered", "holy"]);
});

test("summariseTrait labels physical without bypasses", () => {
	const result = summariseTrait(
		{ value: ["bludgeoning", "piercing", "slashing"] },
		{ physicalLabel: "physical" }
	);

	assert.deepEqual(result.values, []);
	assert.equal(result.physical, "physical");
	assert.deepEqual(result.custom, []);
});

test("summariseTrait displays legacy physical values correctly", () => {
	const result = summariseTrait(
		{ value: ["physical", "acid"] },
		{ localizeValue: value => value, physicalLabel: "physical" }
	);

	assert.deepEqual(result.values, ["acid"]);
	assert.equal(result.physical, "physical");
});

test("summariseTrait renders a partial physical selection with bypasses", () => {
	const result = summariseTrait(
		{ value: ["bludgeoning"], bypasses: ["mgc"] },
		{
			localizeValue: value => value[0].toUpperCase() + value.slice(1),
			localizeBypass: bypass => ({ mgc: "magical" })[bypass] ?? bypass,
			physicalLabel: "physical",
			nonBypass: bypass => `non-${bypass}`
		}
	);

	assert.deepEqual(result.values, []);
	assert.equal(result.physical, "non-magical Bludgeoning");
});

test("summariseTrait renders multiple partial physical types with bypasses", () => {
	const result = summariseTrait(
		{ value: ["bludgeoning", "slashing"], bypasses: ["mgc"] },
		{
			localizeValue: value => value[0].toUpperCase() + value.slice(1),
			localizeBypass: bypass => ({ mgc: "magical" })[bypass] ?? bypass,
			physicalLabel: "physical",
			nonBypass: bypass => `non-${bypass}`
		}
	);

	assert.deepEqual(result.values, []);
	assert.equal(result.physical, "non-magical Bludgeoning, Slashing");
});

test("summariseTrait lists partial physical selections individually without bypasses", () => {
	const result = summariseTrait(
		{ value: ["bludgeoning", "slashing"] },
		{ localizeValue: value => value, physicalLabel: "physical" }
	);

	assert.deepEqual(result.values, ["bludgeoning", "slashing"]);
	assert.equal(result.physical, null);
});

test("summariseTrait renders special bypasses inside the physical phrase in order", () => {
	const result = summariseTrait(
		{ value: ["bludgeoning", "piercing", "slashing"], bypasses: ["mgc", "silvered"] },
		{
			localizeBypass: bypass => ({ mgc: "magical" })[bypass] ?? bypass,
			physicalLabel: "physical",
			nonBypass: bypass => `non-${bypass}`
		}
	);

	assert.deepEqual(result.values, []);
	assert.equal(result.physical, "non-magical non-silvered physical");
});

test("summariseTrait renders partial physical with special bypasses", () => {
	const result = summariseTrait(
		{ value: ["bludgeoning"], bypasses: ["mgc", "silvered"] },
		{
			localizeValue: value => value[0].toUpperCase() + value.slice(1),
			localizeBypass: bypass => ({ mgc: "magical" })[bypass] ?? bypass,
			physicalLabel: "physical",
			nonBypass: bypass => `non-${bypass}`
		}
	);

	assert.deepEqual(result.values, []);
	assert.equal(result.physical, "non-magical non-silvered Bludgeoning");
});

test("mergeSpecialBypasses merges and de-duplicates string and array sources", () => {
	assert.deepEqual(
		mergeSpecialBypasses("silvered; cold iron", ["cold iron", "holy", "silvered"]),
		["silvered", "cold iron", "holy"]
	);
	assert.deepEqual(mergeSpecialBypasses(" existing ", null), ["existing"]);
	assert.deepEqual(mergeSpecialBypasses([], ["one; two", "two"]), ["one", "two"]);
});

test("normaliseTraitData expands legacy physical values", () => {
	const result = normaliseTraitData(
		{ value: ["physical", "fire"], bypasses: [], custom: "" },
		["ada", "mgc", "sil"]
	);

	assert.deepEqual(result.value, ["bludgeoning", "piercing", "slashing", "fire"]);
	assert.deepEqual(result.bypasses, []);
	assert.equal(result.custom, "");
	assert.deepEqual(result.specialBypasses, []);
});

test("normaliseTraitData describes the legacy migration shape", () => {
	const result = normaliseTraitData(
		{ value: ["physical", "acid"], bypasses: ["silvered", "mgc"], custom: " existing " },
		["ada", "mgc", "sil"]
	);

	assert.deepEqual(result, {
		value: ["bludgeoning", "piercing", "slashing", "acid"],
		bypasses: ["mgc"],
		custom: "existing",
		specialBypasses: ["silvered"]
	});
});

test("normaliseTraitData returns unknown bypasses as specialBypasses", () => {
	const result = normaliseTraitData(
		{ value: ["physical"], bypasses: ["mgc", "silvered", "holy"], custom: "existing" },
		["ada", "mgc", "sil"]
	);

	assert.deepEqual(result.value, ["bludgeoning", "piercing", "slashing"]);
	assert.deepEqual(result.bypasses, ["mgc"]);
	assert.equal(result.custom, "existing");
	assert.deepEqual(result.specialBypasses, ["silvered", "holy"]);
});

test("normaliseTraitData returns null when nothing changes", () => {
	const result = normaliseTraitData(
		{ value: ["fire"], bypasses: ["mgc"], custom: "existing" },
		["ada", "mgc", "sil"]
	);

	assert.equal(result, null);
});

test("normaliseTraitData de-duplicates values, bypasses and special bypasses", () => {
	const result = normaliseTraitData(
		{
			value: ["fire", "fire", "physical"],
			bypasses: ["mgc", "mgc", "holy", "holy"],
			custom: "existing"
		},
		["mgc"]
	);

	assert.deepEqual(result.value, ["fire", "bludgeoning", "piercing", "slashing"]);
	assert.deepEqual(result.bypasses, ["mgc"]);
	assert.equal(result.custom, "existing");
	assert.deepEqual(result.specialBypasses, ["holy"]);
});

test("normaliseTraitData accepts Set-like stored data", () => {
	const result = normaliseTraitData(
		{ value: new Set(["physical"]), bypasses: new Set(["ade"]), custom: "" },
		["ada", "mgc", "sil"]
	);

	assert.deepEqual(result.value, ["bludgeoning", "piercing", "slashing"]);
	assert.deepEqual(result.bypasses, []);
	assert.equal(result.custom, "");
	assert.deepEqual(result.specialBypasses, ["ade"]);
});

test("resolveInitiativeBonus leaves an absent flag untouched", () => {
	assert.equal(resolveInitiativeBonus(5, undefined), null);
	assert.equal(resolveInitiativeBonus(5, null), null);
	assert.equal(resolveInitiativeBonus(5, ""), null);
});

test("resolveInitiativeBonus returns zero for an explicit zero", () => {
	assert.equal(resolveInitiativeBonus(5, 0), 0);
	assert.equal(resolveInitiativeBonus(5, "0"), 0);
});

test("resolveInitiativeBonus floors proficiency times multiplier", () => {
	assert.equal(resolveInitiativeBonus(5, 1), 5);
	assert.equal(resolveInitiativeBonus(5, 0.5), 2);
	assert.equal(resolveInitiativeBonus(5, 2), 10);
});

test("resolveInitiativeBonus falls back to zero for invalid input", () => {
	assert.equal(resolveInitiativeBonus("nope", 1), 0);
	assert.equal(resolveInitiativeBonus(5, "garbage"), 0);
});

test("planInitiativeBonus does not write when the flag is absent", () => {
	assert.equal(planInitiativeBonus(undefined, 5, 3), null);
	assert.equal(planInitiativeBonus(null, 5, 3), null);
	assert.equal(planInitiativeBonus("", 5, 3), null);
});

test("planInitiativeBonus clears a stale bonus when the flag is explicitly zero", () => {
	assert.equal(planInitiativeBonus(0, 5, 3), 0);
	assert.equal(planInitiativeBonus("0", 5, "5"), 0);
});

test("planInitiativeBonus does not write when an explicit zero already matches", () => {
	assert.equal(planInitiativeBonus(0, 5, 0), null);
	assert.equal(planInitiativeBonus(0, 5, "0"), null);
});

test("planInitiativeBonus computes a nonzero multiplier", () => {
	assert.equal(planInitiativeBonus(1, 5, 0), 5);
	assert.equal(planInitiativeBonus(0.5, 5, 0), 2);
	assert.equal(planInitiativeBonus(2, 5, 10), null);
});

test("planInitiativeBonus does not write when the current value is equal", () => {
	assert.equal(planInitiativeBonus(1, 5, 5), null);
	assert.equal(planInitiativeBonus(1, 5, "5"), null);
});

test("planInitiativeBonus replaces a non-numeric stored bonus with the computed value", () => {
	assert.equal(planInitiativeBonus(1, 5, "garbage"), 5);
	assert.equal(planInitiativeBonus("garbage", 5, 5), 0);
	assert.equal(planInitiativeBonus("garbage", 5, 0), null);
});
