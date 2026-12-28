import { type OfflineDeskProgress, offlineDeskPage, PREPARE_OFFLINE_DESK } from './offline-desk-copy.ts';

/** `unavailable`: this browser, or this window, has no service worker or no cache to work with. */
export type OfflineDeskState = OfflineDeskProgress | { state: 'missing' | 'unavailable' };

const SILENCE_MS = 30_000;

/** Read from what is stored now, so it is also right after site data was cleared. */
export async function offlineDeskState(): Promise<OfflineDeskState> {
	if (!('serviceWorker' in navigator) || !('caches' in window)) return { state: 'unavailable' };
	try {
		const registration = await navigator.serviceWorker.getRegistration();
		return { state: registration?.active && (await offlineDeskPage()) ? 'ready' : 'missing' };
	} catch {
		return { state: 'unavailable' };
	}
}

/** The newest worker makes the copy, because only its list fits the files that the site serves now. */
async function newestWorker(): Promise<ServiceWorker | null> {
	const registration = await navigator.serviceWorker.ready;
	await registration.update().catch(() => {});
	return registration.installing ?? registration.waiting ?? registration.active;
}

/** Ends with `ready` or `failed`. A worker that stops answering counts as failed. */
export function prepareOfflineDesk(onprogress: (progress: OfflineDeskProgress) => void): void {
	const { port1: answers, port2: worker } = new MessageChannel();
	const settle = (progress: OfflineDeskProgress) => {
		clearTimeout(silence);
		answers.close();
		onprogress(progress);
	};
	const waitForNext = () => setTimeout(() => settle({ state: 'failed' }), SILENCE_MS);
	let silence = waitForNext();
	answers.onmessage = ({ data }: MessageEvent<OfflineDeskProgress>) => {
		if (data.state !== 'preparing') return settle(data);
		clearTimeout(silence);
		silence = waitForNext();
		onprogress(data);
	};
	newestWorker().then(
		(newest) => newest?.postMessage(PREPARE_OFFLINE_DESK, [worker]),
		() => settle({ state: 'failed' }),
	);
}
