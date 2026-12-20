import { describe, expect, it } from 'vitest';
import {
	addressFamilyOf,
	callerOf,
	emptyFold,
	FOLD_KEY_LIMIT,
	foldReading,
	OVERFLOW_KEY,
	readRequest,
	scrubAddressText,
} from './request-fold';

describe('callerOf', () => {
	it('names declared crawlers by family and leaves browsers browser-shaped', () => {
		expect(callerOf('Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)').caller).toBe('claudebot');
		expect(callerOf('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36').caller).toBe(
			'browser-shaped',
		);
		expect(callerOf(null).caller).toBe('no-agent');
	});
});

describe('addressFamilyOf', () => {
	it('keeps parameter names and drops their values', () => {
		expect(addressFamilyOf(null, '/ontology?id=x&group=y&id=z')).toBe('/ontology?group&id');
		expect(addressFamilyOf('/blog/[slug]', '/blog/hello')).toBe('/blog/[slug]');
	});
});

describe('scrubAddressText', () => {
	it('replaces address literals and keeps version strings', () => {
		expect(scrubAddressText('/x/198.51.100.4/y')).toBe('/x/[address]/y');
		expect(scrubAddressText('/x/2001:db8::1')).toBe('/x/[address]');
		expect(scrubAddressText('/v/1.2.3')).toBe('/v/1.2.3');
	});
});

describe('foldReading', () => {
	it('bounds every table and counts the rest as overflow', () => {
		const fold = emptyFold();
		for (let index = 0; index < FOLD_KEY_LIMIT + 5; index += 1) {
			foldReading(fold, readRequest({ requestPath: `/p${index}`, clientUserAgent: 'curl/8' }), 1);
		}
		expect(Object.keys(fold.by.addressFamily ?? {}).length).toBe(FOLD_KEY_LIMIT + 1);
		expect(fold.by.addressFamily?.[OVERFLOW_KEY]).toBe(5);
	});
});
