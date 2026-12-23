import { describe, expect, it } from 'vitest';
import { withoutTitleHeading } from './loader.ts';

describe('withoutTitleHeading', () => {
	it('drops the first heading, which the page header already shows', () => {
		expect(withoutTitleHeading('# Principles\n\nText\n')).toBe('Text\n');
	});

	it('drops it after frontmatter and keeps the frontmatter', () => {
		expect(withoutTitleHeading('---\ntitle: "Rate limiting"\n---\n\n# Rate limiting\n\nText\n')).toBe(
			'---\ntitle: "Rate limiting"\n---\n\nText\n',
		);
	});

	it('keeps a document whose first line is not a title', () => {
		const markdown = 'Text\n\n# Later heading\n';
		expect(withoutTitleHeading(markdown)).toBe(markdown);
	});
});
