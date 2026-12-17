import { ProvisioningError, readCapped } from './provisioning.ts';
import { SOURCE_HOST } from './voice-manifest.ts';

export interface CorrespondingSource {
	name: string;
	repository: string;
	commit: string;
}

export const RUNTIME_SOURCES: readonly CorrespondingSource[] = [
	{
		name: 'piper-phonemize',
		repository: 'wide-video/piper-phonemize',
		commit: 'cfff8e52ebaea37c7e953ae2d06b174acb827ac4',
	},
	{ name: 'eSpeak NG library', repository: 'rhasspy/espeak-ng', commit: '0f65aa301e0d6bae5e172cc74197d32a6182200f' },
	{ name: 'eSpeak NG data', repository: 'rhasspy/espeak-ng', commit: '8593723f10cfd9befd50de447f14bf0a9d2a14a4' },
];

export const SOURCE_RESPONSE_MAX = 65_536;

const REMOVED_STATUSES = new Set([404, 410, 422]);

export function sourcePage(source: CorrespondingSource): string {
	return `https://github.com/${source.repository}/tree/${source.commit}`;
}

function sourceCheckUrl(source: CorrespondingSource): string {
	return `https://${SOURCE_HOST}/repos/${source.repository}/git/commits/${source.commit}`;
}

async function checkSource(source: CorrespondingSource, fetcher: typeof fetch, signal: AbortSignal): Promise<void> {
	let response: Response;
	try {
		response = await fetcher(sourceCheckUrl(source), {
			signal,
			mode: 'cors',
			credentials: 'omit',
			referrerPolicy: 'no-referrer',
			cache: 'no-store',
			headers: { accept: 'application/vnd.github+json' },
		});
	} catch (error) {
		throw new ProvisioningError(signal.aborted ? 'cancelled' : 'source-blocked', String(error));
	}
	if (REMOVED_STATUSES.has(response.status)) throw new ProvisioningError('source-removed', source.name);
	if (!response.ok) throw new ProvisioningError('source-blocked', `HTTP ${response.status}`);
	let body: unknown;
	try {
		body = JSON.parse(new TextDecoder().decode(await readCapped(response, SOURCE_RESPONSE_MAX)));
	} catch (error) {
		throw new ProvisioningError(signal.aborted ? 'cancelled' : 'source-blocked', String(error));
	}
	if ((body as { sha?: unknown } | null)?.sha !== source.commit) {
		throw new ProvisioningError('source-blocked', `${source.name} answered another commit`);
	}
}

export async function checkCorrespondingSources(fetcher: typeof fetch, signal: AbortSignal): Promise<void> {
	for (const source of RUNTIME_SOURCES) await checkSource(source, fetcher, signal);
}
