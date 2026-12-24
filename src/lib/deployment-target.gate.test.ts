import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/db/index.ts', () => ({ db: {} }));

const { jobs } = await import('./server/jobs/index');

const ROOT = process.cwd();
const ROUTES = join(ROOT, 'src', 'routes');
const LONGEST_FUNCTION_SECONDS = 90;

const viteConfig = readFileSync(join(ROOT, 'vite.config.ts'), 'utf8');
const target = viteConfig.match(
	/adapter: adapter\(\{ runtime: '([^']+)', regions: \[([^\]]*)\], maxDuration: (\d+) \}\)/,
);
const crons = (
	JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8')) as { crons: { path: string; schedule: string }[] }
).crons;

const routeConfigs = (readdirSync(ROUTES, { recursive: true }) as string[])
	.filter((path) => /\+[a-z.]*\.ts$/.test(path) && !path.includes('.test.'))
	.flatMap((path) => {
		const config = readFileSync(join(ROUTES, path), 'utf8').match(/export const config\b[^=]*=\s*\{([^}]*)\}/)?.[1];
		return config === undefined ? [] : [{ path, config }];
	});

const cronJob = (path: string) => path.replace('/api/cron/', '');
const everyDay = (schedule: string) => /^\d+ \d+ \* \* \*$/.test(schedule);

describe('deployment target', () => {
	it('is one Node runtime in one region with a default function duration', () => {
		expect(viteConfig).toContain("import adapter from '@sveltejs/adapter-vercel';");
		expect(target?.slice(1)).toEqual(['nodejs22.x', "'fra1'", '30']);
	});

	it('is the same for every route: an override changes the duration, never the runtime or the region', () => {
		expect(routeConfigs.length).toBeGreaterThan(5);
		for (const { path, config } of routeConfigs) {
			expect(config.match(/runtime: '([^']+)'/)?.[1] ?? target?.[1], path).toBe(target?.[1]);
			expect(config, path).not.toMatch(/regions|split|isr/);
			const seconds = Number(config.match(/maxDuration: (\d+)/)?.[1] ?? target?.[3]);
			expect(seconds, path).toBeGreaterThan(0);
			expect(seconds, path).toBeLessThanOrEqual(LONGEST_FUNCTION_SECONDS);
		}
	});
});

describe('scheduled work', () => {
	it('has one daily cron for the sweep and one for each standalone job, and none that answers 404', () => {
		const standalone = Object.keys(jobs).filter((slug) => jobs[slug].standalone);
		expect(standalone.length).toBeGreaterThan(0);
		expect(crons.map(({ path }) => cronJob(path)).sort()).toEqual(['due', ...standalone].sort());
		expect(crons.filter(({ schedule }) => !everyDay(schedule))).toEqual([]);
		expect(existsSync(join(ROUTES, 'api/cron/due/+server.ts'))).toBe(true);
		expect(existsSync(join(ROUTES, 'api/cron/[job]/+server.ts'))).toBe(true);
	});
});
