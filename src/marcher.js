// Parser for "Marcher: Empires At War" rosters (New Recruit / BattleScribe format).
// Kept fully separate from the 40k parsers. Produces plain objects/arrays only,
// so the result round-trips through localStorage without special handling.

export const MARCHER_GAME_SYSTEM = "Marcher: Empires At War";

const UNIT_PROFILE_TYPES = ["Unit Composition", "Attache Composition"];
const MODEL_PROFILE_TYPES = {
	"Troop/Cavalry Model": "troop",
	"Vehicle/Carriage Model": "vehicle",
};

const children = (el, tag) =>
	el ? Array.from(el.children).filter((c) => c.tagName === tag) : [];
const child = (el, tag) => children(el, tag)[0];
const childSelections = (el) => children(child(el, "selections"), "selection");
const ownProfiles = (el) => children(child(el, "profiles"), "profile");
const ownRules = (el) => children(child(el, "rules"), "rule");

const cleanText = (text) =>
	(text ?? "")
		.replace(/ /g, " ")
		.replace(/\r/g, "")
		.replace(/\n{3,}/g, "\n\n")
		.trim();

const readCharacteristics = (profile) => {
	const result = {};
	for (const c of children(
		child(profile, "characteristics"),
		"characteristic",
	)) {
		result[c.getAttribute("name")] = cleanText(c.textContent);
	}
	return result;
};

const readProfile = (profile) => ({
	name: profile.getAttribute("name"),
	typeName: profile.getAttribute("typeName"),
	characteristics: readCharacteristics(profile),
});

const readRule = (rule) => ({
	name: rule.getAttribute("name"),
	description: cleanText(child(rule, "description")?.textContent),
});

const readCosts = (el) => {
	const costs = {};
	for (const cost of children(child(el, "costs"), "cost")) {
		const value = Number(cost.getAttribute("value")) || 0;
		if (value) costs[cost.getAttribute("name")] = value;
	}
	return costs;
};

const addCosts = (target, costs) => {
	for (const [name, value] of Object.entries(costs)) {
		target[name] = (target[name] ?? 0) + value;
	}
};

const readCategories = (el) =>
	children(child(el, "categories"), "category").map((c) =>
		c.getAttribute("name"),
	);

const isUnitSelection = (selection) =>
	selection.getAttribute("type") === "unit" ||
	ownProfiles(selection).some((p) =>
		UNIT_PROFILE_TYPES.includes(p.getAttribute("typeName")),
	);

const pushRule = (list, rule) => {
	if (rule.name && !list.some((r) => r.name === rule.name)) list.push(rule);
};

// Merge identical entries (same name and stats) by summing their counts.
const pushCounted = (list, entry) => {
	const key = JSON.stringify([entry.name, entry.characteristics]);
	const existing = list.find((e) => e.key === key);
	if (existing) existing.count += entry.count;
	else list.push({ ...entry, key });
};

function parseUnit(selection, units, attachedTo) {
	const unit = {
		id: selection.getAttribute("id"),
		name: selection.getAttribute("name"),
		attachedTo,
		categories: readCategories(selection),
		composition: null,
		actionLists: [],
		models: [],
		weapons: [],
		upgrades: [],
		otherProfiles: [],
		rules: [],
		weaponRules: [],
		costs: {},
	};
	units.push(unit);

	const visit = (el, isRoot) => {
		addCosts(unit.costs, readCosts(el));
		const profiles = ownProfiles(el);
		const count = Number(el.getAttribute("number")) || 1;

		for (const profileEl of profiles) {
			const profile = readProfile(profileEl);
			if (UNIT_PROFILE_TYPES.includes(profile.typeName)) {
				if (isRoot) unit.composition = profile;
			} else if (MODEL_PROFILE_TYPES[profile.typeName]) {
				pushCounted(unit.models, {
					...profile,
					kind: MODEL_PROFILE_TYPES[profile.typeName],
					count,
				});
			} else if (profile.typeName === "Weapon") {
				pushCounted(unit.weapons, { ...profile, count });
			} else if (profile.typeName === "Action List") {
				unit.actionLists.push(profile);
			} else {
				unit.otherProfiles.push(profile);
			}
		}

		for (const ruleEl of ownRules(el)) pushRule(unit.rules, readRule(ruleEl));

		// Upgrades worth listing: priced selections that are not themselves a model or weapon.
		if (!isRoot && !profiles.length && Object.keys(readCosts(el)).length) {
			unit.upgrades.push({ name: el.getAttribute("name"), count });
		}

		for (const sub of childSelections(el)) {
			if (isUnitSelection(sub)) {
				// Attaches nested inside a unit get their own card.
				parseUnit(sub, units, unit.name);
			} else {
				visit(sub, false);
			}
		}
	};
	visit(selection, true);

	// Rules named in a weapon's "Special Rules" field are shown as weapon rules.
	const weaponRuleNames = new Set(
		unit.weapons.flatMap((w) =>
			(w.characteristics["Special Rules"] ?? "")
				.split(",")
				.map((name) => name.trim()),
		),
	);
	unit.weaponRules = unit.rules.filter((r) => weaponRuleNames.has(r.name));
	unit.rules = unit.rules.filter((r) => !weaponRuleNames.has(r.name));
	return unit;
}

function parseForce(forceEl) {
	const force = {
		id: forceEl.getAttribute("id"),
		name: forceEl.getAttribute("name"),
		catalog: forceEl.getAttribute("catalogueName") ?? "",
		rules: [],
		specializations: [],
		units: [],
	};
	for (const ruleEl of ownRules(forceEl))
		pushRule(force.rules, readRule(ruleEl));

	for (const selection of childSelections(forceEl)) {
		if (isUnitSelection(selection)) {
			parseUnit(selection, force.units);
			continue;
		}
		// Non-unit force selections (e.g. Army Specialization) with their nested rules.
		const rules = [];
		const profiles = [];
		const collect = (el) => {
			for (const ruleEl of ownRules(el)) pushRule(rules, readRule(ruleEl));
			for (const p of ownProfiles(el)) profiles.push(readProfile(p));
			for (const sub of childSelections(el)) collect(sub);
		};
		collect(selection);
		force.specializations.push({
			name: selection.getAttribute("name"),
			categories: readCategories(selection),
			rules,
			profiles,
			costs: readCosts(selection),
		});
	}
	return force;
}

export function CreateMarcherRoster(doc, gameType) {
	const rosterEl = doc.querySelector("roster");
	if (!rosterEl) return null;

	const costLimits = {};
	for (const limit of children(child(rosterEl, "costLimits"), "costLimit")) {
		costLimits[limit.getAttribute("name")] = Number(
			limit.getAttribute("value"),
		);
	}

	const forces = [];
	const collectForces = (el) => {
		for (const forceEl of children(child(el, "forces"), "force")) {
			forces.push(parseForce(forceEl));
			collectForces(forceEl);
		}
	};
	collectForces(rosterEl);

	return {
		gameType,
		name: rosterEl.getAttribute("name") ?? "Roster",
		costs: readCosts(rosterEl),
		costLimits,
		forces,
	};
}
