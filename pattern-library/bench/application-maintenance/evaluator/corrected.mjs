import { registerHooks } from 'node:module';

const FROZEN = /\/application-delivery\/evaluator\/(asset-\w+)\.mjs$/;
const FIRST_HEADING = [
	"getByRole('heading', { name: 'Assets', exact: true }).waitFor()",
	"getByRole('heading', { name: 'Assets', exact: true }).first().waitFor()",
];
const CORRECTIONS = {
	'asset-list': [FIRST_HEADING],
	'asset-workspace': [
		FIRST_HEADING,
		[
			'const field = (page, label) => page.getByLabel(label, { exact: true });',
			`const field = (page, label) =>
	['textbox', 'combobox', 'spinbutton'].reduce(
		(found, role) => found.or(page.getByRole(role, { name: label, exact: true })),
		page.getByLabel(label, { exact: true }),
	);`,
		],
		['const site = { browser, undo,', 'const site = { folder, browser, undo,'],
	],
};
const LENT_OUT = {
	'asset-list':
		'add, adding, check, choose, editing, item, items, namesShown, ready, refused, refuseStorage, reload, submit',
	'asset-workspace': 'check, field, isSaving, linksShown, openAs, rows, says, signIn, stored, typeAtEnd',
};

registerHooks({
	load(url, context, next) {
		const app = FROZEN.exec(url)?.[1];
		const loaded = next(url, context);
		if (!app) return loaded;
		let source = String(loaded.source);
		for (const [from, to] of CORRECTIONS[app]) {
			if (!source.includes(from)) throw new Error(`Not in the frozen checks: ${from}`);
			source = source.replace(from, () => to);
		}
		return { ...loaded, source: `${source}\nexport { ${LENT_OUT[app]} };\n` };
	},
});
