import { MenuItem, MenuTree } from "../MenuTree.js";
import { debug, ContentEditableAdapter, getTranslationArray, castType, isSet } from "../utilities.js";
import { inputExpression } from "../handler.js";
import ItemPrep from "./ItemPrep.js";
import Flags from "./Flags5e.js";
import {
	PHYSICAL_TYPES,
	expandPhysical,
	expandSelectedDamageTypes,
	mergeSpecialBypasses,
	planInitiativeBonus,
	sanitiseBypasses,
	splitCustom,
	summariseTrait
} from "./trait-utils.mjs";

/* global QuickInsert:readonly */
/* global dnd5e:readonly */

/**
 * Main class for the Monster Blocks module
 *
 * @export
 * @class MonsterBlock5e
 * @extends {ActorSheet5eNPC}
 */
export default class MonsterBlock5e extends dnd5e.applications.actor.ActorSheet5eNPC {
	constructor(...args) {
		super(...args);

		this.position.default = true;

		this.flagManager = new Flags(this);

		//this.flagManager.prep().then((p) => {
			this.options.classes.push(this.themes[this.currentTheme].class);
			//if (p)
			if (!this.actor.compendium) this.setCurrentTheme(this.currentTheme);
		//});

		this.prepMenus();
	}

	get template() {
		return "modules/monsterblock/templates/dnd5e/monsterblock5e.hbs";
	}

	static get defaultOptions() {
		return mergeObject(super.defaultOptions, {
			classes: ["monsterblock", "sheet", "actor"],
			width: 406,	// 406 Column width of 390, plus 8px of padding on each side.
			height: 400, // Arbitrary and basically meaningless.
			dragDrop: [{dragSelector: ".item .item-name"}, {dragSelector: ".spell-list .spell"}],
			resizable: false
		});
	}

	get flags() {
		return this.flagManager.flags;
	}
	get allFlags() {
		return this.flagManager.allFlags();
	}
	get defaultFlags() {
		return this.flagManager.constructor.defaultFlags;
	}

	/**
	 * Provides the data used in Handlebars for the sheet template.
	 *
	 * @return {object}
	 * @memberof MonsterBlock5e
	 * @override
	 */
	async getData() {	// Override and add to the getData() function
		const data = await super.getData();

		//console.debug(data);

		data.notOwner = !data.owner;
		data.limited = this.actor.limited;

		// Display-only values live in the sheet context rather than being
		// written onto the live actor data model.
		data.xpLabel = this.constructor.formatNumberCommas(data.system.details.xp.value);
		data.hpAverage = this.constructor.averageRoll(data.system.attributes.hp.formula, this.actor.getRollData());

		this.prepAbilities(data);
		this.prepMovement(data);
		this.prepInitiative();
		this.prepSenses(data);
		this.prepSpellStats();
		this.prepDamageTraits(data);
		this.prepLanguages(data);

		//data.flags = duplicate(this.flags);	// Get the flags for this module, and make them available in the data
		data.flags = {};
		data.allFlags = [];

		for (let flag of this.allFlags) {
			data.flags[flag.name] = flag.value;
			data.allFlags.push(flag);
		}

		data.switches = this.getSwitches(data);

		if (data.notOwner || !this.options.editable) data.flags.editing = false;
		if (!data.flags.editing) data.flags["show-delete"] = false;
		if (this.actor.limited) data.flags["show-bio"] = true;

		data.info = {		// A collection of extra information used mainly for conditionals
			hasSaveProfs: this.hasSaveProfs(),
			hasSkills: this.hasSkills(),
			hasCastingFeature: Boolean(data.features.casting.items.length),
			hasLegendaryActions: Boolean(data.features.legendary.items.length),
			hasLair: Boolean(data.features.lair.items.length),
			hasActions: Boolean(data.features.attacks.items.length || data.features.actions.items.length || data.features.multiattack.items.length),
			hasBonusActions: Boolean(data.features.bonusActions.items.length),
			hasReactions: Boolean(data.features.reaction.items.length),
			hasFeatures: Boolean(data.features.features.items.length || data.features.casting.items.length || data.features.legResist.items.length),
			hasLoot: Boolean(data.features.equipment.items.length),
			vttatokenizer: Boolean(window.Tokenizer)
		}
		data.info["hasAbilities"] = Boolean(
			data.info.hasFeatures ||
			data.info.hasActions ||
			data.info.hasBonusActions ||
			data.info.hasReactions ||
			data.info.hasLegendaryActions ||
			data.info.hasLair ||
			data.info.hasLoot
		);

		data.menus = this.menuTrees;
		Object.values(this.menuTrees).forEach(m => m.update(m, data));

		data.themes = this.themes;

		this.templateData = data;
		return data;
	}

	/**
	 * Constructs a FormData object using data from the sheet,
	 * this version gets data from `contenteditable` and other
	 * custom fields rather than standard HTML form elements.
	 *
	 * @param {object} updateData     Additional data that should be merged with the form data
	 * @return {object}
	 * @memberof MonsterBlock5e
	 * @override
	 */
	_getSubmitData(updateData={}) {
		if (!this.form) throw new Error(`The FormApplication subclass has no registered form element`);

		if (!updateData) updateData = {};

		const form = this.form;
		const formData = new FormDataExtended(this.form, { editors: this.editors });

		const fields = form.querySelectorAll("[data-field-key]:not(.overridable-stat):not([data-entity])"); // Item-bound fields update the item, not the actor
		for (let field of fields) {
			let key = field.dataset.fieldKey;
			let type = field.dataset.dtype || "String";
			let value = field.innerText;

			value = castType(this.handleSpecial(key, value), type);

			if(this.getActorProp(key) != value) {
				updateData[key] = value;
			}
		}

		const selects = form.querySelectorAll("[data-select-key]");
		for (let select of selects) {
			let key = select.dataset.selectKey;
			let value = select.dataset.selectedValue;

			if(this.getActorProp(key) != value) {
				updateData[key] = value;
			}
		}

		const skillCycles = form.querySelectorAll("[data-skill-id]");
		for (let skill of skillCycles) {
			let key = `system.skills.${skill.dataset.skillId}.value`;
			let value = castType(skill.dataset.skillValue, "Number");

			if(this.getActorProp(key) != value) {
				updateData[key] = value;
			}
		}

		const toggles = form.querySelectorAll("[data-toggle-key]");
		for (let toggle of toggles) {
			let key = toggle.dataset.toggleKey;
			let value = castType(toggle.dataset.toggleValue == "true", "Boolean");

			if(this.getActorProp(key) != value) {
				updateData[key] = value;
			}
		}

		// Process editable images
		const images = form.querySelectorAll("img[data-edit], token.img[data-edit]")
		for (let img of images) {
			if (img.getAttribute("disabled")) continue;
			let basePath = window.location.origin + "/";
			if (ROUTE_PREFIX) basePath += ROUTE_PREFIX + "/";

			updateData[img.dataset.edit] = img.src.replace(basePath, "");
		}

		return flattenObject(
			mergeObject(
				formData.object,
				updateData
			)
		);
	}
	getActorProp(key) {
		// Split the string into individual parts
		var fields = key.split(".");

		let prop = this.actor;
		for (let field of fields) {
			if(!(field in prop)) {
				return null;
			}
			prop = prop[field];
		}
		return prop;
	}
	handleSpecial(key, value) {
		switch (key) {
			case "system.details.cr": {
				if (value.indexOf("/") > -1) {
					let cr = { "1/8": 0.125, "1/4": 0.25, "1/2": 0.5 }[value];
					return cr != undefined ? cr : value;
				}
				break;
			}
		}

		return value;
	}
	async addFeature(event) {
		let type = event.currentTarget.dataset.type == "spell" ? "spell" : "item";
		let item = (await this._onItemCreate(event))[0];

		let id = item.id;
		if (type == "item") this.openItemEditor(event, id);
		else this.openSpellEditor(event, id);
	}
	prepMenus() {
		this.menuTrees = {
			attributes: this.prepAttributeMenu(),
			features: this.prepFeaturesMenu(),
			skills: this.addMenu("skill-roller"),
			saves: this.addMenu("save-roller")
		};
	}
	/**
	 * @param {...*} args - Array of arguments
	 * @return {MenuTree}
	 * @memberof MonsterBlock5e
	 */
	addMenu(...args) {
		let menuTree = new MenuTree(this, ...args);
		if (!(this.menus)) this.menus = [];
		this.menus.push(menuTree);
		return menuTree;
	}
	/**
	* @return {MenuTree}
	* @memberof MonsterBlock5e
	*/
	prepFeaturesMenu() {
		let featMenu = this.addMenu("monster-features", `<i class="fa fa-plus"></i>`, undefined, undefined, ".main-section", "menu-active");

		featMenu.add(this.createFeatureAdder({ type: "feat" }, "MOBLOKS5E.AddFeat"));
		featMenu.add(this.createFeatureAdder({
			"type": "weapon",
			"activation.type": "action",
			"weapon-type": "natural",
			"action-type": "mwak",
			"target.value": "1",
			"range.value": "5",
			"range.units": "ft"
		}, "MOBLOKS5E.AddAttack"));
		featMenu.add(this.createFeatureAdder({ type: "feat", "activation.type": "action" }, "MOBLOKS5E.AddAct"));
		featMenu.add(this.createFeatureAdder({ type: "spell", "level": "0" }, "MOBLOKS5E.AddSpell"));
		featMenu.add(this.createFeatureAdder({ type: "loot" }, "MOBLOKS5E.AddInventory"));
		featMenu.add(this.createFeatureAdder({ type: "consumable" }, "MOBLOKS5E.AddConsumable"));

		if (window.QuickInsert) {
			featMenu.add(new MenuItem("trigger", {
				control: "quickInsert",
				icon: `<i class="fas fa-search"></i>`,
				label: game.i18n.localize("MOBLOKS5E.QuickInsert")
			}));
		}

		return featMenu;
	}
	createFeatureAdder(data, label) {
		return new MenuItem("trigger", {
			control: "addFeature",
			data: data,
			icon: `<i class="fa fa-plus"></i>`,
			label: game.i18n.localize(label)
		});
	}
	quickInsert() {
		QuickInsert.open({
			allowMultiple: true,
			restrictTypes: ["Item"],
			onSubmit: async (item) => {
				const theItem = await fromUuid(item.uuid);
				this.actor.createEmbeddedDocuments("Item", [theItem]);
			}
		});
	}

	/**
	 * @return {MenuTree}
	 * @memberof MonsterBlock5e
	 */
	prepAttributeMenu() {
		let attrMenu = this.addMenu("monster-attributes", `<i class="fa fa-edit"></i>`, undefined, undefined, ".monster-attributes2", "menu-active");

		attrMenu.add(this.prepareSavingThrowsMenu(attrMenu));
		attrMenu.add(this.prepSkillsMenu(attrMenu));
		attrMenu.add(this.prepDamageTypeMenu("dv", "DND5E.DamVuln", attrMenu));
		attrMenu.add(this.prepDamageTypeMenu("dr", "DND5E.DamRes", attrMenu));
		attrMenu.add(this.prepDamageTypeMenu("di", "DND5E.DamImm", attrMenu));
		attrMenu.add(this.prepConditionTypeMenu("ci", "DND5E.ConImm", attrMenu));
		attrMenu.add(this.prepLanguageMenu("languages", "DND5E.Languages", attrMenu));

		return attrMenu;
	}
	prepareSavingThrowsMenu(attrMenu) {
		let menu = this.addMenu("saves", game.i18n.localize("MOBLOKS5E.SavingThrowS"), attrMenu);

		Object.entries(this.actor.system.abilities).forEach(([ab, ability]) => {
			let flag = Boolean(ability.proficient);
			menu.add(new MenuItem("save-toggle", {
				name: CONFIG.DND5E.abilities[ab].label,
				flag, d: ab,
				target: `system.abilities.${ab}.proficient`,
				icon: flag ? '<i class="fas fa-check"></i>' : '<i class="far fa-circle"></i>'
			}, (m) => {
				m.flag = Boolean(this.actor.system.abilities[ab]?.proficient);
				m.icon = m.flag ? '<i class="fas fa-check"></i>' : '<i class="far fa-circle"></i>';
			}));
		});

		return menu;
	}
	prepSkillsMenu(attrMenu) {
		let menu = this.addMenu("skills", game.i18n.localize("MOBLOKS5E.SkillS"), attrMenu);

		Object.entries(this.actor.system.skills).forEach(([id, skill]) => {
			skill.abilityAbbr = game.i18n.localize(`MOBLOKS5E.Abbr${skill.ability}`);
			skill.icon = this._getProficiencyIcon(skill.value);
			skill.hover = CONFIG.DND5E.proficiencyLevels[skill.value];
			skill.label = CONFIG.DND5E.skills[id].label;
			menu.add(new MenuItem("skill", { id, skill }, (m, data) => {
				m.skill.value = data.system.skills[m.id].value,
				m.skill.icon = this._getProficiencyIcon(m.skill.value)
			}));
		});

		this._skillMenu = menu;
		return menu;
	}
	prepLanguageMenu(id, label, attrMenu) {
		let menu = this.addMenu("languages", game.i18n.localize(label), attrMenu);
		this.getTraitChecklist(id, menu, "system.traits.languages", "language-opt", CONFIG.DND5E.languages);
		return menu;
	}
	prepDamageTypeMenu(id, label, attrMenu) {
		let menu = this.addMenu(id, game.i18n.localize(label), attrMenu);
		// In dnd5e 2.4.x physical resistance is the three canonical damage types
		// plus the trait bypasses. This menu entry is UI sugar only: selecting it
		// is expanded to bludgeoning/piercing/slashing on submit and all three are
		// collapsed back into a combined phrase on display.
		const damageTypes = { ...CONFIG.DND5E.damageTypes };
		damageTypes.physical = game.i18n.localize("MOBLOKS5E.physical");
		this.getTraitChecklist(id, menu, `system.traits.${id}`, "damage-type", damageTypes);
		// Physical bypasses only make sense for resistances and immunities.
		if (id === "dr" || id === "di") {
			let bypassMenu = this.addMenu(`${id}-bypasses`, game.i18n.localize("DND5E.DamagePhysicalBypass"), menu);
			this.getBypassChecklist(id, bypassMenu, `system.traits.${id}`);
			menu.add(bypassMenu);
		}
		return menu;
	}
	prepConditionTypeMenu(id, label, attrMenu) {
		let menu = this.addMenu(id, game.i18n.localize(label), attrMenu);
		this.getTraitChecklist(id, menu, `system.traits.${id}`, "condition-type", CONFIG.DND5E.conditionTypes);
		return menu;
	}
	/**
	 * The physical weapon properties that can bypass damage resistance,
	 * falling back to a hard-coded list on systems that don't define them.
	 *
	 * @readonly
	 * @static
	 * @memberof MonsterBlock5e
	 */
	static get physicalWeaponProperties() {
		return CONFIG.DND5E.physicalWeaponProperties ?? {
			ada: "DND5E.WeaponPropertiesAda",
			mgc: "DND5E.WeaponPropertiesMgc",
			sil: "DND5E.WeaponPropertiesSil"
		};
	}
	/**
	 * Localizes the label for a physical weapon property, falling back
	 * to the raw key for non-standard (special) bypasses.
	 *
	 * @param {String} key
	 * @return {String}
	 * @memberof MonsterBlock5e
	 */
	getWeaponPropertyLabel(key) {
		const props = this.constructor.physicalWeaponProperties;
		if (!Object.prototype.hasOwnProperty.call(props, key)) return key;
		return game.i18n.localize(props[key]);
	}
	/**
	 * Prepares the display data for damage vulnerabilities, resistances and immunities.
	 * Non-physical damage types are resolved to their localized labels, while the
	 * physical damage types are combined with their bypasses into a single localized
	 * phrase (e.g. "non-magical physical"). Custom entries are kept as entered.
	 *
	 * @param {Object} data - The data object returned by this.getData()
	 * @memberof MonsterBlock5e
	 */
	prepDamageTraits(data) {
		const specialBypasses = this.actor.getFlag("monsterblock", "bypasses") ?? {};
		data.damageTraits = {};
		["dv", "dr", "di", "ci"].forEach(id => {
			const trait = data.actor.system.traits[id];
			// Known bypass keys first, then the module-owned free-text bypasses.
			const bypasses = mergeSpecialBypasses(trait?.bypasses, specialBypasses[id]);

			data.damageTraits[id] = summariseTrait({
				value: trait?.value,
				bypasses,
				custom: trait?.custom
			}, {
				localizeValue: value => this.getTraitLabel(value, id),
				localizeBypass: bypass => this.getWeaponPropertyLabel(bypass),
				physicalLabel: game.i18n.localize("MOBLOKS5E.physical"),
				nonBypass: bypass => game.i18n.format("MOBLOKS5E.NonBypass", { bypass })
			});
		});
	}
	/**
	 * Prepares the display data for the actor's languages, resolving the stored
	 * keys into their localized labels.
	 *
	 * @param {Object} data - The data object returned by this.getData()
	 * @memberof MonsterBlock5e
	 */
	prepLanguages(data) {
		const trait = data.actor.system.traits.languages;
		data.languages = {
			values: Array.from(trait?.value ?? []).map(v => this.getTraitLabel(v, "languages")),
			custom: splitCustom(trait?.custom)
		};
	}
	/**
	 * Resolves the localized label for a trait key, falling back to the raw key
	 * for anything the system doesn't know about.
	 *
	 * @param {String} key - The trait key stored on the actor.
	 * @param {String} trait - The trait id (e.g. "languages" or "dr").
	 * @return {String}
	 * @memberof MonsterBlock5e
	 */
	getTraitLabel(key, trait) {
		return dnd5e.documents?.Trait?.keyLabel?.(key, { trait }) ?? key;
	}
	/**
	 * Populates a damage menu with the physical bypass options.
	 *
	 * Free-text bypasses are stored in the module-owned
	 * `flags.monsterblock.bypasses.<trait>` flag so they render inside the
	 * physical phrase without polluting dnd5e's trait schema. The standard
	 * "Special" field remains available for arbitrary trait text.
	 *
	 * @param {String} id - The trait id ("dr" or "di")
	 * @param {MenuTree} menu - The parent menu
	 * @param {String} target - The data path of the trait
	 * @memberof MonsterBlock5e
	 */
	getBypassChecklist(id, menu, target) {
		Object.entries(this.constructor.physicalWeaponProperties).forEach(([d]) => {
			let flag = this.actor.system.traits[id].bypasses?.has(d);
			menu.add(new MenuItem("damage-bypass", {
				d,
				name: this.getWeaponPropertyLabel(d),
				flag,
				target: target + ".bypasses",
				icon: flag ? '<i class="fas fa-check"></i>' : '<i class="far fa-circle"></i>'
			}, (m) => {
				m.flag = this.actor.system.traits[id].bypasses?.has(d);
				m.icon = m.flag ? '<i class="fas fa-check"></i>' : '<i class="far fa-circle"></i>';
			}));
		});

		const flagTarget = `flags.monsterblock.bypasses.${id}`;
		const getValue = () => this.actor.getFlag("monsterblock", "bypasses")?.[id] ?? "";
		menu.add(new MenuItem("custom-val", {
			name: game.i18n.localize("MOBLOKS5E.BypassSpecial"),
			target: flagTarget,
			icon: "",
			value: getValue()
		}, (m) => {
			m.value = getValue();
		}));
	}
	/**
	 * Updates a checkbox-style menu item in the DOM, syncing both its state
	 * and the icon shown next to its label.
	 *
	 * @param {HTMLElement} node - The menu item element.
	 * @param {Boolean} state - The new checked state.
	 * @memberof MonsterBlock5e
	 */
	_setMenuToggleState(node, state) {
		node.dataset.flag = state;
		const icon = node.querySelector(".menu-item-icon");
		if (icon) icon.innerHTML = state ? '<i class="fas fa-check"></i>' : '<i class="far fa-circle"></i>';
	}
	/**
	 * Keeps the physical damage option and its bypasses linked in the DOM.
	 * Selecting a bypass also selects the three canonical physical damage
	 * types, while deselecting physical clears both them and its bypasses.
	 *
	 * @param {JQuery} html - The rendered sheet.
	 * @param {HTMLElement} el - The toggle that was just clicked.
	 * @param {Boolean} state - The new state of the clicked toggle.
	 * @memberof MonsterBlock5e
	 */
	_syncPhysicalBypasses(html, el, state) {
		if (el.dataset.damageType) {
			if (el.dataset.option !== "physical" || state) return;
			const trait = el.dataset.damageType;
			html.find(`[data-damage-bypass="${trait}.bypasses"]`).each((i, node) => this._setMenuToggleState(node, false));
			for (const type of PHYSICAL_TYPES) {
				html.find(`[data-damage-type="${trait}"][data-option="${type}"]`)
					.each((i, node) => this._setMenuToggleState(node, false));
			}
		}
		else if (el.dataset.damageBypass && state) {
			const trait = el.dataset.damageBypass.replace(/\.bypasses$/, "");
			// A bypass only makes sense with physical damage, so reflect the whole
			// physical selection in the DOM (the three canonical types plus the
			// synthetic "physical" shortcut entry).
			html.find(`[data-damage-type="${trait}"][data-option="physical"]`)
				.each((i, node) => this._setMenuToggleState(node, true));
			for (const type of PHYSICAL_TYPES) {
				html.find(`[data-damage-type="${trait}"][data-option="${type}"]`)
					.each((i, node) => this._setMenuToggleState(node, true));
			}
		}
	}
	/**
	 * This method creates MenuItems and populates the target menu for trait lists.
	 *
	 * @param {String} id - The id of the data attribute
	 * @param {MenuTree} menu - The parent menu
	 * @param {String} target - The data attribute target
	 * @param {String} itemType - The type of item
	 * @param {Object} traitList - The CONFIG.System.List of trait options.
	 * @memberof MonsterBlock5e
	 */
	getTraitChecklist(id, menu, target, itemType, traitList) {
		const isSelected = (key) => {
			const values = this.actor.system.traits[id].value;
			return itemType === "damage-type" && key === "physical"
				? expandPhysical(values).physical
				: values.has(key);
		};

		const addOptions = (options) => {
			Object.entries(options).forEach(([d, name]) => {
				if (typeof(name) === "string") {
					let flag = isSelected(d);
					menu.add(new MenuItem(itemType, {
						d, name, flag,
						target: target,
						icon: flag ? '<i class="fas fa-check"></i>' : '<i class="far fa-circle"></i>'
					}, (m) => {
						m.flag = isSelected(d);
						m.icon = m.flag ? '<i class="fas fa-check"></i>' : '<i class="far fa-circle"></i>';
					}));
				} else if (name?.children) {
					// Trait configuration entries can be nested groups (e.g. the
					// standard/exotic language groups and the primordial languages).
					addOptions(name.children);
				}
			});
		};

		addOptions(traitList);
		menu.add(new MenuItem("custom-val", {
			d: "custom",
			name: game.i18n.localize("DND5E.TraitSelectorSpecial"),
			target: target + ".custom",
			icon: "",
			value: this.actor.system.traits[id].custom
		}, (m) => {
				m.value = this.actor.system.traits[id].custom;
		}));
	}

	hasSaveProfs() {
		return Object.values(this.actor.system?.abilities)?.some(ability => ability.proficient);
	}
	hasSkills() {
		return Object.values(this.actor.system?.skills)?.some(skill => skill.value);
	}
	hasAtWillSpells() {	// Some normal casters also have a few spells that they can cast "At will"
		return this.actor.items.some((item) => {
			return item.system.preparation?.mode === "atwill";
		});
	}
	hasBonusActions() {
		return this.actor.items.some((item) => {
			return this.constructor.isBonusAction(item);
		});
	}
	hasReactions() {
		return this.actor.items.some((item) => {
			return this.constructor.isReaction(item)
		});
	}
	hasLair() {
		return this.actor.items.some((item) => {
			return this.constructor.isLairAction(item)
		});
	}
	hasLegendaryActions() {
		return this.actor.items.some((item) => {
			return this.constructor.isLegendaryAction(item)
		});
	}
	async openTokenizer() {
		if (window.Tokenizer) {
			window.Tokenizer.tokenizeActor(this.object);
		}
	}
	async resetDefaults() {
		const confirmed = await Dialog.confirm({
			title: game.i18n.localize("MOBLOKS5E.resetDefaults.confirmTitle"),
			content: `<p>${game.i18n.localize("MOBLOKS5E.resetDefaults.confirmContent")}</p>`,
			defaultYes: false
		});
		if (!confirmed) return;

		await this.setCurrentTheme(game.settings.get("monsterblock", "default-theme"));
		this.actor.update({"flags.monsterblock": this.defaultFlags});
	}
	static themes = {
		"default": { name: "MOBLOKS5E.DefaultThemeName", class: "default-theme" },
		"foundry": { name: "MOBLOKS5E.FoundryThemeName", class: "foundry-theme" },
		"srd":     { name: "MOBLOKS5E.SimpleThemeName", class: "srd-theme" },
		"dark":    { name: "MOBLOKS5E.DarkThemeName", class: "dark-theme" },
		"cool":    { name: "MOBLOKS5E.CoolThemeName", class: "cool-theme" },
		"hot":     { name: "MOBLOKS5E.HotThemeName", class: "hot-theme" },
		"system":  { name: "MOBLOKS5E.SystemThemeName", class: "system-theme" },
		"custom":  { name: "MOBLOKS5E.CustomThemeName", class: "" }
	}
	get themes() {
		if (this._themes) return this._themes;

		this._themes = { ...MonsterBlock5e.themes };
		this._themes.custom = { name: "MOBLOKS5E.CustomThemeName", class: this.flagManager.flags["custom-theme-class"] };
		return this._themes;
	}
	get currentTheme() {
		return this.flags["theme-choice"];
	}
	set currentTheme(t) {
		this.setCurrentTheme(t);
	}
	async setCurrentTheme(theme) {
		if (!(theme in this.themes)) return this.currentTheme;
		let oldTheme = this.themes[this.currentTheme];
		let newTheme = this.themes[theme];

		this.element.removeClass(oldTheme.class);
		this.element.addClass(newTheme.class);

		let classes = this.options.classes;
		classes[classes.indexOf(oldTheme.class)] = newTheme.class;

		return await Flags.setFlag(this.flagManager, "theme-choice", theme);
	}

	async pickTheme(event) {
		let value = event.currentTarget.dataset.value;

		if (value == "custom") {
			await this.setCurrentTheme("default");
			const className = event.currentTarget.nextElementSibling.value;
			this.themes.custom.class = className;
			await Flags.setFlag(this.flagManager, "custom-theme-class", className);
		}

		this.setCurrentTheme(value);
	}
	async setFontSize(event) {
		const value = parseFloat(event.currentTarget.nextElementSibling.value);

		if (isNaN(value)) {
			ui.notifications.error(game.i18n.localize("MOBLOKS5E.font-size.NaN-error"));
			throw new Error(game.i18n.localize("MOBLOKS5E.font-size.NaN-error"));
		}

		await Flags.setFlag(this.flagManager, "font-size", value)
	}

	_prepareItems(data) {
		return new ItemPrep(this, data);
	}
	getPassivePerception() {
		return game.i18n.format("MOBLOKS5E.PassivePerception", {
			pp: this.actor.system.skills.prc.passive
		});
	}
	prepAbilities(data) {
		// `data.abilities` is a clone created by the dnd5e sheet's getData(),
		// so abbreviating here doesn't mutate the actor's data model.
		Object.entries(data.abilities ?? {}).forEach(
			([id, ability]) => ability.abbr = game.i18n.localize("MOBLOKS5E.Abbr" + id)
		)
	}
	/**
	 * @typedef moveData
	 * A set of data about a movement speed
	 * used to generate the text to display on the sheet.
	 *
	 * @property {string} name - The name of the movement type
	 * @property {Boolean} showLabel - True if the label should be shown, otherwise the label is hidden.
	 * @property {string} label - The label for this movement speed, should not be capitalized
	 * @property {number|string} value - The speed, if zero this is set to an empty string so that nothing is displayed
	 * @property {string} unit - The unit these measurements are in, typically an abbreviation ending in a character like a period
	 * @property {string} key - The data-field-key, the dot syntax idnetifier for the data this field mutates
	 */
	/**
	 * Prepares a new `movement` property on data
	 * containing information needed to format the
	 * various movements speeds on the sheet.
	 *
	 * @param {object} data - The data object returned by this.getData() for the template.
	 * @memberof MonsterBlock5e
	 */
	prepMovement(data) {
		// Walk is the primary speed, so keep it first regardless of config order.
		const movementKeys = ["walk", ...Object.keys(CONFIG.DND5E.movementTypes ?? {})
			.filter(move => move !== "walk")];
		/** @type moveData[] */
		const movement = [];

		for (let move of movementKeys) {
			const speed = data.system.attributes.movement[move];

			let moveName = move;
			const moveNameCaps = moveName.replace(moveName[0], moveName[0].toUpperCase());

			movement.push({
				name: move,
				fly: move == "fly",
				showLabel: move != "walk",
				label: game.i18n.localize(`DND5E.Movement${moveNameCaps}`).toLowerCase(),
				value: speed > 0 ? speed : move != "walk" ? "" : "0",
				unit: (data.system.attributes.movement.units || "ft") + game.i18n.localize("MOBLOKS5E.SpeedUnitAbbrEnd"),
				key: `system.attributes.movement.${move}`
			});
		}

		data.movement = movement;
	}
	/**
	 * Prepares a new `initiative` property on data
	 * containing information needed to format the
	 * various initiative proficiency icon on the sheet.
	 *
	 * @memberof MonsterBlock5e
	 */
	prepInitiative() {
		if (!this.actor.isOwner || this.actor.compendium) return;

		const initProfMult = this.actor.getFlag("monsterblock", "initProfMult");
		const current = this.actor.system.attributes.init?.bonus;
		const initBonus = planInitiativeBonus(initProfMult, this.actor.system.attributes.prof, current);

		// The flag is the source of truth: while it is absent the actor is
		// untouched and must never be written to. While it is present (including
		// an explicit 0) this module owns `system.attributes.init.bonus`, so
		// manual values are replaced by design.
		if (initBonus === null) return;

		this.actor.update({ "system.attributes.init.bonus": initBonus })
			.catch(err => console.error("Monster Blocks: failed to set initiative bonus", err));
	}

	/**
	 * The actor-level bonus keys that back each editable spellcasting override.
	 *
	 * When a spell stat override is set, the module writes to these persisted
	 * dnd5e fields so that the effective value (and any rolls using it) match
	 * the pinned number.
	 *
	 * @type {Object<string, string[]>}
	 * @readonly
	 * @static
	 * @memberof MonsterBlock5e
	 */
	static get spellStatBonuses() {
		return {
			"flags.monsterblock.spell-save-dc"     : ["system.bonuses.spell.dc"],
			"flags.monsterblock.spell-attack-bonus": [
				"system.bonuses.msak.attack",
				"system.bonuses.rsak.attack"
			]
		};
	}

	/**
	 * Computes the `system.bonuses.*` values that pin a spell stat override to
	 * its manually entered number.
	 *
	 * dnd5e derives its spell stats from `system.bonuses.*`, so a pinned value
	 * is stored as the bonus needed to reach it, rather than as the number
	 * itself. This keeps the override valid across later changes to the casting
	 * ability, proficiency, or caster level. The returned object is a partial
	 * `system` update that can be merged into the same `actor.update()` that
	 * stores the override, avoiding a second re-render.
	 *
	 * @param {string} key - An override key (a key of `spellStatBonuses`).
	 * @param {number|string} override - The entered value; blank clears the pin.
	 * @returns {Object<string, string>} A partial `system` update.
	 * @memberof MonsterBlock5e
	 */
	spellStatBonusUpdate(key, override) {
		const system = this.actor.system;
		const bonusKeys = this.constructor.spellStatBonuses[key] ?? [];

		// Clearing the override resets the fields it pinned.
		const updates = {};
		for (const bonusKey of bonusKeys) updates[bonusKey] = "";

		if (!isSet(override)) return updates;

		const value = Number(override);
		if (!Number.isFinite(value)) return updates;

		// dnd5e resolves an unset (or invalid) spellcasting ability as
		// Intelligence when determining spell attacks.
		const spellcasting = system.attributes.spellcasting || "int";
		const abilityMod = system.abilities[spellcasting]?.mod ?? 0;

		if (key === "flags.monsterblock.spell-save-dc") {
			updates["system.bonuses.spell.dc"] = String(value - (8 + abilityMod + system.attributes.prof));
		}
		else {
			const needed = String(value - (abilityMod + system.attributes.prof));
			for (const bonusKey of bonusKeys) updates[bonusKey] = needed;
		}

		return updates;
	}

	/**
	 * Pins the actor's spell save DC and spell attack bonus to the
	 * values manually set on the sheet, if any.
	 *
	 * The values themselves live in hidden actor flags. dnd5e calculates
	 * its spell stats from `system.bonuses.*`, so to make a pinned value
	 * stick across changes to the casting ability, proficiency, or level
	 * the needed bonus is (re)computed here rather than stored as a delta.
	 *
	 * @memberof MonsterBlock5e
	 */
	prepSpellStats() {
		if (!this.actor.isOwner || this.actor.compendium) return;

		const updates = {};

		for (const key of Object.keys(this.constructor.spellStatBonuses)) {
			if (!isSet(this.flags[key])) continue;

			for (const [bonusKey, needed] of Object.entries(this.spellStatBonusUpdate(key, this.flags[key]))) {
				if (String(getProperty(this.actor, bonusKey) ?? "") !== needed) updates[bonusKey] = needed;
			}
		}

		if (Object.keys(updates).length) {
			// Fire-and-forget: the update is idempotent (only applied while the
			// stored value differs), so the triggered re-render converges.
			this.actor.update(updates).catch(err => console.error("Monster Blocks: failed to pin spell stats", err));
		}
	}

	/**
	 * @typedef senseData
	 * A set of data about a sense
	 * used to generate the text to display on the sheet.
	 *
	 * @property {string} name - The name of the sense type
	 * @property {string} label - The label for this sense, should not be capitalized
	 * @property {number|string} value - The sense, if zero this is set to an empty string so that nothing is displayed
	 * @property {string} unit - The unit these measurements are in, typically an abbreviation ending in a character like a period
	 * @property {string} key - The data-field-key, the dot syntax idnetifier for the data this field mutates
	 */
	/**
	 * Prepares a new `senses` property on data
	 * containing information needed to format the
	 * various senses speeds on the sheet.
	 *
	 * @param {object} data - The data object returned by this.getData() for the template.
	 * @memberof MonsterBlock5e
	 */
	prepSenses(data) {
		// Source the sense list from the system config, with the module-only
		// `special` free-text entry appended last.
		const senseTypes = [...new Set([...Object.keys(CONFIG.DND5E.senses ?? {}), "special"])];
		/** @type senseData[] */
		const senses = [];

		for (let sense of senseTypes) {
			const range = data.system.attributes.senses[sense];

			let senseName = sense;
			const senseNameCaps = senseName.replace(senseName[0], senseName[0].toUpperCase());

			senses.push({
				name: sense,
				label: game.i18n.localize(`DND5E.Sense${senseNameCaps}`).toLowerCase(),
				value: sense == "special" ? range : range > 0 ? range : "",
				unit: (data.system.attributes.senses.units || "ft") + game.i18n.localize("MOBLOKS5E.SpeedUnitAbbrEnd"),
				key: `system.attributes.senses.${sense}`
			});
		}

		const special = senses.pop();
		data.senses = senses;
		data.specialSenses = {
			passivePerception: this.getPassivePerception(),
			special
		}
	}

	async switchToDefault() {
		const config = CONFIG[this.object.documentName];
		const type = this.object.type;
		const classes = Object.values(config.sheetClasses[type]);
		let defcls = classes.find(c => c.default).id;

		// When Monster Blocks *is* the default, use the system default instead.
		if (defcls == "dnd5e.MonsterBlock5e") defcls = "dnd5e.ActorSheet5eNPC";

		return await this.constructor.switchSheetTo(defcls, this);
	}
	static async switchSheetTo(sheetClass, that) {
		const sheet = that.object.sheet;
		await sheet.close();
		that.object._sheet = null;
		delete that.object.apps[sheet.appId];

		await that.object.setFlag("core", "sheetClass", sheetClass);

		return that.object.sheet.render(true)
	}

	getSwitches(data) {
		return Object.fromEntries(
			Object.entries(data.allFlags).map(([,f]) => [f.name, {
					enable: game.i18n.localize(`MOBLOKS5E.${f.name}.enable`),
					disable: game.i18n.localize(`MOBLOKS5E.${f.name}.disable`)
			}])
		);
	}

	static async getQuickInserts() {
		if (game.modules.get("quick-insert")?.active) {
			let { CharacterSheetContext, dnd5eFilters } = await import("../../../quick-insert/quick-insert.js");
			Object.assign(this, { CharacterSheetContext, dnd5eFilters });
		}
		else {
			this.CharacterSheetContext = false;
		}
	}
	async activateListeners(html) {	// We need listeners to provide interaction.
		this.setWindowClasses(html);
		this.applyFontSize(html);

		html.find(".collapse-switch").click((event) => {
			event.preventDefault();

			const section = event.currentTarget.dataset.section;
			const collapsed = this.flagManager.flags.collapsed;

			collapsed[section] = !collapsed[section];

			this.flags.collapsed = collapsed;
		});
		html.find(".switch").click((event) => {							// Switches are the primary way that settings are applied per-actor.
			event.preventDefault();
			let control = event.currentTarget.dataset.control;			// A data attribute is used on an element with the class .switch, and it contains the name of the switch to toggle.

			let state = !this.flagManager.flags[control];	            // Get the current setting of this flag, and reverse it.
			if (debug.enabled) console.debug(`Monster Block | %cSwitching: ${control} to: ${state}`, "color: orange")

			this.flagManager.flags[control] = state;                    // Set the flag to the new state.
		});
		html.find(".trigger").click((event) => {
			event.preventDefault();
			let control = event.currentTarget.dataset.control;

			this[control](event);
		});
		html.find(".switch-input").keydown((event) => {
			if (event.key !== "Enter") return;
			event.preventDefault();
			let target = event.currentTarget;
			let anchor = target.previousElementSibling;
			event.currentTarget = anchor;

			this[anchor.dataset.control](event);
		});
		html.find(".profile-image").click((event) => {
			event.preventDefault();

			new ImagePopout(event.target.currentSrc, {
				title: this.actor.name,
				shareable: true,
				uuid: this.actor.uuid
			}).render(true);
		});

		html.find("[data-roll-formula]").click(async (event) => {			// Universal way to add an element that provides a roll, just add the data attribute "data-roll-formula" with a formula in it, and this applies.
			event.preventDefault();									// This handler makes "quick rolls" possible, it just takes some data stored on the HTML element, and rolls dice directly.
			event.stopPropagation();

			const el = event.currentTarget;
			const formula = el.dataset.rollFormula;
			const target = el.dataset.rollTarget;
			const success = el.dataset.rollSuccess;
			const failure = el.dataset.rollFailure;
			const handler = el.dataset.rollHandler;
			const itemId = el.dataset.itemId;
			let flavor = el.dataset.rollFlavor;	// Optionally, you can include data-roll-flavor to add text to the message.

			let roll;
			try {
				roll = new Roll(formula);
				await roll.roll({ async: true });
			}
			catch (e) {
				console.error(e);
				ui.notifications.error(e);
				roll = new Roll("0");
				await roll.roll({ async: true });
			}

			if (target) {
				let s = roll.total >= parseInt(target, 10);
				if (handler) this[handler](s, event, itemId);

				flavor += `<span style="font-weight: bold; color: ${s ? "green" : "red"};">${s ? success : failure}</span>`;
			}

			roll.toMessage({					// Creates a new Roll, rolls it, and sends the result as a message
				flavor: flavor,										// Including the text as defined
				speaker: ChatMessage.getSpeaker({actor: this.actor})// And setting the speaker to the actor this sheet represents
			});
		});

		// Special Roll Handlers
		html.find(".ability").click(async (event) => {
			event.preventDefault();
			let ability = event.currentTarget.dataset.ability;

			if (window.BetterRolls) window.BetterRolls.rollCheck(this.actor, ability, { event });
			else this.actor.rollAbilityTest(ability, {event: event});
		});
		html.find(".saving-throw").click(async (event) => {
			event.preventDefault();
			let ability = event.currentTarget.dataset.ability;

			if (window.BetterRolls) window.BetterRolls.rollSave(this.actor, ability, { event });
			else this.actor.rollAbilitySave(ability, {event: event});
		});
		html.find(".skill").click(async (event) => {
			event.preventDefault();
			let skill = event.currentTarget.dataset.skill;
			if (window.BetterRolls) window.BetterRolls.rollSkill(this.actor, skill, { event });
			else this.actor.rollSkill(skill, {event: event});
		});

		// Recharge indicator toggle handler.
		html.find(".recharge-indicator").click(async (event) => {
			event.preventDefault();
			event.stopPropagation();
			const el = event.currentTarget;
			const itemId = el.dataset.itemId;
			const item = this.actor.items.get(itemId);
			if (!item?.system?.recharge) return;

			const currentCharged = Boolean(item.system.recharge.charged);
			await item.update({ "system.recharge.charged": !currentCharged });
		});

		// Item and spell "roll" handlers. Really just pops their chat card into chat, allowing for rolling from there.
		html.find(".item-name, .spell").click(async (event) => {
			event.preventDefault();
			event.stopPropagation();
			let id = event.currentTarget.dataset.itemId;
			const item = this.actor.items.get(id);
			if (window.BetterRolls) {
				const preset = event.altKey ? 1 : 0;
				window.BetterRolls.rollItem(item, { event, preset }).toMessage();
			}
			else return item.use(); // Conveniently, items have all this logic built in already.
		});

		// uses the built in attack roll from the item
		html.find(".item-attackRoll").click(async (event) => {
			event.preventDefault();
			document.getSelection().removeAllRanges();

			const item = this.actor.items.get(event.currentTarget.dataset.itemId);

			item.rollAttack({event});
		});

		// uses the built in damage roll from the item
		html.find(".item-damageRoll").click(async (event) => {
			event.preventDefault();
			document.getSelection().removeAllRanges();

			const versatile = event.currentTarget.dataset.versatile;
			const item = this.actor.items.get(event.currentTarget.dataset.itemId);

			item.rollDamage({event, versatile});
		})

		// Item editing handlers. Allows right clicking on the description of any item (features, action, etc.) to open its own sheet to edit.
		html.find(".item").contextmenu(this.openItemEditor.bind(this));
		html.find(".spell").contextmenu(this.openSpellEditor.bind(this));

		html.find(".select-field").click((event) => {
			let control = event.currentTarget;
			let selection = event.target;
			let value = selection.dataset.selectionValue;
			if (!value) return false;
			let label = control.querySelector(".select-label");

			label.innerText = selection.innerText;
			control.dataset.selectedValue = value;

			this._onChangeInput(event);
		});
		html.find("[contenteditable=true]").click((event) => {
			event.stopPropagation();
		})
		html.find("[contenteditable=true]").keydown((event) => {
			//let el = event.currentTarget;

			switch (event.key) {
				case "Enter": {
					event.preventDefault();
					this._onChangeInput(event);
					break;
				}
			}
		});
		html.find(".toggle-button").click((event) => {
			const el = event.currentTarget;
			el.dataset.toggleValue = el.dataset.toggleValue != "true";
			this._onChangeInput(event);
		})
		html.find("[data-save-toggle], [data-damage-type], [data-damage-bypass], [data-condition-type], [data-language-opt]").click((event) => {
			let el = event.currentTarget;
			let state = (el.dataset.flag == "true");
			el.dataset.flag = !state;
			let updateData;

			this._syncPhysicalBypasses(html, el, !state);

			if (el.dataset.saveToggle) {
				updateData = { [el.dataset.saveToggle]: !state ? 1 : 0 };
			}
			else updateData = this.getTogglesData(html);

			this._onSubmit(event, { updateData });
		});
		html.find(".custom-trait input").blur(this.onCustomTraitChange.bind(this));
		html.find(".custom-trait input").keydown((event) => {
			if (event.key == "Enter") this.onCustomTraitChange(event);
		});


		html.find("[contenteditable=true]").focusin(this._onFocusEditable.bind(this));

		html.find("[contenteditable=true]").focusout(this._onUnfocusEditable.bind(this));
		html.find(".trait-selector").contextmenu(this._onTraitSelector.bind(this));
		html.find(".trait-selector-add").click(this._onTraitSelector.bind(this));
		html.find("[data-skill-id]").contextmenu(this._onCycleSkillProficiency.bind(this));
		html.find("[data-skill-id]").click(this._onCycleSkillProficiency.bind(this));
		html.find(".init-icon").click(this._onCycleInitProficiency.bind(this));

		html.find(".initiative").click(async (event) => {
			event.preventDefault();
			this.actor.rollInitiative({ createCombatants: true });
		});

		this.menus.forEach(m => m.attachHandler());

		html.find(".menu").click(e => e.stopPropagation());
		html.click(() => {
			Object.values(this.menuTrees).forEach(m => m.close());
		});

		html.find(".delete-item").click((event) => {
			event.preventDefault();
			event.stopPropagation();
			const el = event.currentTarget;
			this.actor.deleteEmbeddedDocuments("Item", [el.dataset.itemId]);
		});

		this._dragDrop.forEach(d => d.bind(html[0]));

		if (this.isEditable && this.flags.editing) {
			// Detect and activate TinyMCE rich text editors
			html.find(".editor-content[data-edit]").each((i, div) => this._activateEditor(div));
			html.find("img[data-edit]").contextmenu(ev => this._onEditImage(ev));
			html.find("token.img[data-edit]").contextmenu(ev => this._onEditImage(ev));
		}

		if (!this.lastSelection) this.lastSelection = {};
		const key    = this.lastSelection.key    ? `[data-field-key="${this.lastSelection.key}"]` : "";
		const entity = this.lastSelection.entity ? `[data-entity="${this.lastSelection.entity}"]` : "";
		if (key) this.selectElement(html.find(`${key}${entity}`)[0]);

		html.find(".editor-content img").click((event) => {
			event.preventDefault();
			let imgSource = event.target.src;
			new ImagePopout(imgSource, {
				title: this.actor.name,
				shareable: true,
				uuid: this.actor.uuid
			}).render(true);
		});

		html.find(".item").click(this.toggleExpanded.bind(this));

		// Configure Special Flags
		html.find(".config-button").click(this._onConfigMenu.bind(this));

		// Rest bindings
		html.find(".short-rest").click(this._onShortRest.bind(this));
		html.find(".long-rest").click(this._onLongRest.bind(this));

		// Roll Hit Points Formula
		html.find(".roll-hit-points").click(this._onConfigMenu.bind(this));
	}

	toggleExpanded(event) {
		if (!this.flags["compact-feats"]) return;

		const element = event.currentTarget;
		const name = element.querySelector(".item-name");
		const id = name.dataset.itemId;

		const item = this.actor.items.get(id);
		const expanded = item.getFlag("monsterblock", "expanded");

		item.setFlag("monsterblock", "expanded", !expanded);
	}

	setWindowClasses(html) {
		const outer = html.parents(".monsterblock");

		const miniBlockFlags = [
		//	"mini-block",
			"compact-window",
			"compact-layout",
			"compact-feats"
		];

		miniBlockFlags.forEach(flag => {
			if (this.flags[flag]) outer.addClass(flag);
			else outer.removeClass(flag);
		});
	}
	applyFontSize(html) {
		const outer = html.parents(".monsterblock");
		const size = this.flags["font-size"] || parseFloat(window.getComputedStyle(document.body).fontSize);
		outer.css("font-size", `${size}px`);
	}
	selectInput(event) {
		let el = event.currentTarget;
		this.selectElement(el);
		this.lastSelection.key = el.dataset.fieldKey;
		this.lastSelection.entity = el.dataset.entity;
	}
	selectElement(el) {
		if (!el || !el.firstChild) return;
		let selection = window.getSelection();
		selection.removeAllRanges();
		let range = document.createRange();
		range.selectNode(el.firstChild);
		selection.addRange(range);
	}

	openItemEditor(event, d) {
		event.preventDefault();
		event.stopPropagation();
		let id = d ?? event.currentTarget.querySelector(".item-name").dataset.itemId;
		const item = this.actor.items.get(id);
		item.sheet.render(true);
	}

	openSpellEditor(event, d) {
		event.preventDefault();
		event.stopPropagation();
		let id = d ?? event.currentTarget.dataset.itemId;
		const item = this.actor.items.get(id);
		item.sheet.render(true);
	}

	onCustomTraitChange(event) {
		let input = event.currentTarget;
		let target = input.name
		let value = input.value;

		this._onSubmit(event, { updateData: { [target]: value } })
	}
	getTogglesData(html) {
		let data = {};

		const selectedOptions = (elements) => [...elements]
			.filter(element => element.dataset.flag == "true")
			.map(element => element.dataset.option);

		["dv", "dr", "di"].forEach(dg => {
			const damageTypes = html.find(`[data-damage-type="system.traits.${dg}"]`);
			// The "physical" option is UI sugar: persist the canonical types so
			// nothing downstream ever sees the synthetic value.
			data[`system.traits.${dg}.value`] = expandSelectedDamageTypes(selectedOptions(damageTypes));

			// Physical bypasses only apply to resistances and immunities.
			if (dg === "dr" || dg === "di") {
				const knownKeys = Object.keys(this.constructor.physicalWeaponProperties);
				const bypasses = selectedOptions(html.find(`[data-damage-bypass="system.traits.${dg}.bypasses"]`));
				// Only known weapon-property keys are valid; free text lives in
				// the module-owned flags.monsterblock.bypasses.<trait> flag.
				data[`system.traits.${dg}.bypasses`] = sanitiseBypasses(bypasses, knownKeys);

				// Preserve legacy free-text bypasses when they are still in the
				// trait data by moving them into the module flag during the save.
				const stored = Array.from(this.actor.system.traits[dg]?.bypasses ?? []);
				const legacySpecials = stored.filter(bypass => !knownKeys.includes(bypass));
				if (legacySpecials.length) {
					const input = html.find(`[name="flags.monsterblock.bypasses.${dg}"]`);
					const current = input.length
						? input.val()
						: this.actor.getFlag("monsterblock", "bypasses")?.[dg];
					data[`flags.monsterblock.bypasses.${dg}`] =
						mergeSpecialBypasses(current, legacySpecials).join("; ");
				}
			}
		});

		const traitReducer = (acc, n) => {
			if (n.dataset.flag == "true") acc.push(n.dataset.option);
			return acc;
		}

		data["system.traits.languages.value"] =
		[...html.find(`[data-language-opt]`)].reduce(traitReducer, []);

		data["system.traits.ci.value"] =
		[...html.find(`[data-condition-type]`)].reduce(traitReducer, []);

		return data;
	}
	_onFocusEditable(event) {
		this.lastValue = event.currentTarget.innerText;
		this.selectInput(event);
	}
	_onUnfocusEditable(event) {
		if (event.currentTarget.innerText == this.lastValue) return;
		this._onChangeInput(event);
		// Keep lastValue in sync with the value actually stored, otherwise the
		// focusout fired when the sheet re-renders would treat the field as
		// changed again and re-submit in a loop.
		this.lastValue = event.currentTarget.innerText;
	}
	/**
	 * This method is used as an event handler when an input is changed, updated, or submitted.
	 * The input value is passed to Input Expressions for numbers, Roll for roll formulas.
	 * If the input is attached to an item, it updates that item.
	 *
	 * @param {Event} event - The triggering event.
	 * @return {null}
	 * @memberof MonsterBlock5e
	 */
	_onChangeInput(event) {
		const input = event.currentTarget;

		input.innerText = input.innerText.replace(/\s+/gm, " ");	// Strip excess whitespace
		let value = input.dataset.selectedValue ? input.dataset.selectedValue : input.innerText;	// .innerText will not include any HTML tags

		const entity = input.dataset.entity ?
			this.actor.getEmbeddedDocument("Item", input.dataset.entity) :
			this.actor;
		const key = input.dataset.fieldKey ? input.dataset.fieldKey : input.dataset.selectKey;
		const dtype = input.dataset.dtype;

		switch (dtype) {
			case "Number":
				// An emptied contenteditable can collapse to whitespace rather
				// than an empty string, so treat whitespace-only as cleared.
				if (value.trim() != "") value = this.handleNumberChange(entity, key, input, event);
				else value = "";
				break;
			case "Roll": {
				try {
					value ? new Roll(value).roll() : null;
				}
				catch (e) {
					console.error(e);
					ui.notifications.error(e);
					input.innerText = getProperty(entity, key);
					return; // Abort: never persist an invalid formula
				}
				break;
			}
		}

		if (input.dataset.entity) {
			this.actor.updateEmbeddedDocuments("Item", [{
				_id: input.dataset.entity,
				[key]: value
			}]).then(()=> { super._onChangeInput(event); });
			return;
		} else {
			const update = { [key]: value };

			// Pin or clear the dnd5e bonus in the *same* update that stores the
			// override. Doing it here (rather than letting prepSpellStats() do it
			// on the next getData) means editing a spell stat only causes a
			// single re-render, just like every other field.
			if (this.constructor.spellStatBonuses[key]) {
				Object.assign(update, this.spellStatBonusUpdate(key, value));
			}

			this.actor.update(update).then(()=> { super._onChangeInput(event); });
		}
	}

	/**
	 * Evaluate numeric input, handling expressions using Input Expressions
	 *
	 * @param {Entity} entity - The entity (Actor, Item) for the sheet.
	 * @param {string} key - Data key for the value
	 * @param {JQuery} input - The input element
	 * @param {Event} event - The triggering event
	 * @memberof MonsterBlock5e
	 */
	handleNumberChange(entity, key, input, event) {
		const current = getProperty(entity, key);

		if (window.math?.roll)
			return inputExpression(new ContentEditableAdapter(input), current, {
				event, entity,
				data: this.templateData,
				actor: this.object
			});
		else {
			input.innerText = current;
			const msg = "Input Expressions for Monster Blocks appears to be missing or has failed to initialize.";
			ui.notifications.error(msg);
			throw Error(msg);
		}
	}

	_onConfigMenu(event) {
		event.stopPropagation();
		return super._onConfigMenu(event);
	}

	_onTraitSelector(event) {
		event.preventDefault();
		const a = event.currentTarget;
		const label = $(a).find(".attribute-name");
		const options = {
			name: a.dataset.target,
			title: label.innerText,
			choices: CONFIG.DND5E[a.dataset.options]
		};
		new dnd5e.applications.TraitSelector(this.actor, options).render(true)
	}
	_onCycleSkillProficiency(event) {
		event.preventDefault();
		let elem = event.currentTarget;
		let value = elem.dataset.skillValue;

		// Get the current level and the array of levels
		const level = parseFloat(value);
		const levels = [0, 1, 0.5, 2];
		let idx = levels.indexOf(level);

		// Toggle next level - forward on click, backwards on right
		if (event.type === "click") {
			elem.dataset.skillValue = levels[(idx === levels.length - 1) ? 0 : idx + 1];
		} else if (event.type === "contextmenu") {
			elem.dataset.skillValue = levels[(idx === 0) ? levels.length - 1 : idx - 1];
		}

		// Update the field value and save the form
		this._onSubmit(event);
	}
	_onCycleInitProficiency(event) {
		event.preventDefault();
		let elem = event.currentTarget;
		let value = elem.dataset.skillValue;

		// Get the current level and the array of levels
		const level = parseFloat(value);
		const levels = [0, 1, 0.5, 2];
		let idx = levels.indexOf(level);

		// Toggle next level - forward on click, backwards on right
		elem.dataset.skillValue = levels[(idx === levels.length - 1) ? 0 : idx + 1];
		Flags.setFlag(this.flagManager, "initProfMult", elem.dataset.skillValue);

		// Update the field value and save the form
		this._onSubmit(event);
	}

   /**
   * Take a short rest, calling the relevant function on the Actor instance.
   * @param {Event} event             The triggering click event.
   * @returns {Promise<RestResult>}  Result of the rest action.
   * @private
   */
	async _onShortRest(event) {
		event.preventDefault();
		await this._onSubmit(event);
		return this.actor.shortRest();
	}

	/* -------------------------------------------- */

	/**
	 * Take a long rest, calling the relevant function on the Actor instance.
	 * @param {Event} event             The triggering click event.
	 * @returns {Promise<RestResult>}  Result of the rest action.
	 * @private
	 */
	async _onLongRest(event) {
		event.preventDefault();
		await this._onSubmit(event);
		return this.actor.longRest();
	}

	/**
	 * Closes the sheet.
	 *
	 * This override adds clearing of some temporary properties
	 * to avoid potential errors.
	 *
	 * @override
	 * @param {object} args
	 * @return {Promise}
	 * @memberof MonsterBlock5e
	 */
	async close(...args) {
		this.lastValue = undefined;
		this.lastSelection = {};
		return super.close(...args);
	}

	async maximize() {
		await super.maximize();
		await this.render(true);
	}

	/**
	 *
	 *
	 * @param {boolean} success - Whether or not the roll was a success.
	 * @param {Event} event - The event object associated with this roll.
	 * @param {string} [itemId] - The item id captured before the roll's await.
	 * @memberof MonsterBlock5e
	 */
	async setCharged(success, event, itemId) {
		const targetId = itemId ?? event?.currentTarget?.dataset.itemId;
		await this.actor.updateEmbeddedDocuments("Item", [{
			_id: targetId,
			"system.recharge.charged": success
		}]);

		if (event?.currentTarget) super._onChangeInput(event);
	}

	static isMultiAttack(item) {	// Checks if the item is the multiattack action.
		let name = item.name.toLowerCase().replace(/\s+/g, "");	// Convert the name of the item to all lower case, and remove whitespace.
		return getTranslationArray("MOBLOKS5E.MultiattackLocators").some(loc => name.includes(loc));
	}

	static isLegendaryResistance(item) {
		return item.system?.consume?.target === "resources.legres.value";
	}

	// Item purpose checks
	static isLegendaryAction(item) {
		return item.system?.activation?.type === "legendary";
	}

	static isLairAction(item) {
		return item.system?.activation?.type === "lair";
	}

	static isAction(item) {
		return item.system?.activation?.type && item.system?.activation.type != "none";
	}

	static isBonusAction(item) {
		return item.system?.activation?.type === "bonus";
	}

	static isReaction(item) {
		return item.system?.activation?.type === "reaction";
	}


	static formatNumberCommas(number) {
		if (number == null) return "";
		return number.toString().replace(/\B(?<!\.\d*)(?=(\d{3})+(?!\d))/g, ",");	// https://stackoverflow.com/questions/2901102/how-to-print-a-number-with-commas-as-thousands-separators-in-javascript
	}
	static averageRoll(formula, mods) {
		if (!formula) return 0;
		try {
			const rollMin = new Roll(formula, mods);
			const rollMax = rollMin.clone();
			return Math.floor((		// The maximum roll plus the minimum roll, divided by two, rounded down.
				rollMax.evaluate({ maximize: true, async: false }).total +
				rollMin.evaluate({ minimize: true, async: false }).total
			) / 2);
		}
		catch (e) {
			console.error(e);
			ui.notifications.error(e);
			return 0;
		}
	}
	static handlebarsHelpers = {
		"moblok-hascontents": (obj) => { // Check if a collection is empty.
			return (obj?.size ?? obj?.length ?? 0) > 0;
		},
		"moblok-split-clang": (obj) => { // Split a semi-colon separated custom trait list.
			return (obj ?? "").split(";").map(s => s.trim()).filter(s => s);
		},
		"moblok-enrichhtml": (str, owner, flags) => { // Formats any text to include proper inline rolls and links.
			return TextEditor.enrichHTML(str || "", { secrets: (owner && !flags["hidden-secrets"]), async: false });
		},
		"expand-skill": (id) => { // Formats any text to include proper inline rolls and links.
			return CONFIG.DND5E.skills[id].label;
		},
		"expand-abl": (id) => { // Formats any text to include proper inline rolls and links.
			return CONFIG.DND5E.abilities[id].label;
		},
		"prof-icon": (profMult) => {
			let iconClass = "fa-circle";
			if(profMult == 0.5) {
				iconClass = "fa-adjust";
			} else if (profMult == 1) {
				iconClass = "fa-check";
			} else if (profMult == 2) {
				iconClass = "fa-check-double";
			}
			return iconClass;
		}
	};

	static async preLoadTemplates() {
		return loadTemplates([
			// Shared Partials
			"modules/monsterblock/templates/dnd5e/switches.hbs",
			"modules/monsterblock/templates/dnd5e/parts/switch.hbs",
			"modules/monsterblock/templates/dnd5e/parts/trigger.hbs",

			// Actor Sheet Sections
			"modules/monsterblock/templates/dnd5e/bio.hbs",
			"modules/monsterblock/templates/dnd5e/header.hbs",
			"modules/monsterblock/templates/dnd5e/main.hbs",
			"modules/monsterblock/templates/dnd5e/collapsibleSection.hbs",
			"modules/monsterblock/templates/dnd5e/sectionHeader.hbs",

			// Actor Sheet Partials
			"modules/monsterblock/templates/dnd5e/parts/header/identity.hbs",
			"modules/monsterblock/templates/dnd5e/parts/header/attributes1.hbs",
			"modules/monsterblock/templates/dnd5e/parts/header/abilities.hbs",
			"modules/monsterblock/templates/dnd5e/parts/header/attributes2.hbs",

			"modules/monsterblock/templates/dnd5e/parts/header/attributes/armorclass.hbs",
			"modules/monsterblock/templates/dnd5e/parts/header/attributes/hitpoints.hbs",
			"modules/monsterblock/templates/dnd5e/parts/header/attributes/temphitpoints.hbs",
			"modules/monsterblock/templates/dnd5e/parts/header/attributes/armorMastery.hbs",
			"modules/monsterblock/templates/dnd5e/parts/header/attributes/movement.hbs",
			"modules/monsterblock/templates/dnd5e/parts/header/attributes/initiative.hbs",
			"modules/monsterblock/templates/dnd5e/parts/header/attributes/legendaryResistance.hbs",
			"modules/monsterblock/templates/dnd5e/parts/header/attributes/saves.hbs",
			"modules/monsterblock/templates/dnd5e/parts/header/attributes/skills.hbs",
			"modules/monsterblock/templates/dnd5e/parts/header/attributes/senses.hbs",
			"modules/monsterblock/templates/dnd5e/parts/header/attributes/damage.hbs",

			"modules/monsterblock/templates/dnd5e/parts/main/spellcasting.hbs",
			"modules/monsterblock/templates/dnd5e/parts/main/attack.hbs",
			"modules/monsterblock/templates/dnd5e/parts/main/legendaryActs.hbs",
			"modules/monsterblock/templates/dnd5e/parts/main/lairActs.hbs",

			"modules/monsterblock/templates/dnd5e/parts/menuItem.hbs",
			"modules/monsterblock/templates/dnd5e/parts/resource.hbs",
			"modules/monsterblock/templates/dnd5e/parts/featureBlock.hbs",
			"modules/monsterblock/templates/dnd5e/parts/damageRoll.hbs"

		]);
	}
}
