import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { moduleReach } from '#lib/server/module-reach.ts';

const ROUTES = 'src/routes/api/tribe/**/+server.ts';
const TRIBE = 'src/lib/server/tribe/';
const ASKS_THE_GATE = /\b(admitTribeReader|admittedSeedIds)\(/;

const OPEN_ROUTES: Record<string, string> = {
	'src/routes/api/tribe/counts/+server.ts': 'numbers only, the same for every reader',
};

function asksTheGate(route: string): boolean {
	const own = moduleReach([route]).modules.filter(
		(file) => file === route || (file.startsWith(TRIBE) && !file.startsWith(`${TRIBE}age/`)),
	);
	return own.some((file) => ASKS_THE_GATE.test(readFileSync(file, 'utf8')));
}

describe('tribe endpoints and the age gate', () => {
	it('every endpoint asks the gate or says why it stays open', () => {
		const unguarded = globSync(ROUTES).filter((route) => !(route in OPEN_ROUTES) && !asksTheGate(route));
		expect(unguarded).toEqual([]);
	});

	it('tells an endpoint that asks from one that does not', () => {
		expect(asksTheGate('src/routes/api/tribe/age-vote/+server.ts')).toBe(true);
		expect(asksTheGate('src/routes/api/admin/tribe/age/+server.ts')).toBe(false);
	});
});
