import { readVoiceConfig, type VoiceConfig } from './voice-config.ts';
import { PROVISIONED_VOICE_HOSTS, type ProvisionedVoice, type VoiceArtifact } from './voice-manifest.ts';

export type ProvisioningFailure =
	| 'cancelled'
	| 'unavailable'
	| 'rate-limited'
	| 'redirected'
	| 'too-large'
	| 'integrity'
	| 'config'
	| 'storage'
	| 'source-removed'
	| 'source-blocked'
	| 'runtime-removed'
	| 'runtime-blocked';

export class ProvisioningError extends Error {
	constructor(
		readonly failure: ProvisioningFailure,
		detail: string = failure,
	) {
		super(detail);
	}
}

export interface StoredArtifact {
	bytes: Uint8Array;
	sha256: string;
}

export interface VoiceStore {
	read(url: string): Promise<StoredArtifact | null>;
	write(url: string, artifact: StoredArtifact): Promise<void>;
	clear(): Promise<boolean>;
}

export interface ArtifactProgress {
	role: VoiceArtifact['role'];
	received: number;
	total: number | null;
}

export interface ArtifactTransfer {
	role: VoiceArtifact['role'];
	host: string;
	bytes: number;
	ms: number;
}

export interface ProvisionedArtifacts {
	model: Uint8Array;
	config: VoiceConfig;
	transfers: ArtifactTransfer[];
	verifyMs: number;
}

export interface ProvisioningPlatform {
	fetch: typeof fetch;
	store: VoiceStore;
	now?: () => number;
}

export async function artifactDigest(bytes: Uint8Array): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function allowedSource(address: string): string | null {
	try {
		const url = new URL(address);
		return url.protocol === 'https:' && (PROVISIONED_VOICE_HOSTS as readonly string[]).includes(url.host)
			? url.host
			: null;
	} catch {
		return null;
	}
}

export async function readCapped(
	response: Response,
	max: number,
	onReceived: (received: number, total: number | null) => void = () => {},
): Promise<Uint8Array> {
	const announced = Number(response.headers.get('content-length'));
	const total = Number.isFinite(announced) && announced > 0 ? announced : null;
	if (total !== null && total > max) throw new ProvisioningError('too-large');
	if (!response.body) throw new ProvisioningError('unavailable', 'no body');
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let received = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		received += value.byteLength;
		if (received > max) {
			await reader.cancel();
			throw new ProvisioningError('too-large');
		}
		chunks.push(value);
		onReceived(received, total);
	}
	const bytes = new Uint8Array(received);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
}

export async function downloadArtifact(
	artifact: VoiceArtifact,
	platform: ProvisioningPlatform,
	signal: AbortSignal,
	onProgress: (progress: ArtifactProgress) => void,
): Promise<{ bytes: Uint8Array; transfer: ArtifactTransfer }> {
	const now = platform.now ?? (() => performance.now());
	if (!allowedSource(artifact.url)) throw new ProvisioningError('redirected', artifact.url);
	const started = now();
	let response: Response;
	try {
		response = await platform.fetch(artifact.url, {
			signal,
			mode: 'cors',
			credentials: 'omit',
			referrerPolicy: 'no-referrer',
			cache: 'no-store',
			redirect: 'follow',
		});
	} catch (error) {
		throw new ProvisioningError(signal.aborted ? 'cancelled' : 'unavailable', String(error));
	}
	const host = allowedSource(response.url || artifact.url);
	if (!host) throw new ProvisioningError('redirected', response.url);
	if (response.status === 429) throw new ProvisioningError('rate-limited');
	if (!response.ok) throw new ProvisioningError('unavailable', `HTTP ${response.status}`);
	let bytes: Uint8Array;
	try {
		bytes = await readCapped(response, artifact.bytes.max, (received, total) =>
			onProgress({ role: artifact.role, received, total }),
		);
	} catch (error) {
		if (error instanceof ProvisioningError) throw error;
		throw new ProvisioningError(signal.aborted ? 'cancelled' : 'unavailable', String(error));
	}
	if (artifact.bytes.expected !== null && bytes.byteLength !== artifact.bytes.expected) {
		throw new ProvisioningError('integrity', `size ${bytes.byteLength}`);
	}
	return { bytes, transfer: { role: artifact.role, host, bytes: bytes.byteLength, ms: now() - started } };
}

function parseConfig(bytes: Uint8Array, voice: ProvisionedVoice): VoiceConfig {
	let raw: unknown;
	try {
		raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
	} catch {
		throw new ProvisioningError('config');
	}
	const config = readVoiceConfig(raw, voice);
	if (!config) throw new ProvisioningError('config');
	return config;
}

async function verified(artifact: VoiceArtifact, bytes: Uint8Array, recorded?: string): Promise<string> {
	const digest = await artifactDigest(bytes);
	if (artifact.sha256 !== null && digest !== artifact.sha256) throw new ProvisioningError('integrity', digest);
	if (recorded !== undefined && digest !== recorded) throw new ProvisioningError('integrity', digest);
	return digest;
}

export async function storedVoice(
	voice: ProvisionedVoice,
	store: VoiceStore,
	now: () => number = () => performance.now(),
): Promise<ProvisionedArtifacts | null> {
	const [model, config] = await Promise.all([store.read(voice.model.url), store.read(voice.config.url)]);
	if (!model || !config) return null;
	const started = now();
	await verified(voice.model, model.bytes, model.sha256);
	await verified(voice.config, config.bytes, config.sha256);
	return { model: model.bytes, config: parseConfig(config.bytes, voice), transfers: [], verifyMs: now() - started };
}

export async function provisionVoice(
	voice: ProvisionedVoice,
	platform: ProvisioningPlatform,
	signal: AbortSignal,
	onProgress: (progress: ArtifactProgress) => void,
): Promise<ProvisionedArtifacts> {
	const now = platform.now ?? (() => performance.now());
	const config = await downloadArtifact(voice.config, platform, signal, onProgress);
	const parsed = parseConfig(config.bytes, voice);
	const model = await downloadArtifact(voice.model, platform, signal, onProgress);
	const started = now();
	const modelSha = await verified(voice.model, model.bytes);
	const configSha = await verified(voice.config, config.bytes);
	const verifyMs = now() - started;
	if (signal.aborted) throw new ProvisioningError('cancelled');
	try {
		await platform.store.write(voice.config.url, { bytes: config.bytes, sha256: configSha });
		await platform.store.write(voice.model.url, { bytes: model.bytes, sha256: modelSha });
	} catch (error) {
		await platform.store.clear().catch(() => false);
		throw new ProvisioningError('storage', String(error));
	}
	return { model: model.bytes, config: parsed, transfers: [config.transfer, model.transfer], verifyMs };
}
