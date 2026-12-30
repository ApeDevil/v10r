import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { variables as declared } from '../../src/env.ts';
import { outsideAddresses } from './outside-addresses.ts';
import { BRIDGE_ORIGIN, DATABASE_PASSWORD, SITE_ORIGIN } from './world-places.ts';

export type SiteMode = 'dev' | 'build';

export const ADMIN_ID = 'resident-admin';
const KEPT_FROM_THE_SHELL = ['PATH', 'HOME', 'LANG', 'TMPDIR'];
const HEAP = '--max-old-space-size=8192';

const placeholders = (checkout: string) =>
	parseEnv(readFileSync(join(checkout, '.env.placeholder'), 'utf8')) as Record<string, string>;

export function siteVariables(checkout: string, mode: SiteMode): Record<string, string> {
	return {
		...placeholders(checkout),
		BETTER_AUTH_URL: SITE_ORIGIN,
		ADMIN_USER_ID: ADMIN_ID,
		NEON_DATABASE_URL_PROD: `postgres://postgres:${DATABASE_PASSWORD}@localhost/postgres`,
		UPSTASH_REDIS_REST_URL: BRIDGE_ORIGIN,
		UPSTASH_REDIS_REST_TOKEN: 'local',
		TRANSCRIPTION_CLOUDFLARE_ACCOUNT_ID: '0'.repeat(32),
		TRANSCRIPTION_CLOUDFLARE_TOKEN: 'local',
		TRANSCRIPTION_CLOUDFLARE_PLAN: 'workers-free',
		...(mode === 'build' ? { NODE_ENV: 'production', VERCEL: '1', VERCEL_ENV: 'production' } : {}),
	};
}

/** Built without a database or Redis, as a deployment is. */
export const buildVariables = (checkout: string): Record<string, string> => ({
	...placeholders(checkout),
	BETTER_AUTH_URL: SITE_ORIGIN,
	NODE_ENV: 'production',
});

export function processEnvironment(variables: Record<string, string>, preload?: string): Record<string, string> {
	const kept = KEPT_FROM_THE_SHELL.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : []));
	return {
		...Object.fromEntries(kept),
		...variables,
		NODE_OPTIONS: preload ? `${HEAP} --import ${preload}` : HEAP,
	};
}

function configuredVariables(checkout: string, shell: NodeJS.ProcessEnv): [source: string, Record<string, string>][] {
	const files = readdirSync(checkout).filter((name) => /^\.env(\.|$)/.test(name) && name !== '.env.example');
	return [
		[
			'the shell',
			Object.fromEntries(Object.keys(declared).flatMap((name) => (shell[name] ? [[name, shell[name]]] : []))),
		],
		...files
			.filter((name) => existsSync(join(checkout, name)))
			.map((name): [string, Record<string, string>] => [
				name,
				parseEnv(readFileSync(join(checkout, name), 'utf8')) as Record<string, string>,
			]),
	];
}

/** Names each variable and where it is set, never its value: an address can carry a password. */
export function refuseOutsideAddresses(checkout: string, shell: NodeJS.ProcessEnv = process.env): void {
	const found = [
		...configuredVariables(checkout, shell),
		['the local world itself', siteVariables(checkout, 'dev')] as const,
	].flatMap(([source, variables]) => outsideAddresses(variables).map((name) => `${name} (${source})`));
	if (found.length > 0) {
		throw new Error(`Not started: these addresses point outside this machine: ${found.join(', ')}.`);
	}
}
