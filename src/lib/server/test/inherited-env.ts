/**
 * SvelteKit fills `$app/env/private` from `.env` and the shell when Vitest starts, before
 * `vitest.setup.ts` erases anything. A test that spreads the original module into its mock would
 * get the machine's credentials back, so under test the original reads the erased `process.env`.
 */
import type { Plugin } from 'vite';
import { variables } from '../../../env.ts';

/** SvelteKit aliases `$app/env/private` to this file before any plugin can resolve it. */
const PRIVATE_ENV_MODULE = '/@sveltejs/kit/src/runtime/app/env/private/index.js';

export function withoutInheritedEnv(): Plugin {
	return {
		name: 'v10r:without-inherited-env',
		enforce: 'pre',
		load: (id) =>
			id.replaceAll('\\', '/').endsWith(PRIVATE_ENV_MODULE)
				? Object.keys(variables)
						.map((name) => `export const ${name} = process.env.${name};`)
						.join('\n')
				: null,
	};
}
