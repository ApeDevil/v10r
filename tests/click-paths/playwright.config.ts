import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import { SITE_ORIGIN } from '../../scripts/local-world/world-places.ts';

const PREINSTALLED = '/opt/pw-browsers/chromium';

export default defineConfig({
	testDir: '.',
	globalSetup: './require-build.ts',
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
