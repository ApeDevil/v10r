import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CALLER_CLASSES, isSeamBound, RESOURCE_ALLOWANCES, RESOURCE_OPERATIONS } from './resource-allowances';

const ROOT = process.cwd();
const DOMAIN = join(ROOT, 'src/lib/server/entitlement');

describe('RESOURCE_ALLOWANCES', () => {
	it('decides every operation for every caller class', () => {
		for (const operation of RESOURCE_OPERATIONS) {
			expect(Object.keys(RESOURCE_ALLOWANCES[operation]).sort()).toEqual([...CALLER_CLASSES].sort());
		}
	});

	it('keeps public reading open to everyone: access to knowledge is never an entitlement', () => {
		for (const callerClass of CALLER_CLASSES) {
			expect(RESOURCE_ALLOWANCES['public-reading'][callerClass]).toEqual({ verdict: 'open' });
		}
	});

	it('gives the entitled level nothing beyond the registered one until the owner decides otherwise', () => {
		for (const operation of RESOURCE_OPERATIONS) {
			expect(RESOURCE_ALLOWANCES[operation].entitled).toEqual(RESOURCE_ALLOWANCES[operation].registered);
		}
	});

	it('names an enforcing file that exists for every bound the seam does not run', () => {
		for (const operation of RESOURCE_OPERATIONS) {
			for (const allowance of Object.values(RESOURCE_ALLOWANCES[operation])) {
				if (allowance.verdict !== 'bounded') continue;
				for (const bound of allowance.bounds) {
					if (!isSeamBound(bound)) expect(existsSync(join(ROOT, bound.enforcedBy)), bound.enforcedBy).toBe(true);
				}
			}
		}
	});

	it('names a file that reads the very limit the table states, not merely one that exists', () => {
		const limitRead = new Map([
			['src/lib/server/http/render-budget.hook.ts', /renderBudget|DYNAMIC_RENDER_BUDGET/i],
			['src/lib/server/ai/guard.ts', /RATE_LIMIT_MAX/],
			['src/lib/server/ai/budget.ts', /DAILY_TOKEN_CAP[\s\S]*SITE_DAILY_TOKEN_CAP/],
		]);
		const enforcing = new Set(
			RESOURCE_OPERATIONS.flatMap((operation) =>
				Object.values(RESOURCE_ALLOWANCES[operation]).flatMap((allowance) =>
					allowance.verdict === 'bounded'
						? allowance.bounds.flatMap((bound) => (isSeamBound(bound) ? [] : [bound.enforcedBy]))
						: [],
				),
			),
		);
		expect([...enforcing].sort()).toEqual([...limitRead.keys()].sort());
		for (const [path, limit] of limitRead) expect(readFileSync(join(ROOT, path), 'utf8'), path).toMatch(limit);
	});

	it('never couples an allowance to analytics consent', () => {
		const sources = readdirSync(DOMAIN)
			.filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
			.map((name) => readFileSync(join(DOMAIN, name), 'utf8'));
		for (const source of sources) expect(source).not.toMatch(/consent/i);
	});
});
