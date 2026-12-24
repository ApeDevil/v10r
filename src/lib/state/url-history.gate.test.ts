import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(process.cwd(), 'src');

const RAW_HISTORY_WRITE = /\bhistory\.(?:push|replace)State\(([^,]*),/g;
const DEPRECATED_ROUTER_WRITE = /import\s*\{[^}]*\b(?:push|replace)State\b[^}]*\}\s*from\s*['"]\$app\/navigation['"]/;

const FRAGMENT_SECRETS_DROPPED_BY_HAND = [
	'routes/[[locale=locale]]/(public)/showcases/cross-device/+page.svelte',
	'routes/[[locale=locale]]/auth/device/+page.svelte',
];

const KNOWN_DEPRECATED_ROUTER_WRITES = ['routes/[[locale=locale]]/(public)/3d/view/+page.svelte'];

const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const sources = (readdirSync(SRC, { recursive: true }) as string[])
	.filter((path) => /\.(svelte|ts)$/.test(path) && !path.includes('.test.') && !path.startsWith('lib/paraglide/'))
	.map((path) => ({ path, source: code(readFileSync(join(SRC, path), 'utf8')) }));

describe('history writes', () => {
	it('go through goto, except where a secret fragment is dropped, which keeps the router entry', () => {
		expect(sources.length).toBeGreaterThan(1000);
		const raw = sources.flatMap(({ path, source }) =>
			[...source.matchAll(RAW_HISTORY_WRITE)].map(([, entryState]) => ({ path, entryState })),
		);
		expect(raw.map(({ path }) => path).sort()).toEqual(FRAGMENT_SECRETS_DROPPED_BY_HAND);
		expect(raw.map(({ entryState }) => entryState)).toEqual(raw.map(() => 'history.state'));
	});

	it('use the deprecated $app/navigation pushState and replaceState nowhere new', () => {
		expect(sources.filter(({ source }) => DEPRECATED_ROUTER_WRITE.test(source)).map(({ path }) => path)).toEqual(
			KNOWN_DEPRECATED_ROUTER_WRITES,
		);
	});
});
