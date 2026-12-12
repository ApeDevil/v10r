import { describe, expect, it } from 'vitest';
import { reportVoices } from './voice-condition';

const device = (lang: string) => ({ lang, localService: true, default: false });
const online = (lang: string) => ({ lang, localService: false, default: false });

describe('reportVoices', () => {
	it('tells each condition apart, in order of what blocks reading first', () => {
		const situation = { supported: true, voices: [device('en-US')], languages: ['en'] };
		expect(reportVoices({ ...situation, supported: false }).condition).toBe('unsupported');
		expect(reportVoices({ ...situation, pending: true }).condition).toBe('pending');
		expect(reportVoices({ ...situation, voices: [] }).condition).toBe('empty');
		expect(reportVoices({ ...situation, voices: [online('en-US')] }).condition).toBe('remote');
		expect(reportVoices({ ...situation, languages: ['en', 'de'] }).condition).toBe('missing');
		expect(reportVoices({ ...situation, error: 'synthesis-failed' }).condition).toBe('error');
		expect(reportVoices(situation).condition).toBe('ready');
	});

	it('names every missing language of a mixed-language text once, and counts what the browser lists', () => {
		const report = reportVoices({
			supported: true,
			voices: [device('en-GB'), online('de-DE'), online('ru-RU')],
			languages: ['de', 'en', 'de-DE', 'ru-RU', 'en-US'],
		});
		expect(report).toEqual({
			condition: 'missing',
			local: 1,
			remote: 2,
			languages: ['de', 'en', 'ru'],
			missing: ['de', 'ru'],
		});
	});
});
