import { DEFAULT_EXECUTION_POLICY, type ExecutionPolicy } from './execution-policy.ts';

const PREFERENCE_KEY = 'workspace-remote-runs';

/** What this browser was told. Only `ask` is ever stored, so whatever cannot be read means that nothing runs remotely. */
export function preferredExecutionPolicy(): ExecutionPolicy {
	try {
		return localStorage.getItem(PREFERENCE_KEY) === 'ask' ? { remote: 'ask' } : DEFAULT_EXECUTION_POLICY;
	} catch {
		return DEFAULT_EXECUTION_POLICY;
	}
}

/** Returns what holds from now on: without storage, a wish to be asked is not kept and nothing runs remotely. */
export function preferExecutionPolicy({ remote }: ExecutionPolicy): ExecutionPolicy {
	try {
		if (remote === 'ask') localStorage.setItem(PREFERENCE_KEY, remote);
		else localStorage.removeItem(PREFERENCE_KEY);
	} catch {
		return DEFAULT_EXECUTION_POLICY;
	}
	return preferredExecutionPolicy();
}
