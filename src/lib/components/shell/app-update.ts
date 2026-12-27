/**
 * When a tab moves to a new build. Every tab decides for itself, on its own input:
 * - a navigation the user starts anyway becomes a full page load, if the page is ready for one;
 * - a new worker reloads the tabs that are ready and leaves the others an offer;
 * - the offer reloads at once, or after the user agreed to lose what is not saved.
 */
import type { watchReloadReadiness } from './reload-readiness.ts';

const TAKEOVER_MS = 300;

export interface AppUpdateOptions {
	readiness: Pick<ReturnType<typeof watchReloadReadiness>, 'read' | 'waive'>;
	/** The worker that waits to take over, if there is one. */
	waitingWorker: () => Pick<ServiceWorker, 'postMessage'> | null | undefined;
	/** Open `destination`, or this page again. */
	load: (destination: string | undefined) => void;
	offer: () => void;
	confirmLoss: () => boolean;
}

export function createAppUpdate({ readiness, waitingWorker, load, offer, confirmLoss }: AppUpdateOptions) {
	// One-shot: controllerchange can fire more than once (notably with DevTools
	// "Update on reload"), and an unguarded reload on it is the documented reload loop.
	let loading = false;
	let agreed = false;
	let destination: string | undefined;

	function loadOnce() {
		if (loading) return;
		if (!agreed && readiness.read() !== 'ready') {
			destination = undefined;
			offer();
			return;
		}
		loading = true;
		if (agreed) readiness.waive();
		load(destination);
	}

	function activate() {
		const worker = waitingWorker();
		if (!worker) return loadOnce();
		worker.postMessage('SKIP_WAITING');
		// controllerchange normally triggers the load; the timeout covers a worker that never takes over.
		setTimeout(loadOnce, TAKEOVER_MS);
	}

	return {
		workerTookOver: loadOnce,
		/** Returns whether the update takes the navigation over; otherwise it goes on as usual. */
		rideNavigation(href: string): boolean {
			if (readiness.read() !== 'ready') return false;
			destination = href;
			activate();
			return true;
		},
		accept() {
			if (readiness.read() !== 'ready') {
				if (!confirmLoss()) return offer();
				agreed = true;
			}
			activate();
		},
	};
}
