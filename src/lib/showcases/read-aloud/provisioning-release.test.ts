import { describe, expect, it } from 'vitest';
import { ACCEPTANCE_PREVIEW, provisioningReleasedFor } from './provisioning-release.ts';

describe('provisioningReleasedFor', () => {
	it('keeps a production build closed', () => {
		expect(provisioningReleasedFor('production')).toBe(false);
		expect(provisioningReleasedFor('production', 'yes')).toBe(false);
	});

	it('opens development and test builds', () => {
		expect(provisioningReleasedFor('development')).toBe(true);
		expect(provisioningReleasedFor(undefined)).toBe(true);
	});

	it('opens a production build only for the named acceptance preview', () => {
		expect(provisioningReleasedFor('production', ACCEPTANCE_PREVIEW)).toBe(true);
	});
});
