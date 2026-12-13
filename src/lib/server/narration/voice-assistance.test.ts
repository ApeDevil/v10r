import { describe, expect, it } from 'vitest';
import { voiceAssistanceHtml } from './voice-assistance';

describe('voiceAssistanceHtml', () => {
	for (const locale of ['en', 'de', 'ru'] as const) {
		it(`draws one modal dialog with its own styles, every condition, view and platform (${locale})`, () => {
			const html = voiceAssistanceHtml(locale);
			expect(html).toMatch(/^<dialog[^>]*data-voice-assistance[^>]*><style>/);
			expect(html.match(/<dialog/g)).toHaveLength(1);
			for (const condition of ['unsupported', 'pending', 'empty', 'remote', 'missing', 'error', 'ready'])
				expect(html).toContain(`data-voice-when="${condition}"`);
			for (const view of ['status', 'setup', 'voices']) expect(html).toContain(`data-voice-view="${view}"`);
			for (const platform of ['Linux', 'Windows', 'Mac', 'Android', 'iPhone iPad', 'other'])
				expect(html).toContain(`data-voice-platform="${platform}"`);
			expect(html).not.toContain('<!--');
			expect(html).not.toContain('<script');
		});
	}

	it('gives Linux readers the commands they run themselves, and links official and upstream guides', () => {
		const html = voiceAssistanceHtml('en');
		expect(html).toContain('spd-say');
		expect(html).toContain('sudo apt install speech-dispatcher speech-dispatcher-espeak-ng');
		expect(html).toContain('--enable-speech-dispatcher');
		for (const host of [
			'support.mozilla.org',
			'support.microsoft.com',
			'support.apple.com',
			'support.google.com',
			'github.com/OHF-Voice/piper1-gpl',
			'github.com/brailcom/speechd',
			'github.com/espeak-ng/espeak-ng',
		])
			expect(html).toContain(`https://${host}`);
	});

	it('speaks each preview in its own language, whatever the page’s language', () => {
		const html = voiceAssistanceHtml('ru');
		expect(html).toContain('data-voice-sample="de" lang="de"');
		expect(html).toContain('Помощь с голосом');
	});
});
