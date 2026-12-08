import type { Plugin, ResolvedConfig } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compileOncePerBuild, forgetParaglideCompiles } from './paraglide-compile-once';

type Hook = (this: unknown, ...args: unknown[]) => unknown;

function resolved(command: 'build' | 'serve', watch: object | null = null): ResolvedConfig {
	return { command, build: { watch } } as unknown as ResolvedConfig;
}

/** Wrap a stand-in Paraglide plugin and resolve it as Vite would, once per environment. */
function environments(compile: Hook, config: ResolvedConfig, count: number, key = 'project'): Hook[] {
	const plugin: Plugin = { name: 'unplugin-paraglide-js', buildStart: compile };
	return Array.from({ length: count }, () => {
		const [wrapped] = compileOncePerBuild(plugin, key);
		(wrapped.configResolved as Hook).call({}, config);
		return wrapped.buildStart as Hook;
	});
}

afterEach(() => forgetParaglideCompiles());

describe('compileOncePerBuild', () => {
	it('compiles once for all environments of one production build', async () => {
		const compile = vi.fn(async () => undefined);
		const [ssr, client, serviceWorker] = environments(compile, resolved('build'), 3);
		await Promise.all([ssr.call({}), client.call({}), serviceWorker.call({})]);
		expect(compile).toHaveBeenCalledTimes(1);
	});

	it('compiles again for a different project in the same process', async () => {
		const compile = vi.fn(async () => undefined);
		const [a] = environments(compile, resolved('build'), 1, 'a');
		const [b] = environments(compile, resolved('build'), 1, 'b');
		await a.call({});
		await b.call({});
		expect(compile).toHaveBeenCalledTimes(2);
	});

	it('hands a failed compile to every environment', async () => {
		const compile = vi.fn(async () => {
			throw new Error('bad message');
		});
		const [ssr, client] = environments(compile, resolved('build'), 2);
		await expect(ssr.call({})).rejects.toThrow('bad message');
		await expect(client.call({})).rejects.toThrow('bad message');
	});

	it('leaves the dev server and watch builds to recompile every time', async () => {
		const compile = vi.fn(async () => undefined);
		const [dev] = environments(compile, resolved('serve'), 1);
		const [watch] = environments(compile, resolved('build', {}), 1);
		await dev.call({});
		await dev.call({});
		await watch.call({});
		await watch.call({});
		expect(compile).toHaveBeenCalledTimes(4);
	});

	it('passes the plugin context through to the compile', async () => {
		const seen: unknown[] = [];
		const context = { addWatchFile: () => undefined };
		const [only] = environments(
			function (this: unknown) {
				seen.push(this);
			},
			resolved('serve'),
			1,
		);
		await only.call(context);
		expect(seen).toEqual([context]);
	});
});
