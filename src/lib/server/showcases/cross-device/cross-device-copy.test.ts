import { describe, expect, it } from 'vitest';
import { crossDeviceCopy } from './cross-device-copy.ts';

describe('cross-device copy', () => {
	it('resolves every word in every locale and keeps placeholders for the browser to fill', () => {
		for (const locale of ['en', 'de', 'ru'] as const) {
			const copy = crossDeviceCopy(locale);
			for (const [key, text] of Object.entries(copy)) {
				expect(text, `${locale}.${key}`).toBeTruthy();
				expect(text, `${locale}.${key}`).not.toContain('undefined');
			}
			expect(copy.statusSignedIn).toContain('{label}');
			expect(copy.statusSignedIn).toContain('{time}');
			expect(copy.transferWrong).toContain('{left}');
			expect(copy.trySteps.split('|')).toHaveLength(4);
		}
	});
});
