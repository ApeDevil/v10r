import { describe, expect, it } from 'vitest';
import { provisioningOpen, provisioningStageFor, TESTER_COOKIE } from './provisioning-release.ts';

describe('provisioningStageFor', () => {
	it('keeps every production build at the tester stage', () => {
		expect(provisioningStageFor('production')).toBe('tester');
	});

	it('opens development and test builds', () => {
		expect(provisioningStageFor('development')).toBe('public');
		expect(provisioningStageFor(undefined)).toBe('public');
	});
});

describe('provisioningOpen', () => {
	it('opens the public stage to every reader', () => {
		expect(provisioningOpen('public', '')).toBe(true);
	});

	it('opens the tester stage only to a browser carrying the tester cookie with a value', () => {
		expect(provisioningOpen('tester', '')).toBe(false);
		expect(provisioningOpen('tester', 'theme=dark')).toBe(false);
		expect(provisioningOpen('tester', `${TESTER_COOKIE}=`)).toBe(false);
		expect(provisioningOpen('tester', `x${TESTER_COOKIE}=secret`)).toBe(false);
		expect(provisioningOpen('tester', `theme=dark; ${TESTER_COOKIE}=secret`)).toBe(true);
	});
});
