import { describe, expect, it } from 'vitest';
import { isAddress, SCRUBBED_ADDRESS, scrubAddresses, scrubAddressText, scrubOutput } from './address-scrub.ts';

describe('isAddress', () => {
	it.each([
		'203.0.113.7',
		'203.0.113.0/24',
		'203.0.113.7:443',
		'2001:db8::1',
		'::1',
		'[2001:db8::2]:8080',
		'2001:0db8:0000:0000:0000:ff00:0042:8329',
	])('recognises %s', (value) => expect(isAddress(value)).toBe(true));

	it.each([
		'12:30:45',
		'2026-12-19T12:30:45Z',
		'AS16509 Amazon',
		't13d1516h2_8daaf6152771_02713d6af862',
		'/ontology/x',
		'fra1',
	])('leaves %s alone', (value) => expect(isAddress(value)).toBe(false));
});

describe('scrubAddresses', () => {
	it('replaces address values and address-named keys anywhere in the tree', () => {
		const scrubbed = scrubAddresses({
			top: { ip: [{ value: '198.51.100.4', count: 9 }], asn: [{ value: 'AS15169 Google', count: 3 }] },
			record: { clientIp: 'unknown-shape', clientIpCountry: 'DE', path: '/en' },
		});
		expect(scrubbed).toEqual({
			top: { ip: SCRUBBED_ADDRESS, asn: [{ value: 'AS15169 Google', count: 3 }] },
			record: { clientIp: SCRUBBED_ADDRESS, clientIpCountry: 'DE', path: '/en' },
		});
	});

	it('keeps null address fields null', () => {
		expect(scrubAddresses({ ip: null })).toEqual({ ip: null });
	});
});

describe('scrubAddressText', () => {
	it('removes addresses from free text such as an error message', () => {
		expect(scrubAddressText('denied 198.51.100.4 and 2001:db8::1 at 12:30:45')).toBe(
			`denied ${SCRUBBED_ADDRESS} and ${SCRUBBED_ADDRESS} at 12:30:45`,
		);
	});
});

describe('scrubOutput', () => {
	it('keeps version numbers in JSON lines and removes address values', () => {
		const lines = ['{"clientUserAgent":"Chrome/120.0.0.0","clientIp":"198.51.100.4"}', 'plain 198.51.100.4'].join('\n');
		expect(scrubOutput(lines)).toBe(
			['{"clientUserAgent":"Chrome/120.0.0.0","clientIp":"[address]"}', 'plain [address]'].join('\n'),
		);
	});
});
