import {
	decideExecution,
	type ExecutionCircumstances,
	type ExecutionRefusal,
	type RemoteConsent,
	type RemoteDisclosure,
	type WorkspaceJob,
} from './execution-policy.ts';
import type { DocumentId, ProjectId } from './identity.ts';
import type { ResourceEstimate } from './resource-policy.ts';
import { untilAborted } from './until-aborted.ts';

export interface SentDocument {
	id: DocumentId;
	text: string;
}

/** What leaves the device, whole: no project, path or name is in it. */
export interface RemoteRequest {
	run: string;
	job: string;
	documents: readonly SentDocument[];
}

export interface RemoteService {
	readonly recipient: string;
	estimate(job: string, bytes: number): readonly ResourceEstimate[];
	send(request: Uint8Array<ArrayBuffer>, signal: AbortSignal): Promise<unknown>;
}

export interface RemoteRun<T> {
	job: string;
	project: ProjectId;
	/** Texts already read from whichever storage holds them. What is sent is this copy, not a later edit. */
	documents: readonly SentDocument[];
	service: RemoteService;
	/** Asked again after consent, since a person may take minutes to answer. */
	circumstances: () => Promise<Pick<ExecutionCircumstances, 'policy' | 'online' | 'allowances'>>;
	/** Null when the person declined or closed the question. */
	askConsent: (disclosure: RemoteDisclosure, signal: AbortSignal) => Promise<RemoteConsent | null>;
	/** Null when the answer is not usable. */
	readAnswer: (answer: unknown) => T | null;
	signal: AbortSignal;
}

/** With `sent: true` the documents left the device, and the use may have been counted. */
export type RemoteOutcome<T> =
	| { status: 'finished'; value: T }
	| { status: 'refused'; reason: ExecutionRefusal }
	| { status: 'declined' }
	| { status: 'cancelled' | 'failed'; sent: boolean };

/** Sends at most once. Trying again is a new run with a new question, and nothing falls back to another place. */
export async function runRemotely<T>(remote: RemoteRun<T>): Promise<RemoteOutcome<T>> {
	const { service, signal } = remote;
	const run = crypto.randomUUID();
	const documents = remote.documents.map(({ id, text }) => ({ id, text }));
	const request = new TextEncoder().encode(JSON.stringify({ run, job: remote.job, documents } satisfies RemoteRequest));
	const job: WorkspaceJob = {
		runsLocally: false,
		remote: {
			run,
			job: remote.job,
			recipient: service.recipient,
			sends: { project: remote.project, documents: documents.map(({ id }) => id), bytes: request.length },
			estimates: service.estimate(remote.job, request.length),
		},
	};
	const decide = async (consent: RemoteConsent | null) =>
		decideExecution(job, { ...(await remote.circumstances()), chosen: 'remote', consent });

	let sent = false;
	try {
		signal.throwIfAborted();
		const before = await decide(null);
		signal.throwIfAborted();
		if (before.run === 'refused') return { status: 'refused', reason: before.reason };
		if (before.run !== 'ask') return { status: 'failed', sent };
		const consent = await untilAborted(signal, remote.askConsent(before.disclosure, signal));
		if (!consent) return { status: 'declined' };
		const after = await decide(consent);
		signal.throwIfAborted();
		if (after.run === 'refused') return { status: 'refused', reason: after.reason };
		if (after.run !== 'remote') return { status: 'declined' };
		sent = true;
		const value = remote.readAnswer(await untilAborted(signal, service.send(request, signal)));
		return value === null ? { status: 'failed', sent } : { status: 'finished', value };
	} catch {
		return { status: signal.aborted ? 'cancelled' : 'failed', sent };
	}
}
