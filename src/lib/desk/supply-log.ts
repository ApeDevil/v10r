/**
 * The supply log: the shared contract between the code that supplies Desk units (the producer)
 * and the code that shows what happened to them (the supply inspector).
 *
 * docs/afs/architecture.md §3–4 is the authority for every name and field here. The producer
 * appends only what it observed where it observed it; the inspector reads snapshots and
 * subscriptions and never appends. Neither imports the other: this module is their only
 * common ground, so a change here is a change to both.
 */

/** How a variant of the playground hands over panel and tool code: with the page, or on first use. */
export type SupplyVariant = 'eager' | 'adaptive';

export type SupplyUnitKind = 'shell' | 'catalog' | 'panel' | 'tool' | 'code' | 'data';

export type SupplyEvidence = 'observed' | 'inferred' | 'unknown' | 'simulated';

export type SupplyEventType =
	| 'declared'
	| 'requested'
	| 'code-started'
	| 'code-settled'
	| 'data-started'
	| 'data-settled'
	| 'acquired'
	| 'released'
	| 'mounted'
	| 'shown'
	| 'hidden'
	| 'work-started'
	| 'work-stopped'
	| 'first-use'
	| 'failed'
	| 'retried'
	| 'closed'
	| 'disposed'
	| 'restored'
	| 'retained';

export type SupplyTrigger = 'user' | 'deep-link' | 'restore' | 'undo' | 'ai-effect' | 'ai-action' | 'prefetch';

export type SupplyCache = 'network' | 'http-cache' | 'service-worker' | 'memory' | 'unknown';

export type SupplyWork = 'timer' | 'listener' | 'stream' | 'observer' | 'subscription';

/** What Resource Timing reported for the bytes of one settle; `null` where the browser exposed nothing. */
export interface SupplyBytes {
	transfer: number;
	encoded: number;
	decoded: number;
	/** `PerformanceResourceTiming.deliveryType` as the browser gave it (`''`, `cache`, …). */
	deliveryType?: string;
}

export interface SupplyUnitRef {
	kind: SupplyUnitKind;
	id: string;
	parent: string | null;
}

export interface SupplyEvent {
	v: 1;
	seq: number;
	at: number;
	session: string;
	unit: SupplyUnitRef;
	type: SupplyEventType;
	evidence: SupplyEvidence;
	source: string;
	detail: Record<string, unknown>;
}

/** An event as the producer hands it over: the log stamps the version, order, time and session. */
export type SupplyEventInput = Omit<SupplyEvent, 'v' | 'seq' | 'at' | 'session'>;

/** The `detail` keys each event type must carry (architecture.md §3.5). */
export const REQUIRED_DETAIL: Record<SupplyEventType, readonly string[]> = {
	declared: ['label', 'discoverableVia'],
	requested: ['trigger', 'via'],
	'code-started': ['module'],
	'code-settled': ['module', 'outcome', 'bytes', 'cache'],
	'data-started': ['resource'],
	'data-settled': ['resource', 'outcome', 'bytes', 'cache', 'revalidated'],
	acquired: ['dependency', 'refs'],
	released: ['dependency', 'refs'],
	mounted: ['registered'],
	shown: [],
	hidden: [],
	'work-started': ['work', 'name'],
	'work-stopped': ['work', 'name'],
	'first-use': ['msSinceRequested'],
	failed: ['phase', 'reason', 'retryable'],
	retried: ['attempt'],
	closed: ['state', 'undoable'],
	disposed: ['openWork'],
	restored: ['from', 'state'],
	retained: ['module'],
};

const UNIT_KINDS: readonly SupplyUnitKind[] = ['shell', 'catalog', 'panel', 'tool', 'code', 'data'];
const EVIDENCE: readonly SupplyEvidence[] = ['observed', 'inferred', 'unknown', 'simulated'];
const CACHES: readonly SupplyCache[] = ['network', 'http-cache', 'service-worker', 'memory', 'unknown'];

function isBytes(value: unknown): boolean {
	if (value === null) return true;
	if (typeof value !== 'object') return false;
	const bytes = value as Record<string, unknown>;
	return ['transfer', 'encoded', 'decoded'].every((key) => typeof bytes[key] === 'number' && bytes[key] >= 0);
}

/** Every way `event` breaks the contract; an empty list means it is valid. */
export function validateSupplyEvent(event: SupplyEvent): string[] {
	const problems: string[] = [];
	if (event.v !== 1) problems.push('v must be 1');
	if (!Number.isInteger(event.seq) || event.seq < 1) problems.push('seq must be a positive integer');
	if (typeof event.at !== 'number') problems.push('at must be a number');
	if (!event.session) problems.push('session is required');
	if (!UNIT_KINDS.includes(event.unit?.kind)) problems.push(`unknown unit kind ${event.unit?.kind}`);
	if (!event.unit?.id) problems.push('unit.id is required');
	if (!EVIDENCE.includes(event.evidence)) problems.push(`unknown evidence ${event.evidence}`);
	if (!event.source) problems.push('source is required');
	if (typeof event.detail !== 'object' || event.detail === null) {
		problems.push('detail must be an object');
		return problems;
	}
	const required = REQUIRED_DETAIL[event.type];
	if (!required) {
		problems.push(`unknown type ${event.type}`);
		return problems;
	}
	for (const key of required) {
		if (!(key in event.detail)) problems.push(`${event.type} needs detail.${key}`);
	}
	if ('bytes' in event.detail && !isBytes(event.detail.bytes))
		problems.push('detail.bytes must be null or byte counts');
	if ('cache' in event.detail && !CACHES.includes(event.detail.cache as SupplyCache)) {
		problems.push(`unknown cache ${String(event.detail.cache)}`);
	}
	return problems;
}

export type SupplyListener = (event: SupplyEvent) => void;

/** The one sink both sides use: the producer appends, the inspector snapshots and subscribes. */
export interface SupplyLog {
	readonly session: string;
	append(input: SupplyEventInput): SupplyEvent;
	subscribe(listener: SupplyListener): () => void;
	snapshot(): readonly SupplyEvent[];
}

/** What a playground page hands the supply inspector: the logs of its earlier loads in this tab, then its live log. */
export interface SupplyRecording {
	variant: SupplyVariant;
	earlier: readonly SupplyEvent[];
	log: SupplyLog;
}

export function createSupplyLog(session: string, now: () => number = () => performance.now()): SupplyLog {
	const events: SupplyEvent[] = [];
	const listeners = new Set<SupplyListener>();
	return {
		session,
		append(input) {
			const event: SupplyEvent = { v: 1, seq: events.length + 1, at: now(), session, ...input };
			events.push(event);
			for (const listener of listeners) listener(event);
			return event;
		},
		subscribe(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		snapshot() {
			return events.slice();
		},
	};
}
