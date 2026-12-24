import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MarkdownPreview, PREVIEW_DEBOUNCE_MS } from './markdown-preview.state.svelte.ts';

interface PendingRender {
	markdown: string;
	signal: AbortSignal;
	respond: (html: string) => Promise<void>;
	refuse: (message: string) => Promise<void>;
}

let renders: PendingRender[];
let preview: MarkdownPreview;

const flush = () => vi.advanceTimersByTimeAsync(0);
const settleDebounce = () => vi.advanceTimersByTimeAsync(PREVIEW_DEBOUNCE_MS);

function stubServer({ honoursAbort }: { honoursAbort: boolean }) {
	vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
		const signal = init.signal as AbortSignal;
		return new Promise<Response>((resolve, reject) => {
			if (honoursAbort) signal.addEventListener('abort', () => reject(signal.reason));
			const answer = async (status: number, body: unknown) => {
				resolve(Response.json(body, { status }));
				await flush();
			};
			renders.push({
				markdown: JSON.parse(String(init.body)).markdown,
				signal,
				respond: (html) => answer(200, { data: { html } }),
				refuse: (message) => answer(500, { error: { message } }),
			});
		});
	});
}

async function show(markdown: string, html: string) {
	preview.update(markdown);
	await settleDebounce();
	await renders.at(-1)?.respond(html);
}

beforeEach(() => {
	vi.useFakeTimers();
	renders = [];
	preview = new MarkdownPreview();
	stubServer({ honoursAbort: false });
});

afterEach(() => {
	preview.cancel();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('markdown preview', () => {
	it.each([
		['empty', ''],
		['spaces, tabs and line breaks', ' \t\n\r\n '],
	])('clears the rendered text when the editor holds only %s', async (_label, blank) => {
		await show('# Old', '<h1>Old</h1>');
		expect(preview.html).toBe('<h1>Old</h1>');

		preview.update(blank);
		await settleDebounce();

		expect(preview.html).toBe('');
		expect(preview.rendering).toBe(false);
		expect(renders).toHaveLength(1);
	});

	it('drops an answer that arrives after the editor was emptied', async () => {
		preview.update('# Old');
		await settleDebounce();
		preview.update('');
		await settleDebounce();
		await renders[0].respond('<h1>Old</h1>');

		expect(renders[0].signal.aborted).toBe(true);
		expect(preview.html).toBe('');
		expect(preview.rendering).toBe(false);
		expect(preview.error).toBe('');
	});

	it('drops a refusal that arrives after the editor was emptied', async () => {
		preview.update('# Old');
		await settleDebounce();
		preview.update('');
		await settleDebounce();
		await renders[0].refuse('Preview rendering failed');

		expect(preview.error).toBe('');
	});

	it('never sends text that was emptied before the pause ended', async () => {
		preview.update('# Old');
		preview.update('');
		await settleDebounce();

		expect(renders).toHaveLength(0);
	});

	it('clears an earlier error with the text', async () => {
		preview.update('# Old');
		await settleDebounce();
		await renders[0].refuse('Preview rendering failed');
		expect(preview.error).toBe('Preview rendering failed');

		preview.update('');
		await settleDebounce();

		expect(preview.error).toBe('');
	});

	it.each([
		false,
		true,
	])('shows fresh text after emptying, whatever the old answer does (abort honoured: %s)', async (honoursAbort) => {
		stubServer({ honoursAbort });
		await show('# First', '<h1>First</h1>');
		preview.update('# Old');
		await settleDebounce();
		preview.update('');
		preview.update('# Fresh');
		await settleDebounce();
		expect(renders.map((r) => r.markdown)).toEqual(['# First', '# Old', '# Fresh']);

		await renders[1].respond('<h1>Old</h1>');
		expect(preview.html).toBe('');
		expect(preview.rendering).toBe(true);

		await renders[2].respond('<h1>Fresh</h1>');
		expect(preview.html).toBe('<h1>Fresh</h1>');
		expect(preview.rendering).toBe(false);
	});

	it('keeps the newer text when the older answer comes last', async () => {
		preview.update('# Old');
		await settleDebounce();
		preview.update('# Fresh');
		await settleDebounce();
		await renders[1].respond('<h1>Fresh</h1>');
		await renders[0].respond('<h1>Old</h1>');

		expect(preview.html).toBe('<h1>Fresh</h1>');
	});

	it('shows nothing after the document closes, even when an answer was on its way', async () => {
		preview.update('# Old');
		await settleDebounce();
		preview.clear();
		await renders[0].respond('<h1>Old</h1>');

		expect(preview.html).toBe('');
		expect(preview.rendering).toBe(false);
	});

	it('does not render text that was still waiting when the document closed', async () => {
		preview.update('# Old');
		preview.clear();
		await settleDebounce();

		expect(renders).toHaveLength(0);
	});
});
