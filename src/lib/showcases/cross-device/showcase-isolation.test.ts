import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SHOWCASE_ROOTS = [
	'src/lib/server/showcases/cross-device',
	'src/lib/showcases/cross-device',
	'src/routes/[[locale=locale]]/(public)/showcases/cross-device',
	'src/routes/api/showcases/cross-device',
	'src/lib/server/db/schema/showcase/cross-device.ts',
];

const ACCOUNT_SIGN_IN_ROOTS = [
	'src/lib/device-sign-in',
	'src/lib/server/auth/device-sign-in.ts',
	'src/lib/server/auth/device-sign-in-code.ts',
	'src/lib/server/auth/device-sign-in-session.ts',
	'src/lib/server/db/schema/auth/device-sign-in.ts',
	'src/routes/[[locale=locale]]/auth/device',
	'src/routes/[[locale=locale]]/auth/device-sign-in-copy.ts',
	'src/routes/[[locale=locale]]/auth/login/_components/DeviceSignInRequest.svelte',
	'src/routes/api/device-sign-in',
];

const SIMULATION = [
	'src/lib/showcases/cross-device/sign-in-code-simulation.ts',
	'src/routes/[[locale=locale]]/(public)/showcases/cross-device/_components/SignInCodeSimulation.svelte',
];

function sources(root: string): string[] {
	if (statSync(root).isFile()) return [root];
	return readdirSync(root, { recursive: true, encoding: 'utf8' })
		.map((entry) => join(root, entry))
		.filter((path) => /\.(ts|svelte)$/.test(path) && !path.endsWith('.test.ts') && statSync(path).isFile());
}

function offenders(roots: readonly string[], forbidden: RegExp): string[] {
	return roots.flatMap(sources).filter((path) => forbidden.test(readFileSync(path, 'utf8')));
}

describe('the cross-device showcase stays apart from real account sign-in', () => {
	it('showcase code never reaches the account sign-in server, its table or its endpoints', () => {
		expect(
			offenders(SHOWCASE_ROOTS, /server\/auth\/device-sign-in|schema\/auth\/device-sign-in|\/api\/device-sign-in/),
		).toEqual([]);
	});

	it('account sign-in code never reaches the showcase domain, its tables or its endpoints', () => {
		expect(offenders(ACCOUNT_SIGN_IN_ROOTS, /showcases\/cross-device|schema\/showcase|showcase\.cross_device/)).toEqual(
			[],
		);
	});

	it('the camera-free code simulation sends no request at all', () => {
		expect(offenders(SIMULATION, /\bfetch\(|\/api\/|XMLHttpRequest|EventSource|WebSocket|sendBeacon/)).toEqual([]);
	});
});
