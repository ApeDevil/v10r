import type { SupplyBytes, SupplyCache, SupplyEvidence } from '#lib/desk/supply-log.ts';

export type SupplyDeliveryKind = 'transfer' | 'reuse' | 'revalidation' | 'failed' | 'unknown';

export type SupplyStore = 'http-cache' | 'service-worker' | 'memory';

export interface SupplyDelivery {
	kind: SupplyDeliveryKind;
	bytes: number | null;
	store: SupplyStore | null;
	evidence: SupplyEvidence;
	reason: string | null;
}

export interface SupplySettle {
	outcome: unknown;
	bytes: unknown;
	cache: unknown;
	revalidated?: unknown;
	files?: unknown;
	fromWire?: unknown;
	headerOnly?: unknown;
}

const EVIDENCE_ORDER: readonly SupplyEvidence[] = ['observed', 'inferred', 'unknown', 'simulated'];

export function weakestEvidence(...labels: SupplyEvidence[]): SupplyEvidence {
	return labels.reduce((weakest, label) =>
		EVIDENCE_ORDER.indexOf(label) > EVIDENCE_ORDER.indexOf(weakest) ? label : weakest,
	);
}

function storeOf(cache: SupplyCache): SupplyStore | null {
	return cache === 'http-cache' || cache === 'service-worker' || cache === 'memory' ? cache : null;
}

export function classifyDelivery(settle: SupplySettle, evidence: SupplyEvidence): SupplyDelivery {
	const cache = (settle.cache ?? 'unknown') as SupplyCache;
	const bytes = settle.bytes as SupplyBytes | null;

	if (settle.outcome !== 'ok') {
		return { kind: 'failed', bytes: null, store: null, evidence, reason: null };
	}

	if (bytes === null) {
		if (cache === 'memory') {
			return {
				kind: 'reuse',
				bytes: null,
				store: 'memory',
				evidence: weakestEvidence(evidence, 'inferred'),
				reason: 'No resource entry: the module was already evaluated on this page.',
			};
		}
		return {
			kind: 'unknown',
			bytes: null,
			store: null,
			evidence: weakestEvidence(evidence, 'unknown'),
			reason: 'The browser exposed no sizes for this file.',
		};
	}

	const disagrees = (claim: string) =>
		`The producer says ${claim}, but the browser reports ${bytes.transfer} bytes on the wire.`;

	const counted = typeof settle.files === 'number' && typeof settle.headerOnly === 'number';
	const headersOnly = counted
		? settle.headerOnly === settle.files
		: bytes.transfer > 0 && bytes.encoded > 0 && bytes.transfer < bytes.encoded;

	if (settle.revalidated === true || headersOnly) {
		return {
			kind: 'revalidation',
			bytes: bytes.transfer,
			store: storeOf(cache) ?? 'http-cache',
			evidence: weakestEvidence(evidence, 'inferred'),
			reason: 'Only headers crossed the wire: the server answered that the stored copy is unchanged.',
		};
	}

	if (bytes.transfer > 0) {
		const claimed = cache !== 'network' && cache !== 'unknown';
		const partly = counted && typeof settle.fromWire === 'number' && settle.fromWire < Number(settle.files);
		return {
			kind: 'transfer',
			bytes: bytes.transfer,
			store: null,
			evidence: claimed ? weakestEvidence(evidence, 'unknown') : evidence,
			reason: claimed
				? disagrees(`it came from ${cache}`)
				: partly
					? `${String(settle.fromWire)} of ${String(settle.files)} files crossed the wire; the others were reused.`
					: null,
		};
	}

	if (bytes.encoded === 0 && bytes.decoded === 0) {
		return {
			kind: 'unknown',
			bytes: null,
			store: null,
			evidence: weakestEvidence(evidence, 'unknown'),
			reason: 'All sizes are 0: the file is cross-origin without Timing-Allow-Origin, or the browser hid them.',
		};
	}

	if (cache === 'network') {
		return {
			kind: 'unknown',
			bytes: null,
			store: null,
			evidence: weakestEvidence(evidence, 'unknown'),
			reason: disagrees('it came from the network'),
		};
	}

	if (bytes.deliveryType === 'cache') {
		return {
			kind: 'reuse',
			bytes: 0,
			store: 'http-cache',
			evidence: weakestEvidence(evidence, 'inferred'),
			reason: 'deliveryType "cache": served from the HTTP cache.',
		};
	}

	return {
		kind: 'reuse',
		bytes: 0,
		store: storeOf(cache),
		evidence: weakestEvidence(evidence, 'unknown'),
		reason: 'transferSize 0: the HTTP cache, the memory cache and the service worker cannot be told apart.',
	};
}
