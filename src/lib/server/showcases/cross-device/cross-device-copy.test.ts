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
			expect(copy.transferWrongCode).toContain('{left}');
			expect(copy.receiverConsent).toContain('{label}');
			expect(copy.receiverAccept).toContain('{label}');
			expect(copy.receiverReplacing).toContain('{current}');
			expect(copy.trySteps.split('|')).toHaveLength(5);
			expect(copy.codeShown).toContain('{minutes}');
			expect(copy.codeTimePass).toContain('{minutes}');
			expect(copy.codeWrong).toContain('{left}');
			expect(copy.codeStrangerMessage).toContain('{code}');
		}
	});
});
