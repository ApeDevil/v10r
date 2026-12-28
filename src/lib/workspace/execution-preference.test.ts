import { afterEach, expect, it, vi } from 'vitest';
import { preferExecutionPolicy, preferredExecutionPolicy } from './execution-preference.ts';

function pretendStorage() {
	const kept = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => kept.set(key, value),
		removeItem: (key: string) => kept.delete(key),
	});
	return kept;
}

afterEach(() => vi.unstubAllGlobals());

it('runs nothing remotely until the person wants to be asked, and again after they take it back', () => {
	const kept = pretendStorage();
	expect(preferredExecutionPolicy()).toEqual({ remote: 'never' });
	expect(preferExecutionPolicy({ remote: 'ask' })).toEqual({ remote: 'ask' });
	expect(preferredExecutionPolicy()).toEqual({ remote: 'ask' });
	expect(preferExecutionPolicy({ remote: 'never' })).toEqual({ remote: 'never' });
	expect([...kept]).toEqual([]);
});

it('takes any other stored value, and a browser without storage, as never', () => {
	const kept = pretendStorage();
	expect(preferExecutionPolicy({ remote: 'ask' }).remote).toBe('ask');
	for (const key of kept.keys()) kept.set(key, 'always');
	expect(preferredExecutionPolicy()).toEqual({ remote: 'never' });
	vi.stubGlobal('localStorage', undefined);
	expect(preferredExecutionPolicy()).toEqual({ remote: 'never' });
	expect(preferExecutionPolicy({ remote: 'ask' })).toEqual({ remote: 'never' });
});
