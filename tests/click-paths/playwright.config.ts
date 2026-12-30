import { existsSync, readFileSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import { SITE_ORIGIN, worldPlaces } from '../../scripts/local-world/world-places.ts';

const PREINSTALLED = '/opt/pw-browsers/chromium';

/** The dev server compiles each page on its first visit, so nothing answers in time there. */
const { runningSite } = worldPlaces();
if (!existsSync(runningSite) || !readFileSync(runningSite, 'utf8').startsWith('build '))
	throw new Error('First start it: bun run world:start --build');

export default defineConfig({
	testDir: '.',
	outputDir: '../../node_modules/.cache/v10r/click-paths',
	timeout: 60_000,
	expect: { timeout: 10_000 },
	fullyParallel: true,
	workers: 3,
	retries: 0,
	reporter: [['list']],
	use: {
		baseURL: SITE_ORIGIN,
		launchOptions: {
			executablePath:
				process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (existsSync(PREINSTALLED) ? PREINSTALLED : undefined),
		},
		userAgent: devices['Desktop Chrome'].userAgent,
	},
	projects: [
		{ name: 'tasks', testMatch: ['harness.spec.ts', 'click-paths.spec.ts'] },
		{ name: 'timing', testMatch: 'time-to-usable.spec.ts', dependencies: ['tasks'], workers: 1 },
	],
});
