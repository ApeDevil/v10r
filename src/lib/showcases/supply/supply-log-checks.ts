import { type SupplyBytes, type SupplyEvent, validateSupplyEvent } from '#lib/desk/supply-log.ts';
import { catalogIdOf } from './supply-picture.ts';

export type SupplyInvariant =
	| 'valid-event'
	| 'seq-orders'
	| 'declared-before-requested'
	| 'one-settle-per-start'
	| 'refs-balance'
	| 'no-work-after-dispose'
	| 'unknown-is-not-zero';

export interface SupplyViolation {
	invariant: SupplyInvariant;
	session: string;
	seq: number;
	message: string;
}

const SETTLE_OF: Partial<Record<SupplyEvent['type'], SupplyEvent['type']>> = {
	'code-settled': 'code-started',
	'data-settled': 'data-started',
};

export function checkSupplyLog(events: readonly SupplyEvent[]): SupplyViolation[] {
	const violations: SupplyViolation[] = [];
	const flag = (invariant: SupplyInvariant, event: SupplyEvent, message: string) =>
		violations.push({ invariant, session: event.session, seq: event.seq, message });

	const lastSeq = new Map<string, number>();
	const declared = new Set<string>();
	const open = new Map<string, number>();
	const disposed = new Set<string>();

	for (const event of events) {
		for (const problem of validateSupplyEvent(event)) flag('valid-event', event, problem);

		const previous = lastSeq.get(event.session);
		if (previous !== undefined && event.seq <= previous) {
			flag('seq-orders', event, `seq ${event.seq} after ${previous}`);
		}
		lastSeq.set(event.session, event.seq);

		const { unit, detail } = event;
		switch (event.type) {
			case 'declared':
				declared.add(unit.id);
				break;
			case 'requested':
				for (const id of [unit.id, unit.parent].filter((x): x is string => !!x)) {
					if (id === 'catalog' || id === 'shell') continue;
					if (!declared.has(id) && !declared.has(catalogIdOf(id))) {
						flag('declared-before-requested', event, `${id} was requested before it was declared`);
					}
				}
				break;
			case 'code-started':
			case 'data-started': {
				const key = `${event.session}|${event.type}|${unit.id}`;
				open.set(key, (open.get(key) ?? 0) + 1);
				break;
			}
			case 'code-settled':
			case 'data-settled': {
				const key = `${event.session}|${SETTLE_OF[event.type]}|${unit.id}`;
				const pending = open.get(key) ?? 0;
				if (pending === 0) flag('one-settle-per-start', event, `${unit.id} settled without a start`);
				else open.set(key, pending - 1);
				const bytes = detail.bytes as SupplyBytes | null;
				if (bytes && bytes.transfer === 0 && bytes.encoded === 0 && bytes.decoded === 0 && detail.cache !== 'unknown') {
					flag('unknown-is-not-zero', event, `${unit.id} reports all-zero sizes as ${String(detail.cache)}`);
				}
				break;
			}
			case 'acquired':
			case 'released':
				if (typeof detail.refs !== 'number' || detail.refs < 0) {
					flag('refs-balance', event, `${String(detail.dependency)} refs ${String(detail.refs)}`);
				}
				break;
			case 'disposed':
				disposed.add(`${event.session}|${unit.id}`);
				if (detail.openWork !== 0) flag('no-work-after-dispose', event, `${unit.id} disposed with open work`);
				break;
			case 'mounted':
				disposed.delete(`${event.session}|${unit.id}`);
				break;
			case 'work-started':
				if (disposed.has(`${event.session}|${unit.id}`)) {
					flag('no-work-after-dispose', event, `${unit.id} started ${String(detail.name)} after dispose`);
				}
				break;
			default:
				break;
		}
	}

	for (const [key, pending] of open) {
		if (pending === 0) continue;
		const [session, , id] = key.split('|');
		violations.push({ invariant: 'one-settle-per-start', session, seq: 0, message: `${id} never settled` });
	}
	return violations;
}
