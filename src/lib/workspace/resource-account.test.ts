import { describe, expect, it } from 'vitest';
import { consentTo, decideExecution, type RemoteDisclosure } from './execution-policy.ts';
import { newDocumentId, newProjectId } from './identity.ts';
import { type AllowancePlan, createResourceAccount } from './resource-account.ts';
import { admitResources, remainingResource } from './resource-policy.ts';

const plan = (changes: Partial<AllowancePlan> = {}): AllowancePlan => ({
	resource: 'compute-seconds',
	included: 100,
	resets: 'monthly',
	basis: 'example',
	usedBasis: 'example',
	...changes,
});
const compute = (amount: number) => [{ resource: 'compute-seconds' as const, amount }];

function opened(plans: AllowancePlan[] = [plan()], start = '2027-01-31T23:00:00Z') {
	const clock = { at: Date.parse(start), available: true };
	const account = createResourceAccount({ plans, now: () => clock.at, available: () => clock.available });
	const [first] = plans;
	const used = () => account.usage().find(({ resource }) => resource === first.resource)?.used;
	return { account, clock, used, wait: (hours: number) => (clock.at += hours * 3_600_000) };
}

describe('counting a run once', () => {
	it('sets the estimate aside, then counts what was used', () => {
		const { account } = opened();
		expect(account.hold('run-1', compute(30))).toBe('held');
		expect(account.usage()).toEqual([
			{
				resource: 'compute-seconds',
				owner: 'service',
				included: 100,
				used: 30,
				held: 30,
				resetsAt: '2027-02-01T00:00:00.000Z',
				basis: 'example',
				usedBasis: 'example',
			},
		]);
		expect(account.settle('run-1', compute(12))).toBe('settled');
		expect(account.usage()[0]).toMatchObject({ used: 12, held: 0 });
		expect(remainingResource(account.usage()[0])).toEqual({ state: 'within', remaining: 88 });
	});

	it('counts nothing again when a request is repeated, before or after the run ended', () => {
		const { account, used } = opened();
		account.hold('run-1', compute(30));
		expect(account.hold('run-1', compute(30))).toBe('repeated');
		expect(used()).toBe(30);
		account.settle('run-1', compute(12));
		expect(account.settle('run-1', compute(20))).toBe('repeated');
		expect(account.hold('run-1', compute(30))).toBe('repeated');
		expect(used()).toBe(12);
	});

	it('refuses the identity of one run for another', () => {
		const { account, used } = opened();
		account.hold('run-1', compute(30));
		expect(account.hold('run-1', compute(31))).toBe('run-reused');
		expect(used()).toBe(30);
	});

	it('never counts more than was agreed to, and counts the estimate when the use is not reported', () => {
		const { account, used } = opened();
		account.hold('too-long', compute(10));
		account.settle('too-long', compute(500));
		expect(used()).toBe(10);
		account.hold('silent', compute(10));
		account.settle('silent', []);
		account.hold('nonsense', compute(10));
		account.settle('nonsense', compute(Number.NaN));
		expect(used()).toBe(30);
		account.hold('did-nothing', compute(10));
		account.settle('did-nothing', compute(0));
		expect(used()).toBe(30);
		expect(account.settle('never-held', compute(1))).toBe('missing');
	});

	it('leaves no room for two runs that only fit one at a time', () => {
		const { account, used } = opened();
		expect(account.hold('run-1', compute(60))).toBe('held');
		expect(account.hold('run-2', compute(60))).toBe('exhausted');
		expect(used()).toBe(60);
		account.settle('run-1', compute(5));
		expect(account.hold('run-2', compute(60))).toBe('held');
	});
});

describe('resets', () => {
	it('starts again with the month, and counts a run where it began', () => {
		const { account, used, wait } = opened();
		account.hold('over-midnight', compute(90));
		wait(2);
		expect(used()).toBe(0);
		expect(account.usage()[0].resetsAt).toBe('2027-03-01T00:00:00.000Z');
		account.settle('over-midnight', compute(80));
		expect(used()).toBe(0);
		expect(account.hold('over-midnight', compute(90))).toBe('repeated');
		expect(used()).toBe(0);
	});

	it('needs room in the day and in the month', () => {
		const { account, wait } = opened(
			[plan({ included: 50, resets: 'daily' }), plan({ included: 70 })],
			'2027-01-10T12:00Z',
		);
		expect(account.hold('monday', compute(50))).toBe('held');
		expect(account.hold('too-much-today', compute(1))).toBe('exhausted');
		wait(24);
		expect(account.usage().map(({ used }) => used)).toEqual([0, 50]);
		expect(account.hold('too-much-this-month', compute(21))).toBe('exhausted');
		expect(account.hold('fits-both', compute(20))).toBe('held');
	});

	it('remembers a run for one more period, and forever where nothing resets', () => {
		const monthly = opened();
		monthly.account.hold('old', compute(1));
		monthly.wait(24 * 40);
		monthly.account.hold('new', compute(1));
		expect(monthly.account.hold('old', compute(1))).toBe('held');

		const once = opened([plan({ resets: 'never' })]);
		once.account.hold('old', compute(1));
		once.wait(24 * 4000);
		once.account.hold('new', compute(1));
		expect(once.account.hold('old', compute(1))).toBe('repeated');
		expect(once.account.usage()[0]).toMatchObject({ used: 2, resetsAt: null });
	});
});

describe('allowances', () => {
	it('shows use over a smaller allowance and admits nothing new until it fits', () => {
		const { account } = opened();
		account.hold('run-1', compute(60));
		account.setPlans([plan({ included: 40 })]);
		expect(remainingResource(account.usage()[0])).toEqual({ state: 'over', by: 20 });
		expect(account.hold('run-2', compute(0))).toBe('exhausted');
		account.setPlans([plan({ included: 200 })]);
		expect(account.hold('run-2', compute(140))).toBe('held');
	});

	it('admits nothing it cannot count, and says so instead of showing zero', () => {
		const { account, clock, used } = opened();
		account.hold('run-1', compute(10));
		clock.available = false;
		expect(account.usage()[0]).toMatchObject({ included: 100, used: 'unknown', held: 'unknown' });
		expect(remainingResource(account.usage()[0])).toEqual({ state: 'unknown' });
		expect(account.hold('run-2', compute(1))).toBe('unknown');
		expect(account.settle('run-1', compute(1))).toBe('unknown');
		clock.available = true;
		expect(used()).toBe(10);
		expect(account.settle('run-1', compute(1))).toBe('settled');
	});

	it.each([
		[plan({ included: 'unknown' }), compute(1)],
		[plan(), [{ resource: 'ai-tokens' as const, amount: 1 }]],
		[plan(), compute(-1)],
		[plan({ resource: 'storage-bytes' }), [{ resource: 'storage-bytes' as const, amount: 1 }]],
	])('holds nothing against an allowance it does not know: %o', (only, estimates) => {
		const { account, used } = opened([only]);
		expect(account.hold('run-1', estimates)).toBe('unknown');
		expect(used()).toBe(0);
	});

	it('keeps an example limit apart from measured use', () => {
		const { account } = opened([plan({ resource: 'storage-bytes', resets: 'never', usedBasis: 'measured' })]);
		account.recordStoredBytes(40);
		expect(account.usage()[0]).toMatchObject({ used: 40, basis: 'example', usedBasis: 'measured', resetsAt: null });
	});
});

it('answers the question a remote run asks before it may start', () => {
	const { account } = opened();
	const disclosure: RemoteDisclosure = {
		run: 'run-1',
		job: 'index-documents',
		recipient: 'example service',
		sends: { project: newProjectId(), documents: [newDocumentId()], bytes: 2_000 },
		estimates: compute(70),
	};
	const decide = () =>
		decideExecution(
			{ runsLocally: true, remote: disclosure },
			{
				chosen: 'remote',
				policy: { remote: 'ask' },
				online: true,
				allowances: account.usage(),
				consent: consentTo(disclosure),
			},
		);
	expect(decide().run).toBe('remote');
	expect(account.hold(disclosure.run, disclosure.estimates)).toBe('held');
	expect(admitResources(account.usage(), compute(31))).toBe('exhausted');
	expect(decide()).toEqual({ run: 'refused', reason: 'allowance-exhausted' });
});
