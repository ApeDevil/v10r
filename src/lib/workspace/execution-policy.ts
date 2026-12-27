import { canonicalJson } from '#lib/utils/canonical-json.ts';
import type { DocumentId, ProjectId } from './identity.ts';
import { admitResources, type ResourceAllowance, type ResourceEstimate } from './resource-policy.ts';

export interface ExecutionPolicy {
	/** `ask`: a remote run may be offered, and each one needs its own consent. There is no automatic remote run. */
	remote: 'never' | 'ask';
}

export const DEFAULT_EXECUTION_POLICY: ExecutionPolicy = { remote: 'never' };

/** Everything a person has to see before a remote run, and exactly what their consent covers. */
export interface RemoteDisclosure {
	/** New for every run, so consent to one run never covers the next. */
	run: string;
	job: string;
	recipient: string;
	sends: { project: ProjectId; documents: readonly DocumentId[]; bytes: number };
	estimates: readonly ResourceEstimate[];
}

export interface WorkspaceJob {
	runsLocally: boolean;
	/** Null when no remote version of the job exists. */
	remote: RemoteDisclosure | null;
}

export interface RemoteConsent {
	readonly disclosed: string;
}

export const consentTo = (disclosure: RemoteDisclosure): RemoteConsent => ({ disclosed: canonicalJson(disclosure) });

export type ExecutionRefusal =
	| 'not-available-locally'
	| 'no-remote-version'
	| 'remote-not-allowed'
	| 'offline'
	| 'allowance-exhausted'
	| 'allowance-unknown';

export type ExecutionDecision =
	| { run: 'local' }
	| { run: 'remote'; disclosure: RemoteDisclosure }
	| { run: 'ask'; disclosure: RemoteDisclosure }
	| { run: 'refused'; reason: ExecutionRefusal };

export interface ExecutionCircumstances {
	/** What the person chose for this run. The other place is never used in its stead. */
	chosen: 'local' | 'remote';
	policy: ExecutionPolicy;
	online: boolean;
	allowances: readonly ResourceAllowance[];
	consent: RemoteConsent | null;
}

/** Where documents are stored is deliberately no input. */
export function decideExecution(job: WorkspaceJob, circumstances: ExecutionCircumstances): ExecutionDecision {
	const refuse = (reason: ExecutionRefusal): ExecutionDecision => ({ run: 'refused', reason });
	if (circumstances.chosen === 'local') return job.runsLocally ? { run: 'local' } : refuse('not-available-locally');
	const disclosure = job.remote;
	if (!disclosure) return refuse('no-remote-version');
	if (circumstances.policy.remote !== 'ask') return refuse('remote-not-allowed');
	if (!circumstances.online) return refuse('offline');
	const admission = admitResources(circumstances.allowances, disclosure.estimates);
	if (admission !== 'admitted') return refuse(`allowance-${admission}`);
	const agreed = circumstances.consent?.disclosed === consentTo(disclosure).disclosed;
	return { run: agreed ? 'remote' : 'ask', disclosure };
}
