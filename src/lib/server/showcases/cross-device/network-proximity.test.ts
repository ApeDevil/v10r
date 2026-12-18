import { describe, expect, it } from 'vitest';
import { describeDevice } from './device-hint.ts';
import { networkDigest, networkPrefix } from './network-proximity.ts';

describe('network proximity signal', () => {
	it('groups addresses by their /24 or /48 network', () => {
		expect(networkPrefix('203.0.113.17')).toBe('v4:203.0.113');
		expect(networkPrefix('::ffff:203.0.113.17')).toBe('v4:203.0.113');
		expect(networkPrefix('2001:db8:aa::1')).toBe('v6:2001:db8:aa');
		expect(networkPrefix('2001:0db8:00aa:1:2:3:4:5')).toBe('v6:2001:db8:aa');
		expect(networkPrefix(null)).toBe('unknown');
		expect(networkPrefix('not an address')).toBe('unknown');
	});

	it('compares networks without storing them: the digest is salted per transfer', () => {
		expect(networkDigest('203.0.113.17', 'a')).toBe(networkDigest('203.0.113.200', 'a'));
		expect(networkDigest('203.0.113.17', 'a')).not.toBe(networkDigest('203.0.113.17', 'b'));
		expect(networkDigest('203.0.113.17', 'a')).not.toContain('203');
	});
});

describe('device hint', () => {
	it('names browser and system coarsely', () => {
		expect(
			describeDevice(
				'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
			),
		).toBe('Safari on iPhone');
		expect(
			describeDevice(
				'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36',
			),
		).toBe('Chrome on Android');
		expect(describeDevice(null)).toBe('unknown browser on Unknown system');
	});
});
