import { type SupplyEvent, type SupplyLog, validateSupplyEvent } from '#lib/desk/supply-log.ts';

const EARLIER_LOADS_KEPT = 2;
const EVENTS_KEPT = 600;

function isSupplyEvent(value: unknown): value is SupplyEvent {
	return typeof value === 'object' && value !== null && validateSupplyEvent(value as SupplyEvent).length === 0;
}

function readEvents(storage: Storage, key: string): SupplyEvent[] {
	try {
		const parsed: unknown = JSON.parse(storage.getItem(key) ?? '[]');
		return Array.isArray(parsed) ? parsed.filter(isSupplyEvent) : [];
	} catch {
		return [];
	}
}

export function createSupplyLogHistory(prefix: string, storage: Storage = sessionStorage) {
	const key = `${prefix}log-history`;
	const earlier = readEvents(storage, key);

	return {
		key,
		earlier,

		keep(log: SupplyLog): void {
			const loads = [...new Set(earlier.map((event) => event.session))].slice(-EARLIER_LOADS_KEPT);
			let kept = [...earlier.filter((event) => loads.includes(event.session)), ...log.snapshot()];
			while (kept.length > EVENTS_KEPT && kept[0].session !== log.session) {
				const oldest = kept[0].session;
				kept = kept.filter((event) => event.session !== oldest);
			}
			try {
				storage.setItem(key, JSON.stringify(kept.slice(-EVENTS_KEPT)));
			} catch {
				storage.removeItem(key);
			}
		},
	};
}
