import { superValidate } from 'sveltekit-superforms';
import { valibot, valibotClient } from 'sveltekit-superforms/adapters';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { userSettingsSchema } from './app/settings.ts';
import { confirmSchema, draftMessageSchema, feedbackFormSchema, profileEditSchema } from './showcase/advanced.ts';
import { contactSchema, settingsSchema } from './showcase/basics.ts';
import { cycleSchema } from './showcase/cycle.ts';
import { dependentSchema, dynamicSchema, wizardSchema } from './showcase/patterns.ts';
import { asyncSchema, realtimeSchema, serverSchema } from './showcase/validation.ts';

type Schema = v.GenericSchema<Record<string, unknown>>;
type Fields = Record<string, unknown>;

const OVERSIZED = 'x'.repeat(100_000);

const MODEL_DOCUMENTS = [
	'./asset-production.ts',
	'./parametric-model.ts',
	'./product-composition.ts',
	'./showcase/image-kit.ts',
];
const MODEL_ANSWERS = ['imageAnalysisSchema'];

interface Node {
	kind?: string;
	type: string;
	entries?: Record<string, Node>;
	wrapped?: Node;
	item?: Node;
	options?: Node[];
}

function textFields(node: Node, path: string): [string, v.GenericSchema][] {
	if (node.entries) return Object.entries(node.entries).flatMap(([key, child]) => textFields(child, `${path}.${key}`));
	if (node.item) return textFields(node.item, `${path}[]`);
	const inner = node.wrapped ?? node;
	if (inner.entries || inner.item) return textFields(inner, path);
	const holdsText = (candidate: Node): boolean =>
		candidate.type === 'string' ||
		candidate.type === 'picklist' ||
		(candidate.type === 'union' && !!candidate.options?.some(holdsText)) ||
		(!!candidate.wrapped && holdsText(candidate.wrapped));
	return holdsText(inner) ? [[path, inner as unknown as v.GenericSchema]] : [];
}

const modules = import.meta.glob<Record<string, unknown>>(['./**/*.ts', '!./**/*.test.ts', '!./text-rules.ts'], {
	eager: true,
});
const declared = Object.entries(modules)
	.filter(([file]) => !MODEL_DOCUMENTS.includes(file))
	.flatMap(([file, exports]) =>
		Object.entries(exports)
			.filter(([name, value]) => (value as Node | null)?.kind === 'schema' && !MODEL_ANSWERS.includes(name))
			.flatMap(([name, value]) => textFields(value as Node, `${file} ${name}`)),
	);

describe('every text field a form or route accepts', () => {
	it('is found in the schemas', () => {
		expect(declared.length).toBeGreaterThan(60);
	});

	it.each(declared)('%s is bounded and refuses what PostgreSQL text cannot hold', (_path, field) => {
		for (const refused of [OVERSIZED, `https://${OVERSIZED}`, 'ab\u0000cdefghijkl', 'https://a\u0000b.example']) {
			const result = v.safeParse(field, refused);
			expect(result.success).toBe(false);
			expect(JSON.stringify(result.issues?.map((issue) => issue.message))).not.toContain('xxxxx');
		}
	});
});

const address = { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.org' };
const FORMS: [name: string, schema: Schema, valid: Fields][] = [
	['contact', contactSchema, { name: 'Ada', email: 'ada@example.org', subject: 'Hi', message: 'Hello over there' }],
	[
		'settings',
		settingsSchema,
		{
			displayName: 'Ada',
			email: 'ada@example.org',
			website: 'https://example.org',
			timezone: 'utc',
			language: 'en',
			emailNotifications: true,
			marketingEmails: false,
			publicProfile: false,
		},
	],
	['confirm', confirmSchema, { confirmation: 'DELETE' }],
	['feedback', feedbackFormSchema, { rating: 3, comment: 'Works as described', recommend: true }],
	['profile', profileEditSchema, { name: 'Ada', email: 'ada@example.org', role: 'editor', bio: 'Hi', active: false }],
	['draft', draftMessageSchema, { subject: 'Hi', message: 'Hello', password: 'secret' }],
	[
		'wizard',
		wizardSchema,
		{ ...address, street: '1 Main St', city: 'Austin', state: 'TX', zip: '73301', plan: 'pro', terms: true },
	],
	['dynamic', dynamicSchema, { title: 'List', tags: ['one', 'two'] }],
	['dependent', dependentSchema, { country: 'DE', state: 'BY', city: 'Munich' }],
	['realtime', realtimeSchema, { username: 'ada-l', password: 'Secret-123', confirmPassword: 'Secret-123' }],
	['async', asyncSchema, { username: 'ada-l', email: 'ada@example.org' }],
	['server', serverSchema, { email: 'ada@example.org', inviteCode: 'WELCOME1' }],
	['cycle', cycleSchema, { label: 'Run', description: 'Two\nlines' }],
	[
		'account settings',
		userSettingsSchema,
		{
			displayName: 'Ada',
			theme: 'dark',
			displayDensity: 'compact',
			locale: 'en',
			timezone: 'Europe/Berlin',
			dateFormat: 'iso',
			sidebarWidth: 240,
			reduceMotion: false,
		},
	],
];

const MUTATIONS: [name: string, value: string][] = [
	['blank', '   '],
	['oversized', OVERSIZED],
	['U+0000', 'ab\u0000cdefghijkl'],
	['a control character', 'ab\u0007cdefghijkl'],
	['a line break', 'first line\nsecond line'],
	['a tab', 'first\tsecond'],
	['markup', '<script>alert(1)</script>'],
	['an emoji', 'Ada 🧬 Lovelace'],
	...[50, 100, 120, 200, 250, 300, 500, 2000].map((length): [string, string] => [
		`${length} characters with line breaks`,
		'a line of words\n'
			.repeat(200)
			.slice(0, length - 1)
			.concat('x'),
	]),
];

type Messages = Record<string, string[]>;

async function inTheBrowser(schema: Schema, fields: Fields) {
	const result = await valibotClient(schema).validate(fields);
	const errors: Messages = {};
	if (!result.success) {
		for (const { path, message } of result.issues) {
			const field = String(path?.[0]);
			errors[field] = [...(errors[field] ?? []), message];
		}
	}
	return { valid: result.success, errors };
}

async function onTheServer(schema: Schema, fields: Fields) {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) {
		for (const entry of Array.isArray(value) ? value : [value]) body.append(name, String(entry));
	}
	const request = new Request('http://localhost/', { method: 'POST', body });
	const form = await superValidate(request, valibot(schema));
	return { valid: form.valid, errors: form.errors as Messages };
}

const verdict = (side: { valid: boolean; errors: Messages }) => [side.valid, Object.keys(side.errors).sort()];

describe.each(FORMS)('%s form', (_name, schema, valid) => {
	it('accepts the valid fixture on both sides', async () => {
		expect(await inTheBrowser(schema, valid)).toEqual({ valid: true, errors: {} });
		expect(await onTheServer(schema, valid)).toEqual({ valid: true, errors: {} });
	});

	const textual = Object.keys(valid).filter((field) => typeof valid[field] === 'string');
	it.each(MUTATIONS)('refuses the same fields on both sides for %s', async (_mutation, value) => {
		for (const field of textual) {
			const fields = { ...valid, [field]: value };
			const browser = await inTheBrowser(schema, fields);
			const server = await onTheServer(schema, fields);
			expect(verdict(server), field).toEqual(verdict(browser));
			if (!value.includes('\n')) expect(server.errors, field).toEqual(browser.errors);
			if (!browser.valid) expect(Object.keys(browser.errors), field).toContain(field);
		}
	});
});
