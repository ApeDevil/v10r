import { readFileSync } from 'node:fs';
import adapterVercel from '@sveltejs/adapter-vercel';
import { build } from 'vite';
import { describe, expect, it } from 'vitest';
import { buildsForPersistentHost } from './persistent-host-build.ts';

const SCHEDULERS = ['#lib/server/jobs/scheduler.ts', '#lib/server/jobs/delivery-scheduler.ts'];
const HOOKS_ENTRY = 'virtual:scheduler-boot';

function schedulerBoot(): string {
	const hooks = readFileSync('src/hooks.server.ts', 'utf8');
	const boot = hooks.match(/^if \([^\n]*platform\.persistent\) \{\n(?:\tawait import\([^\n]*\);\n)+\}/m)?.[0];
	if (!boot) throw new Error('hooks.server.ts no longer boots the schedulers behind platform.persistent');
	return boot;
}

async function importsAfterBuild(boot: string, persistentHostBuild: boolean): Promise<string[]> {
	const output = await build({
		configFile: false,
		envFile: false,
		logLevel: 'silent',
		mode: 'production',
		define: { PERSISTENT_HOST_BUILD: JSON.stringify(persistentHostBuild), 'import.meta.env.DEV': 'false' },
		plugins: [
			{
				name: 'scheduler-boot',
				resolveId: (id) => (id === HOOKS_ENTRY ? id : null),
				load: (id) =>
					id === HOOKS_ENTRY ? `import { platform } from '#lib/server/platform/index.ts';\n${boot}` : null,
			},
		],
		build: {
			write: false,
			ssr: true,
			rolldownOptions: { input: HOOKS_ENTRY, external: [/^#lib\//] },
		},
	});
	const outputs = Array.isArray(output) ? output : [output];
	const code = outputs
		.flatMap((result) => ('output' in result ? result.output : []))
		.map((file) => (file.type === 'chunk' ? file.code : ''))
		.join('\n');
	return SCHEDULERS.filter((scheduler) => code.includes(scheduler));
}

describe('in-process schedulers in a build', () => {
	it('takes the Vercel adapter for a serverless host and any other for a persistent one', () => {
		expect(buildsForPersistentHost(adapterVercel())).toBe(false);
		expect(buildsForPersistentHost({ name: '@sveltejs/adapter-node' })).toBe(true);
	});

	it('leaves the scheduler imports out of a serverless build', async () => {
		expect(await importsAfterBuild(schedulerBoot(), false)).toEqual([]);
	});

	it('keeps them in a persistent-host build', async () => {
		expect(await importsAfterBuild(schedulerBoot(), true)).toEqual(SCHEDULERS);
	});

	it('shows that a run-time condition alone keeps the imports, so function tracing copies them', async () => {
		const runtimeOnly = schedulerBoot().replace(/^if \(.*\) \{$/m, 'if (platform.persistent) {');
		expect(await importsAfterBuild(runtimeOnly, false)).toEqual(SCHEDULERS);
	});
});
