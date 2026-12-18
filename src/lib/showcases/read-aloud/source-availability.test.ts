import { describe, expect, it, vi } from 'vitest';
import { checkCorrespondingSources, RUNTIME_SOURCES, sourcePage } from './source-availability.ts';

const commitOf = (url: string) => url.split('/').at(-1) ?? '';
const answering = (respond: (url: string) => Response | Promise<Response>) =>
	vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => respond(String(input)));

describe('corresponding source availability', () => {
	it('confirms every pinned upstream commit, anonymously and without a referrer', async () => {
		const fetcher = answering((url) => Response.json({ sha: commitOf(url) }));
		await checkCorrespondingSources(fetcher as unknown as typeof fetch, new AbortController().signal);
		expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual(
			RUNTIME_SOURCES.map((source) => `https://api.github.com/repos/${source.repository}/git/commits/${source.commit}`),
		);
		expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
			mode: 'cors',
			credentials: 'omit',
			referrerPolicy: 'no-referrer',
			cache: 'no-store',
		});
	});

	it('names the exact upstream commit pages', () => {
		expect(RUNTIME_SOURCES.map(sourcePage)).toEqual([
			'https://github.com/wide-video/piper-phonemize/tree/cfff8e52ebaea37c7e953ae2d06b174acb827ac4',
			'https://github.com/rhasspy/espeak-ng/tree/0f65aa301e0d6bae5e172cc74197d32a6182200f',
			'https://github.com/rhasspy/espeak-ng/tree/8593723f10cfd9befd50de447f14bf0a9d2a14a4',
		]);
	});

	it('reports a commit GitHub no longer has as removed, and stops at it', async () => {
		for (const status of [404, 410, 422]) {
			const fetcher = answering(() => new Response(null, { status }));
			await expect(
				checkCorrespondingSources(fetcher as unknown as typeof fetch, new AbortController().signal),
			).rejects.toMatchObject({ failure: 'source-removed' });
			expect(fetcher).toHaveBeenCalledTimes(1);
		}
	});

	it('reports blocked, rate-limited, failing or unexpected answers as unverifiable, not as removed', async () => {
		const answers: (() => Response | Promise<Response>)[] = [
			() => new Response(null, { status: 403 }),
			() => new Response(null, { status: 429 }),
			() => new Response(null, { status: 503 }),
			() => Response.json({ sha: 'another' }),
			() => new Response('not json'),
			() => new Response('x'.repeat(70_000)),
			() => Promise.reject(new TypeError('Failed to fetch')),
		];
		for (const answer of answers) {
			await expect(
				checkCorrespondingSources(answering(answer) as unknown as typeof fetch, new AbortController().signal),
			).rejects.toMatchObject({ failure: 'source-blocked' });
		}
	});

	it('reports a cancelled check as cancelled', async () => {
		const download = new AbortController();
		const fetcher = answering(() => {
			download.abort();
			return Promise.reject(new DOMException('aborted', 'AbortError'));
		});
		await expect(checkCorrespondingSources(fetcher as unknown as typeof fetch, download.signal)).rejects.toMatchObject({
			failure: 'cancelled',
		});
	});
});
