import { describe, expect, it } from 'vitest';
import { parseAttributeRecord } from './codec.ts';
import type { JsonObject, JsonValue } from './json.ts';
import { CORE_ATTRIBUTE_KINDS, coreAttributeKinds, createAttributeKindRegistry, textKind } from './kinds.ts';
import { DEFAULT_ATTRIBUTE_LIMITS as LIMITS } from './limits.ts';
import {
	addAttribute,
	changeAttributeKind,
	configureAttribute,
	createAttributeEngine,
	relabelAttribute,
	setAttributeValue,
} from './operations.ts';
import { type Attribute, type AttributeRecord, emptyAttributeRecord } from './record.ts';

const engine = createAttributeEngine(coreAttributeKinds, { createId: () => 'att_0123456789' });
const HALF = '\ud83e';

const VALUES: JsonValue[] = [
	null,
	true,
	0,
	-1.5,
	1e308,
	Number.NaN,
	Number.POSITIVE_INFINITY,
	'',
	'Ada 🧬',
	'2024-02-29',
	'2024-02-30',
	'option-1',
	'<script>alert(1)</script>',
	'two\nlines',
	'a\ttab',
	'a\u0000b',
	'a\u0007b',
	`a${HALF}b`,
	'x'.repeat(LIMITS.textLength),
	'x'.repeat(LIMITS.textLength + 1),
	'x'.repeat(LIMITS.multilineLength + 1),
	[],
	['one', 'two'],
	['one', 2],
	[`a${HALF}`],
	['x'.repeat(LIMITS.listItemLength + 1)],
	Array.from({ length: LIMITS.listItems + 1 }, () => 'x'),
	{ __proto__: null, text: 'x' },
];

const CONFIGS: JsonObject[] = [
	{},
	{ min: 1, max: 2 },
	{ min: 2, max: 1 },
	{ options: [{ id: 'a', label: 'A' }] },
	{ options: [{ id: 'a', label: `A${HALF}` }] },
	{ options: [{ id: 'a', label: 'A\u0000' }] },
	{ options: Array.from({ length: LIMITS.options + 1 }, (_, i) => ({ id: `o-${i}`, label: 'x' })) },
	{ pattern: '(a+)+$' },
];

const LABELS = ['', 'Name', 'Имя 🧬', 'a\tb', 'a\nb', 'a\u0000b', HALF, 'x'.repeat(120), 'x'.repeat(121)];

function added(kind: string, using = engine): AttributeRecord {
	const result = addAttribute(emptyAttributeRecord(), { kind }, using);
	if (!result.ok) throw new Error(result.refusal);
	return result.record;
}

const withPart = (record: AttributeRecord, part: Partial<Attribute>): AttributeRecord => ({
	...record,
	attributes: [{ ...record.attributes[0], ...part }],
});

const serverAccepts = (record: AttributeRecord, kinds = coreAttributeKinds) =>
	parseAttributeRecord(record, { kinds }).ok;

describe('the editor and the server give one verdict', () => {
	const id = 'att_0123456789';

	it.each(CORE_ATTRIBUTE_KINDS.map((kind) => kind.id))('on every value of a %s attribute', (kind) => {
		const record = added(kind);
		const verdicts = VALUES.map((value) => [
			setAttributeValue(record, id, value, engine).ok,
			serverAccepts(withPart(record, { value })),
		]);
		expect(verdicts.map(([editor]) => editor)).toEqual(verdicts.map(([, server]) => server));
		expect(new Set(verdicts.flat())).toEqual(new Set([true, false]));
	});

	it.each(CORE_ATTRIBUTE_KINDS.map((kind) => kind.id))('on every config of a %s attribute', (kind) => {
		const record = added(kind);
		for (const config of CONFIGS) {
			expect(configureAttribute(record, id, config, engine).ok, JSON.stringify(config).slice(0, 60)).toBe(
				serverAccepts(withPart(record, { config })),
			);
		}
	});

	it('on every label', () => {
		const record = added('text');
		for (const label of LABELS) {
			expect(relabelAttribute(record, id, label, engine).ok, JSON.stringify(label).slice(0, 60)).toBe(
				serverAccepts(withPart(record, { label })),
			);
		}
	});

	it('on a kind the application registered with a looser check than the record allows', () => {
		const kinds = createAttributeKindRegistry([
			{ ...textKind, id: 'app.note', accepts: (value) => typeof value === 'string' },
		]);
		const loose = createAttributeEngine(kinds, { createId: () => id });
		const record = added('app.note', loose);
		for (const value of ['fine', 'a\u0000b', HALF, 'x'.repeat(LIMITS.multilineLength + 1)]) {
			expect(setAttributeValue(record, id, value, loose).ok).toBe(serverAccepts(withPart(record, { value }), kinds));
		}
	});

	it('on a conversion that has to shorten text in the middle of a character', () => {
		for (const [to, limit] of [
			['text', LIMITS.textLength],
			['list', LIMITS.listItemLength],
			['select', LIMITS.labelLength],
		] as const) {
			for (const offset of [2, 1, 0]) {
				const value = `${'x'.repeat(limit - offset)}🧬 tail`;
				const long = setAttributeValue(added('multiline'), id, value, engine);
				if (!long.ok) throw new Error(long.refusal);
				const converted = changeAttributeKind(long.record, id, to, engine);
				if (!converted.ok) throw new Error(converted.refusal);
				expect(serverAccepts(converted.record), `${to} ${offset}`).toBe(true);
				expect(converted.record.attributes[0].previous?.value).toBe(value);
			}
		}
	});
});
