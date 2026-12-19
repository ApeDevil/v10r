import type { McpCallLogInsert } from '#lib/server/db/schema/mcp/call-log.ts';

export interface PingFoldBounds {
	entryCap: number;
	flushCount: number;
}

export interface PingFold {
	hold(row: McpCallLogInsert): boolean;
	due(): boolean;
	take(): McpCallLogInsert[];
	heldPings(): number;
}

export const PING_FOLD_BOUNDS: PingFoldBounds = { entryCap: 32, flushCount: 480 };

export function isFoldablePing(row: McpCallLogInsert): boolean {
	return row.method === 'ping' && row.stage === 'protocol' && row.outcome === 'ok' && row.traceId == null;
}

function utcDay(at: Date | undefined): string {
	return (at ?? new Date()).toISOString().slice(0, 10);
}

function foldKey(row: McpCallLogInsert): string {
	return JSON.stringify([
		utcDay(row.startedAt),
		row.surface,
		row.traffic,
		row.clientKey ?? null,
		row.clientFamily,
		row.requestedProtocolVersion ?? null,
		row.servedProtocolVersion ?? null,
		row.rcHeaders ?? false,
		row.registryDigest,
	]);
}

export function createPingFold(bounds: PingFoldBounds = PING_FOLD_BOUNDS): PingFold {
	let held = new Map<string, McpCallLogInsert>();

	return {
		hold(row) {
			const key = foldKey(row);
			const entry = held.get(key);
			if (entry === undefined) {
				if (held.size >= bounds.entryCap) return false;
				held.set(key, { ...row, observedCount: row.observedCount ?? 1 });
				return true;
			}
			entry.observedCount = (entry.observedCount ?? 1) + (row.observedCount ?? 1);
			entry.totalMs = Math.max(entry.totalMs, row.totalMs);
			entry.gateMs = Math.max(entry.gateMs, row.gateMs);
			return true;
		},
		due() {
			for (const entry of held.values()) {
				if ((entry.observedCount ?? 1) >= bounds.flushCount) return true;
			}
			return false;
		},
		take() {
			const rows = [...held.values()];
			held = new Map();
			return rows;
		},
		heldPings() {
			let pings = 0;
			for (const entry of held.values()) pings += entry.observedCount ?? 1;
			return pings;
		},
	};
}
