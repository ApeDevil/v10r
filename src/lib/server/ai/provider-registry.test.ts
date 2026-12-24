import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EncryptionError } from '#lib/server/security/index.ts';

const owner = vi.hoisted(() => ({ listProviderConnections: vi.fn(), getEncryptionKeyRing: vi.fn() }));

vi.mock('#lib/server/db/index.ts', () => ({ db: {} }));
vi.mock('#lib/server/db/ai/provider-connections.ts', () => ({
	listProviderConnections: owner.listProviderConnections,
}));
vi.mock('#lib/server/security/index.ts', async (original) => ({
	...(await original<typeof import('#lib/server/security/index.ts')>()),
	getEncryptionKeyRing: owner.getEncryptionKeyRing,
}));

const { loadEmbeddingConnection, loadProviderRegistry } = await import('./index');

const ENVIRONMENT_KEYS = ['GROQ_API_KEY', 'OPENAI_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY', 'GEMINI_API_KEY'];

beforeEach(() => {
	for (const name of ENVIRONMENT_KEYS) vi.stubEnv(name, 'key-from-the-environment');
	owner.listProviderConnections.mockReset().mockResolvedValue([]);
	owner.getEncryptionKeyRing.mockReset().mockImplementation(() => {
		throw new EncryptionError('invalid_key', 'no key ring');
	});
});
afterEach(() => vi.unstubAllEnvs());

describe('provider registry owner', () => {
	it.each([
		['registry', loadProviderRegistry],
		['embedding connection', loadEmbeddingConnection],
	])('an unreadable table fails the %s read instead of reading as nothing configured', async (_name, load) => {
		const cause = new Error('relation does not exist');
		owner.listProviderConnections.mockRejectedValue(cause);
		await expect(load()).rejects.toMatchObject({ code: 'SETTINGS_UNREADABLE', cause });
	});

	it('a saved key nobody can open degrades the registry while the environment holds keys', async () => {
		owner.listProviderConnections.mockResolvedValue([
			{ provider: 'google', enabled: true, modelId: 'gemini-2.5-flash', apiKeyCiphertext: 'sealed', isDefault: true },
		]);
		const registry = await loadProviderRegistry();
		expect(registry).toMatchObject({ degraded: true, defaultProviderId: null });
		expect(registry.entries.find((entry) => entry.id === 'google')?.keyStatus).toBe('undecryptable');
		expect(registry.entries.filter((entry) => entry.configured || entry.getInstance())).toEqual([]);
	});

	it('no saved connection stays unconfigured while the environment holds keys', async () => {
		const registry = await loadProviderRegistry();
		expect(registry.degraded).toBe(false);
		expect(registry.entries.length).toBeGreaterThan(0);
		expect(registry.entries.filter((entry) => entry.configured || entry.getInstance())).toEqual([]);
	});

	it('a key-ring failure of another kind is not read as a missing ring', async () => {
		owner.getEncryptionKeyRing.mockImplementation(() => {
			throw new TypeError('broken key ring');
		});
		await expect(loadProviderRegistry()).rejects.toThrow('broken key ring');
	});
});
