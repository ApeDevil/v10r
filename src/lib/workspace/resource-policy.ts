export const WORKSPACE_RESOURCES = ['storage-bytes', 'transfer-bytes', 'compute-seconds', 'ai-tokens'] as const;
export type WorkspaceResource = (typeof WORKSPACE_RESOURCES)[number];

export interface ResourceAllowance {
	resource: WorkspaceResource;
	/** Whose resource it is: the person's own device or account space, or a service that meters it. */
	owner: 'person' | 'service';
	/** `unmetered`: nobody counts it. `unknown`: someone does, and the number could not be read. */
	included: number | 'unmetered' | 'unknown';
	used: number | 'unknown';
	resetsAt: string | null;
	/** `example` figures must be shown as examples. */
	basis: 'measured' | 'example';
}

export type RemainingResource =
	| { state: 'within'; remaining: number }
	| { state: 'over'; by: number }
	| { state: 'unmetered' }
	| { state: 'unknown' };

const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

export function remainingResource({ included, used }: ResourceAllowance): RemainingResource {
	if (included === 'unmetered') return { state: 'unmetered' };
	if (!isAmount(included) || !isAmount(used)) return { state: 'unknown' };
	return used > included ? { state: 'over', by: used - included } : { state: 'within', remaining: included - used };
}

export interface ResourceEstimate {
	resource: WorkspaceResource;
	amount: number;
}

export type ResourceAdmission = 'admitted' | 'exhausted' | 'unknown';

/** What cannot be read is not free: an allowance that is missing or unknown admits nothing. */
export function admitResources(
	allowances: readonly ResourceAllowance[],
	estimates: readonly ResourceEstimate[],
): ResourceAdmission {
	const needed = new Map<WorkspaceResource, number>();
	for (const { resource, amount } of estimates) {
		if (!isAmount(amount)) return 'unknown';
		needed.set(resource, (needed.get(resource) ?? 0) + amount);
	}
	let admission: ResourceAdmission = 'admitted';
	for (const [resource, amount] of needed) {
		const matching = allowances.filter((allowance) => allowance.resource === resource);
		if (matching.length === 0) admission = 'unknown';
		for (const allowance of matching) {
			const left = remainingResource(allowance);
			if (left.state === 'over' || (left.state === 'within' && amount > left.remaining)) return 'exhausted';
			if (left.state === 'unknown') admission = 'unknown';
		}
	}
	return admission;
}
