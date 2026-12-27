import { DocumentIndex, type IndexEntries } from './document-index.ts';
import type { RemoteRequest, RemoteService } from './remote-run.ts';
import { admitResources, type ResourceAllowance, type ResourceEstimate } from './resource-policy.ts';

const MAX_WORDS = 500_000;
const EXAMPLE_BYTES_PER_COMPUTE_SECOND = 1_000_000;

export interface SimulatedRemoteOptions {
	/** Example figures, not an offer. */
	included: { 'transfer-bytes': number; 'compute-seconds': number };
	answerAfterMs?: number;
}

/** Plays a service that indexes documents and counts use, in this memory and without any network. */
export class SimulatedRemote implements RemoteService {
	readonly recipient = 'Simulated service (example)';
	readonly received: RemoteRequest[] = [];
	private readonly used = { 'transfer-bytes': 0, 'compute-seconds': 0 };
	private readonly options: SimulatedRemoteOptions;

	constructor(options: SimulatedRemoteOptions) {
		this.options = options;
	}

	estimate(_job: string, bytes: number): ResourceEstimate[] {
		return [
			{ resource: 'transfer-bytes', amount: bytes },
			{ resource: 'compute-seconds', amount: Math.ceil(bytes / EXAMPLE_BYTES_PER_COMPUTE_SECOND) },
		];
	}

	allowances(): ResourceAllowance[] {
		return (['transfer-bytes', 'compute-seconds'] as const).map((resource) => ({
			resource,
			owner: 'service',
			included: this.options.included[resource],
			used: this.used[resource],
			resetsAt: null,
			basis: 'example',
		}));
	}

	async send(request: Uint8Array<ArrayBuffer>, signal?: AbortSignal): Promise<IndexEntries> {
		const { run, job, documents } = JSON.parse(new TextDecoder().decode(request)) as RemoteRequest;
		this.received.push({ run, job, documents });
		const uses = this.estimate(job, request.length);
		if (admitResources(this.allowances(), uses) !== 'admitted') throw new Error('allowance exhausted');
		this.used['transfer-bytes'] += uses[0].amount;
		this.used['compute-seconds'] += uses[1].amount;
		await new Promise((answer) => setTimeout(answer, this.options.answerAfterMs ?? 0));
		signal?.throwIfAborted();
		const index = new DocumentIndex(MAX_WORDS);
		for (const { id, text } of documents) if (!index.add(id, text)) throw new Error('index full');
		return index.entries();
	}
}
