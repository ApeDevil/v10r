/**
 * Paraglide compiles the messages once per production build instead of once per environment.
 *
 * `vite build` builds three environments in one process: `ssr`, `client` and SvelteKit's
 * `serviceWorker`. Paraglide's Vite plugin compiles the inlang project in every environment's
 * `buildStart`, and the compile does not cut off early when nothing changed: it reads and
 * compiles every message again, then finds there is nothing new to write. Measured on a
 * production build (#65): 6.1 s in `ssr`, about 5 s in `client`, 5.1 s in `serviceWorker`,
 * where it was 99 % of that environment's build.
 *
 * Within one non-watch build nothing can change the messages between environments, so the
 * first compile's result holds for all of them. This keeps that one compile and lets the
 * later environments wait for it. Development (`vite dev`) and `vite build --watch` keep
 * Paraglide's own behaviour untouched: there a message edit must recompile.
 *
 * The memo lives on `globalThis`, per process, keyed by the compiler options: Vite may load
 * the config more than once in a process, and each load evaluates this module anew.
 * A failed compile is not memoized as a success: its rejection reaches every environment.
 */
import type { Plugin } from 'vite';

type BuildStartHook = (this: unknown, ...args: unknown[]) => unknown;

const MEMO = Symbol.for('v10r.paraglide-compile-once');

function memo(): Map<string, Promise<unknown>> {
	const holder = globalThis as { [MEMO]?: Map<string, Promise<unknown>> };
	holder[MEMO] ??= new Map();
	return holder[MEMO];
}

/** Test seam: forget every compile this process memoized. */
export function forgetParaglideCompiles(): void {
	memo().clear();
}

/**
 * Wrap Paraglide's Vite plugin(s) so a production build compiles once.
 * `key` names the compile (the compiler options serialized), so two different projects
 * in one process never share a result.
 */
export function compileOncePerBuild(plugins: Plugin | Plugin[], key: string): Plugin[] {
	return (Array.isArray(plugins) ? plugins : [plugins]).map((plugin) => {
		const original = plugin.buildStart;
		if (!original) return plugin;
		const handler = (typeof original === 'function' ? original : original.handler) as BuildStartHook;
		let onePass = false;
		return {
			...plugin,
			configResolved(config) {
				onePass = config.command === 'build' && !config.build.watch;
				const own = plugin.configResolved;
				const ownHandler = typeof own === 'function' ? own : own?.handler;
				return ownHandler?.call(this, config);
			},
			buildStart(this: unknown, ...args: unknown[]) {
				if (!onePass) return handler.apply(this, args);
				const compiles = memo();
				let compile = compiles.get(key);
				if (!compile) {
					compile = Promise.resolve(handler.apply(this, args));
					compiles.set(key, compile);
				}
				return compile;
			},
		} as Plugin;
	});
}
