import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	followNotificationStream,
	NOTIFICATION_STREAMS_PER_VISIT,
	type NotificationStreamStatus,
} from './notification-stream';

const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 2;

class FakeSource extends EventTarget {
	readonly CLOSED = CLOSED;
	readyState = CONNECTING;
	onopen: (() => void) | null = null;
	onerror: (() => void) | null = null;
	opened() {
		this.readyState = OPEN;
		this.onopen?.();
	}
	emit(type: string, payload: object) {
		this.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(payload) }));
	}
	serverClosed() {
		this.readyState = CONNECTING;
		this.onerror?.();
	}
	refused() {
		this.readyState = CLOSED;
		this.onerror?.();
	}
	close() {
		this.readyState = CLOSED;
	}
}

class FakePage extends EventTarget {
	hidden = false;
	set(hidden: boolean) {
		this.hidden = hidden;
		this.dispatchEvent(new Event('visibilitychange'));
	}
}

afterEach(() => {
	vi.unstubAllGlobals();
});

function harness() {
	const sources: FakeSource[] = [];
	const statuses: NotificationStreamStatus[] = [];
	const unread: number[] = [];
	let arrivals = 0;
	const page = new FakePage();
	vi.stubGlobal('document', page);
	vi.stubGlobal(
		'EventSource',
		class extends FakeSource {
			constructor() {
				super();
				sources.push(this);
			}
		},
	);
	const stream = followNotificationStream({
		onStatus: (status) => statuses.push(status),
		onUnread: (count) => unread.push(count),
		onNew: () => arrivals++,
	});
	const current = () => sources[sources.length - 1];
	const open = () => sources.filter((source) => source.readyState !== CLOSED).length;
	return { stream, page, sources, statuses, unread, current, open, arrivals: () => arrivals };
}

function streamOnce(source: FakeSource) {
	source.opened();
	source.serverClosed();
}

describe('followNotificationStream', () => {
	it('forwards the unread count and each new notification', () => {
		const h = harness();
		h.current().opened();
		h.current().emit('init', { unreadCount: 4 });
		h.current().emit('new', { type: 'new' });

		expect(h.unread).toEqual([4]);
		expect(h.arrivals()).toBe(1);
		expect(h.statuses).toEqual(['connecting', 'connected']);
	});

	it('lets the browser reconnect after a server close, up to the visit budget', () => {
		const h = harness();
		for (let stream = 1; stream < NOTIFICATION_STREAMS_PER_VISIT; stream++) {
			streamOnce(h.current());
			expect(h.open()).toBe(1);
			expect(h.statuses.at(-1)).toBe('connecting');
		}
		streamOnce(h.current());

		expect(h.open()).toBe(0);
		expect(h.statuses.at(-1)).toBe('disconnected');
		expect(h.sources).toHaveLength(1);
	});

	it('bounds an unattended visible day to the streams of one visit', () => {
		const h = harness();
		let streams = 0;
		for (let minute = 0; minute < 24 * 60; minute++) {
			if (h.current().readyState === CLOSED) continue;
			streamOnce(h.current());
			streams++;
		}

		expect(streams).toBe(NOTIFICATION_STREAMS_PER_VISIT);
	});

	it('stops at once when the server refuses the stream', () => {
		const h = harness();
		h.current().refused();

		expect(h.open()).toBe(0);
		expect(h.statuses.at(-1)).toBe('disconnected');
	});

	it('closes while hidden and opens a fresh stream with a fresh budget when visible', () => {
		const h = harness();
		streamOnce(h.current());
		h.page.set(true);
		expect(h.open()).toBe(0);
		expect(h.statuses.at(-1)).toBe('disconnected');

		h.page.set(false);
		expect(h.sources).toHaveLength(2);
		expect(h.open()).toBe(1);
		for (let stream = 1; stream < NOTIFICATION_STREAMS_PER_VISIT; stream++) streamOnce(h.current());
		expect(h.open()).toBe(1);
	});

	it('keeps an exhausted stream closed across visibility changes until reconnect', () => {
		const h = harness();
		for (let stream = 0; stream < NOTIFICATION_STREAMS_PER_VISIT; stream++) streamOnce(h.current());
		h.page.set(true);
		h.page.set(false);
		expect(h.sources).toHaveLength(1);

		h.stream.reconnect();
		h.stream.reconnect();
		expect(h.sources).toHaveLength(3);
		expect(h.open()).toBe(1);
	});

	it('stops following the page once stopped', () => {
		const h = harness();
		h.current().opened();
		h.stream.stop();
		h.page.set(true);
		h.page.set(false);

		expect(h.open()).toBe(0);
		expect(h.sources).toHaveLength(1);
	});
});
