import { describe, expect, it } from 'vitest';
import lexiconJson from './lexicon.json';
import { type Lexicon, type LexiconTarget, normalizeLabel, STAND_IN_KINDS } from './lexicon.ts';
import { type ConceptLexicon, recordLexicon } from './lexicon-projection.ts';
import registryJson from './registry.json';
import type { Registry } from './schema.ts';

const lexicon = lexiconJson as Lexicon;
const registry = registryJson as unknown as Registry;
const read = (id: string) => {
	const reading = recordLexicon(id, lexicon, registry);
	if (!reading) throw new Error(`no record ${id}`);
	return reading;
};
const texts = (terms: readonly { text: string }[]) => terms.map((term) => term.text);
const key = (target: LexiconTarget) => `${target.kind}:${target.id}`;

describe('the lexicon projection of one record', () => {
	it('names the record by its title in English, derived and never authored', () => {
		const { record } = read('rate-limiting');
		expect(record.preferred).toEqual([{ text: 'Rate limiting', lang: 'en', derived: true }]);
		expect(texts(record.expressions)).not.toContain('rate limiting');
	});

	it('keeps English expressions, German and Russian translations and context words apart', () => {
		const { record } = read('rate-limiting');
		expect(texts(record.expressions)).toEqual(expect.arrayContaining(['rate limit', 'throttle', 'throttling']));
		expect(record.translations).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ text: 'Ratenbegrenzung', lang: 'de' }),
				expect.objectContaining({ text: 'ограничение скорости', lang: 'ru' }),
			]),
		);
		expect(record.expressions.every((term) => term.lang === 'en')).toBe(true);
		expect(record.translations.every((term) => term.lang !== 'en')).toBe(true);
		expect(record.context).toEqual([expect.objectContaining({ text: 'request quota', kind: 'related' })]);
	});

	it('reads a provisional entry as provisional', () => {
		expect(read('translated-messages').record.provisional).toBe(true);
		expect(read('rate-limiting').record.provisional).toBe(false);
	});

	it('counts compact forms without displaying them', () => {
		const { record } = read('auth-forms');
		const hidden = lexicon.entries
			.filter((entry) => entry.target.kind === 'record' && entry.target.id === 'auth-forms')
			.flatMap((entry) => entry.labels.filter((label) => label.kind === 'hidden'));
		expect(hidden.length).toBeGreaterThan(0);
		expect(record.matchingForms).toBe(hidden.length);
		const shown = JSON.stringify(record);
		for (const label of hidden) expect(shown).not.toContain(`"${label.text}"`);
	});

	it('shows a declared ambiguity on the capability it names, with every other target', () => {
		const ambiguity = lexicon.ambiguities[0];
		const capability = ambiguity.targets.find((target) => target.kind === 'capability') as LexiconTarget;
		const declaring = registry.patterns.find((pattern) => pattern.capabilities.includes(capability.id));
		if (!declaring) throw new Error('no record declares the ambiguous capability');
		const reading = read(declaring.id).capabilities.find((entry) => entry.target.id === capability.id);
		expect(reading?.ambiguities).toEqual([
			{
				text: ambiguity.text,
				lang: ambiguity.lang,
				alsoNames: ambiguity.targets.filter((target) => key(target) !== key(capability)),
				note: ambiguity.note,
			},
		]);
	});

	it('is null for an id no record has: ids are never aliased', () => {
		expect(recordLexicon('rate-limit', lexicon, registry)).toBeNull();
	});

	it('places every authored label of every record and capability once, by its kind', () => {
		for (const record of registry.patterns) {
			const reading = read(record.id);
			const concepts: ConceptLexicon[] = [reading.record, ...reading.capabilities];
			for (const concept of concepts) {
				const labels = lexicon.entries
					.filter((entry) => key(entry.target) === key(concept.target))
					.flatMap((entry) => entry.labels);
				const preferred = new Set(concept.preferred.map((term) => `${term.lang} ${normalizeLabel(term.text)}`));
				const standIn = labels.filter(
					(label) =>
						STAND_IN_KINDS.has(label.kind) &&
						label.kind !== 'identifier' &&
						label.kind !== 'hidden' &&
						!preferred.has(`${label.lang} ${normalizeLabel(label.text)}`),
				);
				expect(concept.expressions.length + concept.translations.length).toBe(standIn.length);
				expect(concept.context.length).toBe(labels.filter((label) => !STAND_IN_KINDS.has(label.kind)).length);
			}
			const named = new Set(
				lexicon.entries.filter((entry) => entry.target.kind === 'capability').map((entry) => entry.target.id),
			);
			for (const capability of record.capabilities.filter((phrase) => named.has(phrase)))
				expect(reading.capabilities.map((entry) => entry.target.id)).toContain(capability);
		}
	});
});
