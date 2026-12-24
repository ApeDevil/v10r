import { apiFetch } from '#lib/api.ts';
import { readApiData } from '#lib/components/desk/read-api-data.ts';

export const PREVIEW_DEBOUNCE_MS = 300;

export class MarkdownPreview {
	html = $state('');
	rendering = $state(false);
	error = $state('');
	#timer: ReturnType<typeof setTimeout> | undefined;
	#request: AbortController | null = null;

	update(markdown: string) {
		clearTimeout(this.#timer);
		if (markdown.trim()) this.#timer = setTimeout(() => this.#render(markdown), PREVIEW_DEBOUNCE_MS);
		else this.clear();
	}

	clear() {
		this.cancel();
		this.html = '';
		this.error = '';
		this.rendering = false;
	}

	cancel() {
		clearTimeout(this.#timer);
		this.#request?.abort();
		this.#request = null;
	}

	async #render(markdown: string) {
		this.cancel();
		const request = new AbortController();
		this.#request = request;
		this.rendering = true;
		this.error = '';

		try {
			const res = await apiFetch('/api/blog/preview', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ markdown }),
				signal: request.signal,
			});
			const { html } = await readApiData<{ html: string }>(res, 'Preview failed');
			if (this.#request === request) this.html = html;
		} catch (e) {
			if (this.#request === request) this.error = e instanceof Error ? e.message : 'Preview failed';
		} finally {
			if (this.#request === request) this.rendering = false;
		}
	}
}
