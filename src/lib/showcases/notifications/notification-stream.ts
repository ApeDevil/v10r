export const NOTIFICATION_STREAMS_PER_VISIT = 3;

export type NotificationStreamStatus = 'connecting' | 'connected' | 'disconnected';

export interface NotificationStreamOptions {
	onStatus: (status: NotificationStreamStatus) => void;
	onUnread: (count: number) => void;
	onNew: () => void;
}

export function followNotificationStream({ onStatus, onUnread, onNew }: NotificationStreamOptions) {
	let source: EventSource | undefined;
	let streams = 0;
	let paused = false;

	function close() {
		source?.close();
		source = undefined;
		onStatus('disconnected');
	}

	function open() {
		source?.close();
		streams = 0;
		onStatus('connecting');
		const current = new EventSource('/api/notifications/stream');
		source = current;
		current.onopen = () => {
			streams++;
			onStatus('connected');
		};
		current.addEventListener('init', ({ data }) => onUnread(JSON.parse(data).unreadCount ?? 0));
		current.addEventListener('new', onNew);
		current.onerror = () => {
			if (current.readyState !== current.CLOSED && streams < NOTIFICATION_STREAMS_PER_VISIT) onStatus('connecting');
			else close();
		};
	}

	function follow() {
		if (document.hidden) {
			paused ||= source !== undefined;
			close();
		} else if (paused) {
			paused = false;
			open();
		}
	}

	document.addEventListener('visibilitychange', follow);
	open();

	return {
		reconnect: open,
		stop() {
			document.removeEventListener('visibilitychange', follow);
			source?.close();
		},
	};
}
