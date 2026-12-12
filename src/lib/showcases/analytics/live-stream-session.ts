export type LiveStreamStatus = 'connecting' | 'live' | 'ended' | 'unavailable';

export const LIVE_STREAMS_PER_START = 3;
export const LIVE_STREAM_RETRY_BASE_MS = 2_000;
export const LIVE_STREAM_RETRY_CAP_MS = 8_000;

export interface LiveStreamSource {
	onopen: ((event: Event) => void) | null;
	onmessage: ((message: MessageEvent<string>) => void) | null;
	onerror: ((event: Event) => void) | null;
	close(): void;
}

export interface LiveStreamSessionOptions {
	url: string;
	onData: (data: { type: string; [key: string]: unknown }) => void;
	onStatus: (status: LiveStreamStatus) => void;
	connect?: (url: string) => LiveStreamSource;
	random?: () => number;
}

export interface LiveStreamSession {
	resume(): void;
	stop(): void;
}

export function retryDelayMs(failures: number, random: () => number): number {
	const ceiling = Math.min(LIVE_STREAM_RETRY_CAP_MS, LIVE_STREAM_RETRY_BASE_MS * 2 ** (failures - 1));
	return ceiling / 2 + (ceiling / 2) * random();
}

export function startLiveStreamSession({
	url,
	onData,
	onStatus,
	connect = (target) => new EventSource(target),
	random = Math.random,
}: LiveStreamSessionOptions): LiveStreamSession {
	let source: LiveStreamSource | undefined;
	let retry: ReturnType<typeof setTimeout> | undefined;
	let streams = 0;

	function halt() {
		source?.close();
		source = undefined;
		clearTimeout(retry);
		retry = undefined;
	}

	function open() {
		streams += 1;
		onStatus('connecting');
		const current = connect(url);
		source = current;
		current.onopen = () => onStatus('live');
		current.onmessage = ({ data }) => {
			const message = JSON.parse(data);
			if (message.type !== 'end') return onData(message);
			halt();
			onStatus('ended');
		};
		current.onerror = () => {
			halt();
			if (streams >= LIVE_STREAMS_PER_START) return onStatus('unavailable');
			onStatus('connecting');
			retry = setTimeout(open, retryDelayMs(streams, random));
		};
	}

	open();

	return {
		resume() {
			halt();
			streams = 0;
			open();
		},
		stop: halt,
	};
}
