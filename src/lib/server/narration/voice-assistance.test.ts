import { describe, expect, it } from 'vitest';
import { voiceAssistanceHtml } from './voice-assistance';

describe('voiceAssistanceHtml', () => {
	for (const locale of ['en', 'de', 'ru'] as const) {
		it(`draws one modal dialog with its own styles, every condition, view and platform (${locale})`, () => {
			const html = voiceAssistanceHtml(locale);
			expect(html).toMatch(/^<dialog[^>]*data-voice-assistance[^>]*><style>/);
			expect(html.match(/<dialog/g)).toHaveLength(1);
			expect(html.match(/<section class="page-reading"/g)).toHaveLength(1);
			expect(html).toContain('data-read-aloud="main-content"');
			expect(html).toContain('<template data-read-aloud-player="">');
			for (const condition of ['unsupported', 'pending', 'empty', 'remote', 'missing', 'error', 'ready'])
				expect(html).toContain(`data-voice-when="${condition}"`);
			for (const view of ['status', 'setup', 'voices', 'trouble']) expect(html).toContain(`data-voice-view="${view}"`);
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

	it('states everything about the optional download before its button, and the download is the only way to it', () => {
		const html = voiceAssistanceHtml('en');
		const offer = html.slice(
			html.indexOf('data-voice-provisioned-when="offer"'),
			html.indexOf('data-voice-offer="download"'),
		);
		for (const fact of [
			'CC0 1.0',
			'IP address',
			'api.github.com',
			'63.5 MB',
			'SHA-256',
			'without a network connection',
			'Art. 6(1)(a)',
		])
			expect(offer).toContain(fact);
		expect(html.match(/data-voice-offer="download"/g)).toHaveLength(1);
		expect(html).not.toMatch(/checked|huggingface\.co\/[^"]*\.onnx/);
	});

	it('tells installed voices apart from the optional download, and offers help when nothing is heard', () => {
		const html = voiceAssistanceHtml('de');
		expect(html).toContain('Auf diesem Gerät installiert');
		expect(html).toContain('Optionaler Download');
		expect(html).toContain('Ich höre nichts');
		expect(html).toContain('Diese Seite vorlesen');
	});
});
