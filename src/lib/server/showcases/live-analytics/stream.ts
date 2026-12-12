import { SSE_HEARTBEAT_MS } from '#lib/server/notifications/config.ts';
import {
	syntheticEvent,
	syntheticEventDelayMs,
	syntheticSessionCount,
} from '#lib/showcases/analytics/synthetic-event.ts';

export const LIVE_DEMO_STREAM_LIMITS = {
	maxConcurrentPerInstance: 100,
	maxDurationMs: 55_000,
	retryAfterSeconds: 30,
} as const;

let openStreams = 0;

export function openLiveDemoStreamCount(): number {
	return openStreams;
}

const encoder = new TextEncoder();

function frame(payload: object): Uint8Array {
	return encoder.encode(`data: ${JSON.stringify(payload)}\n\n`);
}

export function openLiveDemoStream(random: () => number = Math.random): Response {
	if (openStreams >= LIVE_DEMO_STREAM_LIMITS.maxConcurrentPerInstance) {
		return new Response('Too many concurrent streams', {
			status: 503,
			headers: { 'Retry-After': String(LIVE_DEMO_STREAM_LIMITS.retryAfterSeconds) },
		});
	}

	const timers = new Set<ReturnType<typeof setTimeout>>();
	let heartbeat: ReturnType<typeof setInterval> | undefined;
	let released = false;

	function release() {
		if (released) return;
		released = true;
		openStreams -= 1;
		for (const timer of timers) clearTimeout(timer);
		timers.clear();
		clearInterval(heartbeat);
	}

	function later(run: () => void, ms: number) {
		const timer = setTimeout(() => {
			timers.delete(timer);
			run();
		}, ms);
		timers.add(timer);
	}

	openStreams += 1;

	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			function send(chunk: Uint8Array) {
				if (released) return;
				try {
					controller.enqueue(chunk);
				} catch {
					release();
				}
			}

			let eventId = 0;
			function next() {
				later(() => {
					eventId += 1;
					send(frame({ type: 'event', event: syntheticEvent(eventId, random) }));
					if (eventId % 5 === 0) send(frame({ type: 'sessions', count: syntheticSessionCount(random) }));
					next();
				}, syntheticEventDelayMs(random));
			}

			later(() => {
				send(frame({ type: 'end' }));
				release();
				try {
					controller.close();
				} catch {}
			}, LIVE_DEMO_STREAM_LIMITS.maxDurationMs);

			heartbeat = setInterval(() => send(encoder.encode(': heartbeat\n\n')), SSE_HEARTBEAT_MS);
			send(frame({ type: 'init', activeSessions: syntheticSessionCount(random) }));
			next();
		},
		cancel() {
			release();
		},
	});

	return new Response(body, {
		headers: {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-cache',
			Connection: 'keep-alive',
			'X-Accel-Buffering': 'no',
		},
	});
}
