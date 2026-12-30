import { afterEach, describe, expect, it, vi } from 'vitest';
import { memoryAllowanceLedger } from '#lib/server/http/allowance-ledger.ts';
import { configuredTranscription } from '#lib/server/http/transcription.ts';
import { siteVariables } from './world-environment.ts';
import { CHECKOUT, TRANSCRIBER_ORIGIN } from './world-places.ts';

vi.mock('$app/env/private', async () => {
	const { variables } = await import('../../src/env.ts');
	const { TRANSCRIBER_ORIGIN: standIn } = await import('./world-places.ts');
	return Object.fromEntries(Object.keys(variables).map((name) => [name, standIn]));
});
afterEach(() => vi.unstubAllGlobals());

const { TRANSCRIPTION_CLOUDFLARE_ACCOUNT_ID, TRANSCRIPTION_CLOUDFLARE_TOKEN, TRANSCRIPTION_CLOUDFLARE_PLAN } =
	siteVariables(CHECKOUT, 'build');
const account = {
	accountId: TRANSCRIPTION_CLOUDFLARE_ACCOUNT_ID,
	token: TRANSCRIPTION_CLOUDFLARE_TOKEN,
	plan: TRANSCRIPTION_CLOUDFLARE_PLAN,
};
const recording = { userId: 'ada', samples: new Uint8Array(2), language: 'en-US' };

describe('the site without the local world', () => {
	it('sends recordings to Cloudflare, whatever its variables say', async () => {
		const fetched = vi.fn(async () => Response.json({ result: { text: 'heard' } }));
		vi.stubGlobal('fetch', fetched);
		const service = configuredTranscription(account, memoryAllowanceLedger());
		expect(await service?.transcribe(recording)).toEqual({ transcript: 'heard' });
		expect(fetched).toHaveBeenCalledWith(
			expect.stringMatching(/^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/0{32}\/ai\/run\//),
			expect.anything(),
		);
	});

	it('refuses an address in the place of the account', () => {
		expect(configuredTranscription({ ...account, accountId: TRANSCRIBER_ORIGIN })).toBeNull();
	});
});
