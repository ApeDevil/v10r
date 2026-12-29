/**
 * Notification delivery worker — drains the outbox queue.
 *
 * Claims a batch atomically, sends each through its channel, and reports every
 * outcome back under the claim's fence token. Also reclaims leases abandoned by a
 * crashed worker. See docs/blueprint/architecture/workers.md.
 */

import {
	claimDeliveries,
	DELIVERY_BATCH_SIZE,
	DELIVERY_DRAIN_BUDGET_MS,
	deliverClaims,
	reclaimStaleDeliveries,
} from '#lib/server/notifications/index.ts';

let draining = false;

export async function notificationDelivery(): Promise<number> {
	// NOT a correctness lock — the atomic claim is. This only stops one process from
	// stacking overlapping drains when a batch outlives the 15s scheduler tick
	// (delivery-scheduler.ts and scheduler.ts both call this in the same process on
	// persistent platforms). Each stacked run would claim another batch and hold
	// another set of open channel sockets; dropping the tick is the right
	// backpressure. On Vercel each invocation is a fresh module instance, so this is
	// a no-op there — which is fine, because there the claim is all that matters.
	if (draining) return 0;
	draining = true;
	try {
		// Reap FIRST: reclaimed rows get a future next_attempt_at, so they are not
		// re-claimed in this same tick. Running inside the guard also means a process
		// can never reap the batch it is itself working on.
		const reclaimed = await reclaimStaleDeliveries();
		if (reclaimed > 0) {
			console.warn(`[notification-delivery] reclaimed ${reclaimed} stale claim(s)`);
		}
		return await drainQueue();
	} finally {
		draining = false;
	}
}

/** Claims batch after batch until the queue is empty or the drain budget is spent. */
async function drainQueue(): Promise<number> {
	const startedAt = Date.now();
	let processed = 0;
	for (;;) {
		const batch = await deliverClaims(await claimDeliveries(DELIVERY_BATCH_SIZE));
		processed += batch;
		if (batch < DELIVERY_BATCH_SIZE || Date.now() - startedAt >= DELIVERY_DRAIN_BUDGET_MS) return processed;
	}
}
