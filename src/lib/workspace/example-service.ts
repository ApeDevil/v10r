import { newWorkspaceId } from './identity.ts';
import { createManagedReference } from './managed-reference.ts';
import { connectManagedStorage, type ManagedStorage } from './managed-storage.ts';
import { type AllowancePlan, createResourceAccount } from './resource-account.ts';
import { SimulatedRemote } from './simulated-remote.ts';

/** Invented to show how allowances look. No service offers them. */
export const EXAMPLE_PLANS: readonly AllowancePlan[] = [
	{ resource: 'storage-bytes', included: 50_000_000, resets: 'never', basis: 'example', usedBasis: 'measured' },
	{ resource: 'transfer-bytes', included: 100_000_000, resets: 'monthly', basis: 'example', usedBasis: 'measured' },
	{ resource: 'compute-seconds', included: 600, resets: 'monthly', basis: 'example', usedBasis: 'example' },
	{ resource: 'ai-tokens', included: 50_000, resets: 'monthly', basis: 'example', usedBasis: 'measured' },
];

export interface ExampleService extends ManagedStorage {
	/** Runs jobs on the same allowances. */
	remote: SimulatedRemote;
}

/** Plays a cloud service in this page's memory: nothing is sent, nothing is paid, and it is empty after a reload. */
export async function createExampleService(plans = EXAMPLE_PLANS): Promise<ExampleService> {
	const account = createResourceAccount({ plans });
	const reference = createManagedReference({
		workspace: newWorkspaceId(),
		account,
		maxDocumentBytes: 5_000_000,
		maxAssetBytes: 20_000_000,
		historyBytes: 5_000_000,
	});
	return { ...(await connectManagedStorage(reference)), remote: new SimulatedRemote({ account }) };
}

let opened: Promise<ExampleService> | undefined;

/** The one of this tab. */
export function exampleService(): Promise<ExampleService> {
	opened ??= createExampleService();
	return opened;
}
