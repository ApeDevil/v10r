import { describe, expect, it } from 'vitest';
import {
	consentTo,
	DEFAULT_EXECUTION_POLICY,
	decideExecution,
	type ExecutionCircumstances,
	type RemoteDisclosure,
	type WorkspaceJob,
} from './execution-policy.ts';
import { newDocumentId, newProjectId } from './identity.ts';

const disclosure: RemoteDisclosure = {
	run: 'run-1',
	job: 'index-documents',
	recipient: 'example service',
	sends: { project: newProjectId(), documents: [newDocumentId()], bytes: 2_000 },
	estimates: [{ resource: 'compute-seconds', amount: 5 }],
};
const job: WorkspaceJob = { runsLocally: true, remote: disclosure };
const remotely: ExecutionCircumstances = {
	chosen: 'remote',
	policy: { remote: 'ask' },
	online: true,
	allowances: [
		{ resource: 'compute-seconds', owner: 'service', included: 10, used: 0, resetsAt: null, basis: 'example' },
	],
	consent: null,
};

describe('running remotely', () => {
	it('asks first, and runs once the person agreed to exactly this', () => {
		expect(decideExecution(job, remotely)).toEqual({ run: 'ask', disclosure });
		expect(decideExecution(job, { ...remotely, consent: consentTo(disclosure) })).toEqual({
			run: 'remote',
			disclosure,
		});
	});

	it.each([
		{ run: 'run-2' },
		{ recipient: 'another service' },
		{ sends: { ...disclosure.sends, bytes: 2_001 } },
		{ sends: { ...disclosure.sends, documents: [...disclosure.sends.documents, newDocumentId()] } },
		{ estimates: [{ resource: 'compute-seconds' as const, amount: 6 }] },
	])('asks again when it is no longer what was agreed to: %o', (change) => {
		const changed = { ...job, remote: { ...disclosure, ...change } };
		expect(decideExecution(changed, { ...remotely, consent: consentTo(disclosure) }).run).toBe('ask');
	});

	it.each([
		[{ policy: DEFAULT_EXECUTION_POLICY }, 'remote-not-allowed'],
		[{ online: false }, 'offline'],
		[{ allowances: [] }, 'allowance-unknown'],
		[{ allowances: [{ ...remotely.allowances[0], used: 9 }] }, 'allowance-exhausted'],
	])('refuses despite consent, and does not switch to local: %o', (change, reason) => {
		const circumstances = { ...remotely, consent: consentTo(disclosure), ...change };
		expect(decideExecution(job, circumstances)).toEqual({ run: 'refused', reason });
	});

	it('refuses a job without a remote version', () => {
		expect(decideExecution({ ...job, remote: null }, remotely)).toEqual({
			run: 'refused',
			reason: 'no-remote-version',
		});
	});
});

describe('running locally', () => {
	it('needs no network, allowance or consent', () => {
		const alone = { ...remotely, chosen: 'local' as const, online: false, allowances: [] };
		expect(decideExecution(job, alone)).toEqual({ run: 'local' });
	});

	it('never becomes a remote run, even with consent at hand', () => {
		const circumstances = { ...remotely, chosen: 'local' as const, consent: consentTo(disclosure) };
		expect(decideExecution({ ...job, runsLocally: false }, circumstances)).toEqual({
			run: 'refused',
			reason: 'not-available-locally',
		});
	});
});
