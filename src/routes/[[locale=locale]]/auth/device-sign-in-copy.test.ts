import { describe, expect, it } from 'vitest';
import { deviceSignInApprovalCopy, deviceSignInRequestCopy } from './device-sign-in-copy.ts';

describe('device sign-in copy', () => {
	it('resolves every word in every locale and keeps placeholders for the browser to fill', () => {
		for (const locale of ['en', 'de', 'ru'] as const) {
			const request = deviceSignInRequestCopy(locale);
			const approval = deviceSignInApprovalCopy(locale);
			for (const [key, text] of Object.entries({ ...request, ...approval })) {
				expect(text, `${locale}.${key}`).toBeTruthy();
				expect(text, `${locale}.${key}`).not.toContain('undefined');
			}
			expect(request.instructions).toContain('{address}');
			expect(request.approved).toContain('{name}');
			expect(request.approved).toContain('{email}');
			expect(request.continueAs).toContain('{name}');
			expect(request.expires).toContain('{time}');
			expect(approval.device).toContain('{device}');
			expect(approval.account).toContain('{email}');
			expect(approval.times).toContain('{created}');
			expect(approval.times).toContain('{expires}');
		}
	});
});
