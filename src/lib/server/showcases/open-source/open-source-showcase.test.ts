import { readFileSync } from 'node:fs';
import { parse } from 'smol-toml';
import { describe, expect, it } from 'vitest';
import { openSourceShowcase } from './open-source-showcase.ts';

interface ReuseExample {
	annotations: { path: string | string[]; 'SPDX-License-Identifier': string }[];
}

const guide = readFileSync('docs/blueprint/open-source/licensing.md', 'utf8');
const [, reuseExample] = guide.match(/```toml\n(.*?)```/s) ?? [];
const licenceOfFolder = new Map(
	(parse(reuseExample) as unknown as ReuseExample).annotations.map((annotation) => [
		annotation.path,
		annotation['SPDX-License-Identifier'],
	]),
);
const { parts } = openSourceShowcase('en');

describe('the licence of each part', () => {
	it('covers hardware, firmware and software, each with its own example', () => {
		expect(parts.map(({ part }) => part)).toEqual(['hardware', 'firmware', 'software']);
		expect(new Set(parts.map(({ example }) => example)).size).toBe(3);
	});

	it('is the one the guide gives', () => {
		const licenceOf = (part: string) => parts.find((entry) => entry.part === part)?.licence;
		expect(licenceOf('hardware')).toBe(licenceOfFolder.get('hardware/**'));
		expect(licenceOf('firmware')).toBe(licenceOfFolder.get('firmware/**'));
		expect(guide).toContain(`### Software, the website: ${licenceOf('software')}`);
	});

	it('links an official text that the guide cites', () => {
		for (const { officialText } of parts) expect(guide).toContain(officialText);
	});

	it.each(['en', 'de', 'ru'] as const)('says what others may and must do, in %s', (locale) => {
		for (const { why, may, must } of openSourceShowcase(locale).parts) {
			expect(why).not.toBe('');
			expect([may.length, must.length]).toEqual([3, 3]);
			expect(new Set([...may, ...must]).size).toBe(6);
		}
	});
});
