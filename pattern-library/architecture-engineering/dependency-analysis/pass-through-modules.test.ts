import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { type ModuleTexts, readTree } from './module-graph.ts';
import { changedBindings, passThroughModules, withoutPassThrough } from './pass-through-modules.ts';

const SHOP: ModuleTexts = new Map([
	['src/lib/price/price.ts', 'export const cents = (euros: number) => euros * 100;\nexport type Euros = number;\n'],
	[
		'src/lib/price/label.ts',
		"import { cents } from './price.ts';\nexport default (euros: number) => cents(euros) + ' ct';\n",
	],
	[
		'src/lib/price/index.ts',
		"export { cents as toCents, type Euros } from './price.ts';\nexport { default as label } from './label.ts';\n",
	],
	['src/lib/index.ts', "export * from './price';\n"],
	[
		'src/lib/receipt.ts',
		"import { label, toCents, type Euros } from '#lib/price/index.ts';\nconst paid: Euros = 3;\nexport const receipt = [label(paid), toCents(paid)];\n",
	],
	['src/lib/basket.ts', "import { toCents } from './index.ts';\nexport const basket = toCents(2);\n"],
]);

const modulesOf = (texts: ModuleTexts) => new Map(passThroughModules(readTree(texts).graph).map((m) => [m.path, m]));

const withFiles = (texts: ModuleTexts, extra: Record<string, string>) => new Map([...texts, ...Object.entries(extra)]);

const labs: string[] = [];
afterAll(() => {
	for (const lab of labs) rmSync(lab, { recursive: true, force: true });
});

async function run(texts: ModuleTexts) {
	const lab = mkdtempSync(join(tmpdir(), 'pass-through-'));
	labs.push(lab);
	for (const [path, text] of texts) {
		mkdirSync(dirname(join(lab, path)), { recursive: true });
		writeFileSync(join(lab, path), text.replaceAll('#lib/', '/lib/').replaceAll("'/lib/", `'${lab}/src/lib/`));
	}
	const load = (path: string) => import(/* @vite-ignore */ join(lab, path));
	const [{ receipt }, { basket }, surface] = await Promise.all([
		load('src/lib/receipt.ts'),
		load('src/lib/basket.ts'),
		load('src/lib/index.ts'),
	]);
	return { receipt, basket, surface: Object.keys(surface).sort() };
}

describe('pass-through modules', () => {
	it('counts the links with and without the module', () => {
		const relay = new Map([...SHOP].filter(([path]) => path !== 'src/lib/receipt.ts'));
		expect(modulesOf(relay).get('src/lib/price/index.ts')).toMatchObject({
			sources: 2,
			importers: 1,
			linksWith: 3,
			linksWithout: 2,
			retained: null,
		});
	});

	it('keeps a module whose removal saves no link', () => {
		expect(modulesOf(SHOP).get('src/lib/price/index.ts')).toMatchObject({
			linksWith: 4,
			linksWithout: 4,
			retained: 'folds more links than it costs',
		});
		expect(() => withoutPassThrough(readTree(SHOP), 'src/lib/price/index.ts')).toThrow('folds more links');
	});

	it('keeps every module whose place is a decision', () => {
		const relay = "export { cents } from '#lib/price/price.ts';\n";
		const kept = modulesOf(
			withFiles(SHOP, {
				'src/routes/pay/+server.ts': relay,
				'src/lib/server/billing/index.ts': relay,
				'src/lib/server/showcases/till/index.ts': relay,
				'src/lib/lazy.ts': relay,
				'src/lib/mocked.ts': relay,
				'src/lib/gated.ts': relay,
				'src/lib/spaced.ts': relay,
				'src/lib/chat.ts': "export { Chat } from 'chat-package';\n",
				'src/lib/loader.svelte':
					"<script>\nimport * as spaced from './spaced.ts';\n</script>\n{#await import('./lazy.ts')}{/await}\n",
				'src/lib/loader.test.ts': "vi.mock('#lib/mocked.ts');\nread('src/lib/gated.ts');\n",
			}),
		);
		expect(Object.fromEntries([...kept].map(([path, module]) => [path, module.retained]))).toMatchObject({
			'src/routes/pay/+server.ts': 'framework entry',
			'src/lib/server/billing/index.ts': 'server domain boundary',
			'src/lib/server/showcases/till/index.ts': 'server domain boundary',
			'src/lib/lazy.ts': 'loaded dynamically or named by string',
			'src/lib/mocked.ts': 'loaded dynamically or named by string',
			'src/lib/gated.ts': 'loaded dynamically or named by string',
			'src/lib/spaced.ts': 'imported as a namespace',
			'src/lib/chat.ts': 'wraps a package or generated module',
		});
	});

	it('never lists a module that declares something', () => {
		const own = withFiles(SHOP, { 'src/lib/mixed.ts': "export * from './price/price.ts';\nexport const rate = 2;\n" });
		expect(modulesOf(own).has('src/lib/mixed.ts')).toBe(false);
	});
});

describe('removing a pass-through module', () => {
	const before = withFiles(SHOP, {
		'src/lib/receipt.ts': "import { label } from '#lib/price/index.ts';\nexport const receipt = [label(3)];\n",
		'src/lib/Total.svelte':
			"<script module>\nexport const unit = 'ct';\n</script>\n<script lang=\"ts\">\nimport { toCents as inCents } from '#lib/index.ts';\n</script>\n<p>{inCents(1)}</p>\n",
	});
	const tree = readTree(before);
	const collapsed = withoutPassThrough(tree, 'src/lib/price/index.ts');

	it('points each importer at the module that declares the name', () => {
		expect(collapsed.texts.has('src/lib/price/index.ts')).toBe(false);
		expect(collapsed.texts.get('src/lib/receipt.ts')).toContain("import label from '#lib/price/label.ts';");
		expect(collapsed.texts.get('src/lib/index.ts')).toBe(
			"export { cents as toCents, type Euros } from './price/price.ts';\nexport { default as label } from './price/label.ts';\n",
		);
	});

	it('leaves every binding with the same origin', () => {
		expect(changedBindings(tree, collapsed)).toEqual([]);
	});

	it('leaves the running program and its public surface unchanged', async () => {
		const [old, now] = await Promise.all([run(before), run(collapsed.texts)]);
		expect(old.receipt).toEqual(['300 ct']);
		expect(now).toEqual(old);
	});

	it('reports a binding that moved to another declaration', () => {
		const wrong = new Map(collapsed.texts);
		wrong.set(
			'src/lib/receipt.ts',
			"import { cents as label } from '#lib/price/price.ts';\nexport const receipt = [label(3)];\n",
		);
		expect(changedBindings(tree, readTree(wrong))).toEqual([
			'src/lib/receipt.ts binds label: src/lib/price/label.ts#default -> src/lib/price/price.ts#cents',
		]);
	});

	it('rewrites the script of a component and nothing around it', () => {
		const direct = withoutPassThrough(readTree(collapsed.texts), 'src/lib/index.ts').texts.get('src/lib/Total.svelte');
		expect(direct).toBe(
			before
				.get('src/lib/Total.svelte')
				?.replace(
					"import { toCents as inCents } from '#lib/index.ts'",
					"import { cents as inCents } from '#lib/price/price.ts'",
				),
		);
	});
});
