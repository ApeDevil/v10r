import type { SupplyBytes, SupplyCache, SupplyEvidence } from '#lib/desk/supply-log.ts';

export type SupplyDeliveryKind = 'transfer' | 'reuse' | 'revalidation' | 'failed' | 'unknown';

export type SupplyStore = 'http-cache' | 'service-worker' | 'memory';

export type SupplyReasonId =
	| 'already-evaluated'
	| 'sizes-not-exposed'
	| 'headers-only'
	| 'producer-disagrees'
	| 'partly-reused'
	| 'sizes-hidden'
	| 'named-http-cache'
	| 'store-ambiguous'
	| 'cacheable-copy'
	| 'listed-from-log';

export interface SupplyReason {
	id: SupplyReasonId;
	values?: Readonly<Record<string, string>>;
}

export interface SupplyDelivery {
	kind: SupplyDeliveryKind;
	bytes: number | null;
	store: SupplyStore | null;
	evidence: SupplyEvidence;
	reason: SupplyReason | null;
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
				reason: { id: 'already-evaluated' },
			};
		}
		return {
			kind: 'unknown',
			bytes: null,
			store: null,
			evidence: weakestEvidence(evidence, 'unknown'),
			reason: { id: 'sizes-not-exposed' },
		};
	}

	const disagrees: SupplyReason = {
		id: 'producer-disagrees',
		values: { origin: cache, bytes: String(bytes.transfer) },
	};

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
			reason: { id: 'headers-only' },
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
				? disagrees
				: partly
					? { id: 'partly-reused', values: { fromWire: String(settle.fromWire), files: String(settle.files) } }
					: null,
		};
	}

	if (bytes.encoded === 0 && bytes.decoded === 0) {
		return {
			kind: 'unknown',
			bytes: null,
			store: null,
			evidence: weakestEvidence(evidence, 'unknown'),
			reason: { id: 'sizes-hidden' },
		};
	}

	if (cache === 'network') {
		return {
			kind: 'unknown',
			bytes: null,
			store: null,
			evidence: weakestEvidence(evidence, 'unknown'),
			reason: disagrees,
		};
	}

	if (bytes.deliveryType === 'cache') {
		return {
			kind: 'reuse',
			bytes: 0,
			store: 'http-cache',
			evidence: weakestEvidence(evidence, 'inferred'),
			reason: { id: 'named-http-cache' },
		};
	}

	return {
		kind: 'reuse',
		bytes: 0,
		store: storeOf(cache),
		evidence: weakestEvidence(evidence, 'unknown'),
		reason: { id: 'store-ambiguous' },
	};
}
