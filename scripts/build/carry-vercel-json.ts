/**
 * Carry `vercel.json`'s crons and headers into the Build Output config (`.vercel/output/config.json`).
 *
 * Production ships as a prebuilt upload from maki (`vr dp` → `vercel deploy --prebuilt --prod`,
 * `docs/stack/ops/shipping.md` → Deploy). A prebuilt upload never reads `vercel.json`: only
 * `vercel build` translates it, and `@sveltejs/adapter-vercel` writes routes only (it validates the
 * cron paths, then leaves them out). Without this step the first upload would drop both daily crons
 * and the service worker's `no-cache` header without a word (Densho lost its cron that way,
 * 2026-09-07).
 *
 * Runs after `vite build` as part of `bun run build`. Idempotent: an entry already present is not
 * added twice. A header `source` must be a literal path; a pattern (`:param`, `(...)`, `*`) would
 * need Vercel's own translation, so it fails the build instead of shipping a guess.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export interface Cron {
	path: string;
	schedule: string;
}

export interface HeaderRule {
	source: string;
	headers: { key: string; value: string }[];
}

/** A route condition: `value` is a regular expression the whole value must match. */
export interface RouteCondition {
	type: 'header' | 'cookie' | 'query';
	key: string;
	value?: string;
}

export interface BuildOutputRoute {
	src?: string;
	dest?: string;
	status?: number;
	headers?: Record<string, string>;
	has?: RouteCondition[];
	missing?: RouteCondition[];
	continue?: boolean;
	handle?: string;
	[key: string]: unknown;
}

export interface BuildOutputConfig {
	version: number;
	routes?: BuildOutputRoute[];
	overrides?: Record<string, { path: string }>;
	crons?: Cron[];
	[key: string]: unknown;
}

export interface VercelJson {
	crons?: Cron[];
	headers?: HeaderRule[];
	[key: string]: unknown;
}

const LITERAL_PATH = /^\/[A-Za-z0-9._~/-]*$/;

/** `/service-worker.js` → `^/service-worker\.js$`, the route `vercel build` writes for a literal source. */
export function literalSourceToRouteSrc(source: string): string {
	if (!LITERAL_PATH.test(source)) {
		throw new Error(
			`vercel.json header source "${source}" is a pattern; only literal paths are carried into a prebuilt deploy`,
		);
	}
	return `^${source.replace(/[.]/g, '\\.')}$`;
}

/** A new config with the crons appended and one header route per rule placed first. */
export function carryVercelJson(config: BuildOutputConfig, vercelJson: VercelJson): BuildOutputConfig {
	const routes = [...(config.routes ?? [])];
	const headerRoutes: BuildOutputRoute[] = [];
	for (const rule of vercelJson.headers ?? []) {
		const src = literalSourceToRouteSrc(rule.source);
		if (routes.some((route) => route.src === src && route.headers && route.continue)) continue;
		headerRoutes.push({
			src,
			headers: Object.fromEntries(rule.headers.map((header) => [header.key, header.value])),
			continue: true,
		});
	}

	const crons = [...(config.crons ?? [])];
	for (const cron of vercelJson.crons ?? []) {
		if (crons.some((known) => known.path === cron.path && known.schedule === cron.schedule)) continue;
		crons.push({ path: cron.path, schedule: cron.schedule });
	}

	const carried: BuildOutputConfig = { ...config, routes: [...headerRoutes, ...routes] };
	if (crons.length > 0) carried.crons = crons;
	return carried;
}

if (import.meta.main) {
	const configPath = '.vercel/output/config.json';
	if (!existsSync(configPath)) {
		throw new Error(`${configPath} is missing: run vite build with adapter-vercel first`);
	}
	const config = JSON.parse(readFileSync(configPath, 'utf-8')) as BuildOutputConfig;
	const vercelJson = JSON.parse(readFileSync('vercel.json', 'utf-8')) as VercelJson;
	const carried = carryVercelJson(config, vercelJson);
	writeFileSync(configPath, `${JSON.stringify(carried, null, '\t')}\n`);
	console.log(
		`carry-vercel-json: ${carried.crons?.length ?? 0} cron(s), ${vercelJson.headers?.length ?? 0} header rule(s) in ${configPath}`,
	);
}
