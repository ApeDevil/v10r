import { describe, expect, it, vi } from 'vitest';
import { DocumentIndex } from './document-index.ts';
import { consentTo, DEFAULT_EXECUTION_POLICY, type RemoteDisclosure } from './execution-policy.ts';
import { newDocumentId, newProjectId, newWorkspaceId } from './identity.ts';
import { createMemoryStorage } from './memory-storage.ts';
import { type RemoteRun, runRemotely, type SentDocument } from './remote-run.ts';
import { SimulatedRemote } from './simulated-remote.ts';

const project = newProjectId();
const documents: SentDocument[] = [
	{ id: newDocumentId(), text: 'red apple' },
	{ id: newDocumentId(), text: 'green apple' },
];
const plenty = { 'transfer-bytes': 100_000, 'compute-seconds': 10 };

function remoteRun(
	changes: Partial<RemoteRun<DocumentIndex>> = {},
	service = new SimulatedRemote({ included: plenty }),
) {
	const send = vi.spyOn(service, 'send');
	const run: RemoteRun<DocumentIndex> = {
		job: 'index-documents',
		project,
		documents,
		service,
		circumstances: async () => ({ policy: { remote: 'ask' }, online: true, allowances: service.allowances() }),
		askConsent: async (disclosure) => consentTo(disclosure),
		readAnswer: (answer) => DocumentIndex.fromUntrusted(answer, new Set(documents.map(({ id }) => id)), 100),
		signal: new AbortController().signal,
		...changes,
	};
	const spent = () => service.allowances().map(({ used }) => used);
	return { run, send, service, spent };
}

function expectNothingLeft({ send, spent }: ReturnType<typeof remoteRun>) {
	expect(send).not.toHaveBeenCalled();
	expect(spent()).toEqual([0, 0]);
}

describe('a remote run with consent', () => {
	it('sends exactly what was disclosed, once, and uses what was estimated', async () => {
		let disclosed: RemoteDisclosure | undefined;
		const { run, send, service, spent } = remoteRun({
			askConsent: async (disclosure) => {
				disclosed = disclosure;
				return consentTo(disclosure);
			},
		});
		const outcome = await runRemotely(run);
		expect(outcome.status === 'finished' && outcome.value.search('apple')).toEqual(documents.map(({ id }) => id));
		expect(send).toHaveBeenCalledTimes(1);
		expect(disclosed?.sends).toEqual({
			project,
			documents: documents.map(({ id }) => id),
			bytes: send.mock.calls[0][0].length,
		});
		expect(service.received).toEqual([{ run: disclosed?.run, job: 'index-documents', documents }]);
		expect(spent()).toEqual(disclosed?.estimates.map(({ amount }) => amount));
	});

	it('sends the text that was shown, not one edited while the question was open', async () => {
		const edited = documents.map((document) => ({ ...document }));
		const { run, service } = remoteRun({
			documents: edited,
			askConsent: async (disclosure) => {
				edited[0].text = 'something private';
				return consentTo(disclosure);
			},
		});
		await runRemotely(run);
		expect(service.received[0].documents).toEqual(documents);
	});

	it('puts no name, path or project into the request, whichever storage the texts came from', async () => {
		const storage = createMemoryStorage({ workspace: newWorkspaceId() });
		await storage.createProject({ id: project, name: 'Secret project' });
		await storage.createDocument(project, { id: documents[0].id, path: 'secret/plan.md' }, 'text');
		const read = await storage.readDocument({ project, document: documents[0].id });
		if (read.status !== 'done') throw new Error(read.reason);
		const { run, send } = remoteRun({ documents: [{ id: documents[0].id, text: read.value.content }] });
		await runRemotely(run);
		const request = new TextDecoder().decode(send.mock.calls[0][0]);
		expect(request).toContain('text');
		for (const secret of ['Secret project', 'secret/plan.md', project]) expect(request).not.toContain(secret);
	});

	it('asks again for every run', async () => {
		const askConsent = vi.fn(async (disclosure: RemoteDisclosure) => consentTo(disclosure));
		const { run } = remoteRun({ askConsent });
		await runRemotely(run);
		await runRemotely(run);
		expect(askConsent).toHaveBeenCalledTimes(2);
		expect(askConsent.mock.calls[0][0].run).not.toBe(askConsent.mock.calls[1][0].run);
	});
});

describe('nothing is sent or used', () => {
	it('when the person declines', async () => {
		const remote = remoteRun({ askConsent: async () => null });
		expect(await runRemotely(remote.run)).toEqual({ status: 'declined' });
		expectNothingLeft(remote);
	});

	it('when the consent is for something else', async () => {
		const remote = remoteRun({ askConsent: async (disclosure) => consentTo({ ...disclosure, run: 'earlier run' }) });
		expect(await runRemotely(remote.run)).toEqual({ status: 'declined' });
		expectNothingLeft(remote);
	});

	const allowed = { policy: { remote: 'ask' as const }, online: true, allowances: remoteRun().service.allowances() };
	const spentUp = allowed.allowances.map((allowance) => ({ ...allowance, used: allowance.included as number }));
	const refusals = [
		['remote-not-allowed', { ...allowed, policy: DEFAULT_EXECUTION_POLICY }],
		['offline', { ...allowed, online: false }],
		['allowance-exhausted', { ...allowed, allowances: spentUp }],
		['allowance-unknown', { ...allowed, allowances: [] }],
	] as const;

	it.each(refusals)('and nobody is asked: %s', async (reason, circumstances) => {
		const askConsent = vi.fn();
		const remote = remoteRun({ circumstances: async () => circumstances, askConsent });
		expect(await runRemotely(remote.run)).toEqual({ status: 'refused', reason });
		expect(askConsent).not.toHaveBeenCalled();
		expectNothingLeft(remote);
	});

	it.each(refusals)('when that changed while the question was open: %s', async (reason, circumstances) => {
		const answers = [allowed, circumstances];
		const remote = remoteRun({ circumstances: async () => answers.shift() ?? circumstances });
		expect(await runRemotely(remote.run)).toEqual({ status: 'refused', reason });
		expectNothingLeft(remote);
	});

	it('when it is cancelled before or during the question', async () => {
		const early = remoteRun({ signal: AbortSignal.abort() });
		expect(await runRemotely(early.run)).toEqual({ status: 'cancelled', sent: false });
		expectNothingLeft(early);

		const cancel = new AbortController();
		const asked = remoteRun({
			signal: cancel.signal,
			askConsent: async (disclosure) => {
				cancel.abort();
				return consentTo(disclosure);
			},
		});
		expect(await runRemotely(asked.run)).toEqual({ status: 'cancelled', sent: false });
		expectNothingLeft(asked);
	});

	it('when the question stays open and the run is cancelled', async () => {
		const cancel = new AbortController();
		const remote = remoteRun({ signal: cancel.signal, askConsent: () => new Promise(() => {}) });
		setTimeout(() => cancel.abort(), 5);
		expect(await runRemotely(remote.run)).toEqual({ status: 'cancelled', sent: false });
		expectNothingLeft(remote);
	});

	it('when the allowances cannot be read', async () => {
		const remote = remoteRun({ circumstances: () => Promise.reject(new Error('no answer')) });
		expect(await runRemotely(remote.run)).toEqual({ status: 'failed', sent: false });
		expectNothingLeft(remote);
	});
});

describe('after sending', () => {
	it('admits that the documents left when it is cancelled', async () => {
		const service = new SimulatedRemote({ included: plenty, answerAfterMs: 500 });
		const cancel = new AbortController();
		const { run, send, spent } = remoteRun({ signal: cancel.signal }, service);
		const running = runRemotely(run);
		await vi.waitFor(() => expect(send).toHaveBeenCalled());
		cancel.abort();
		expect(await running).toEqual({ status: 'cancelled', sent: true });
		expect(spent()[1]).toBe(1);
	});

	it('does not try again by itself when the service fails or answers nonsense', async () => {
		const failing = remoteRun();
		failing.send.mockRejectedValue(new Error('unreachable'));
		expect(await runRemotely(failing.run)).toEqual({ status: 'failed', sent: true });
		expect(failing.send).toHaveBeenCalledTimes(1);

		const nonsense = remoteRun();
		nonsense.send.mockResolvedValue({ documents: [], words: [] });
		expect(await runRemotely(nonsense.run)).toEqual({ status: 'failed', sent: true });
		expect(nonsense.send).toHaveBeenCalledTimes(1);
	});
});

it('lets the service refuse a second run that the first left no room for', async () => {
	const service = new SimulatedRemote({ included: { ...plenty, 'compute-seconds': 1 } });
	const { run, spent } = remoteRun({}, service);
	const outcomes = await Promise.all([runRemotely(run), runRemotely(run)]);
	expect(outcomes.map(({ status }) => status).sort()).toEqual(['failed', 'finished']);
	expect(spent()[1]).toBe(1);
});

it('counts a run once when its request arrives again', async () => {
	const { run, send, service, spent } = remoteRun();
	await runRemotely(run);
	const once = spent();
	await expect(service.send(send.mock.calls[0][0])).rejects.toThrow('not admitted');
	expect(spent()).toEqual(once);
});
