import type { TurnTraceSnapshot } from '#lib/types/turn-trace.ts';

/**
 * One stream's trace frames: the first carries the whole snapshot, each later one only the
 * top-level keys whose value changed since the frame before, and `null` when none did. The AI
 * SDK client merges `message-metadata` into the message (objects merge, arrays and scalars
 * replace), so after every frame the client holds the trace the whole snapshot would have left.
 */
export function createSnapshotFrames(): (snapshot: TurnTraceSnapshot) => Partial<TurnTraceSnapshot> | null {
	const sent = new Map<string, string>();
	return (snapshot) => {
		const frame: Record<string, unknown> = {};
		let changed = false;
		for (const [key, value] of Object.entries(snapshot)) {
			if (value === undefined) continue;
			const encoded = JSON.stringify(value);
			if (sent.get(key) === encoded) continue;
			sent.set(key, encoded);
			frame[key] = value;
			changed = true;
		}
		return changed ? (frame as Partial<TurnTraceSnapshot>) : null;
	};
}
