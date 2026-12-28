import { DocumentIndex, type IndexEntries } from './document-index.ts';
import type { RemoteRequest, RemoteService } from './remote-run.ts';
import { createResourceAccount, type ResourceAccount } from './resource-account.ts';
import type { ResourceEstimate } from './resource-policy.ts';

const MAX_WORDS = 500_000;
const EXAMPLE_BYTES_PER_COMPUTE_SECOND = 1_000_000;

export type SimulatedRemoteOptions = { answerAfterMs?: number } & (
	| {
			/** Example figures, not an offer. */
			included: { 'transfer-bytes': number; 'compute-seconds': number };
	  }
	| { account: ResourceAccount }
);

/** Plays a service that indexes documents and counts each run once, in this memory and without any network. */
export class SimulatedRemote implements RemoteService {
	readonly recipient = 'Simulated service (example)';
	readonly received: RemoteRequest[] = [];
	private readonly account: ResourceAccount;
	private readonly options: SimulatedRemoteOptions;

	constructor(options: SimulatedRemoteOptions) {
		this.options = options;
		this.account =
			'account' in options
				? options.account
				: createResourceAccount({
						plans: (['transfer-bytes', 'compute-seconds'] as const).map((resource) => ({
							resource,
							included: options.included[resource],
							resets: 'monthly',
							basis: 'example',
							usedBasis: 'example',
						})),
					});
	}

	estimate(_job: string, bytes: number): ResourceEstimate[] {
		return [
			{ resource: 'transfer-bytes', amount: bytes },
			{ resource: 'compute-seconds', amount: Math.ceil(bytes / EXAMPLE_BYTES_PER_COMPUTE_SECOND) },
		];
	}

	allowances = () => this.account.usage();

	async send(request: Uint8Array<ArrayBuffer>, signal?: AbortSignal): Promise<IndexEntries> {
		const { run, job, documents } = JSON.parse(new TextDecoder().decode(request)) as RemoteRequest;
		this.received.push({ run, job, documents });
		const uses = this.estimate(job, request.length);
		if (this.account.hold(run, uses) !== 'held') throw new Error('not admitted');
		await new Promise((answer) => setTimeout(answer, this.options.answerAfterMs ?? 0));
		signal?.throwIfAborted();
		const index = new DocumentIndex(MAX_WORDS);
		for (const { id, text } of documents) if (!index.add(id, text)) throw new Error('index full');
		this.account.settle(run, uses);
		return index.entries();
	}
}
