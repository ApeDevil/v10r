import { online } from 'svelte/reactivity/window';
import * as m from '#lib/paraglide/messages.js';
import { type OfflineDeskState, offlineDeskState, prepareOfflineDesk } from '#lib/pwa/prepare-offline-desk.ts';

/** Whether the Desk on this device opens without a connection in this browser, and the way to prepare it. */
export class OfflineReadiness {
	#readiness = $state.raw<OfflineDeskState>({ state: 'unavailable' });

	get state() {
		return this.#readiness.state;
	}

	get canPrepare() {
		return (this.state === 'missing' || this.state === 'failed') && online.current !== false;
	}

	/** Null while there is nothing to say. */
	get text(): string | null {
		const readiness = this.#readiness;
		if (readiness.state === 'ready') return m.workspace_offline_ready();
		if (readiness.state === 'preparing')
			return m.workspace_offline_preparing({ done: readiness.done, total: readiness.total });
		if (readiness.state === 'failed') return m.workspace_offline_failed();
		return readiness.state === 'missing' && online.current === false ? m.workspace_offline_missing() : null;
	}

	refresh = async () => {
		if (this.state !== 'preparing') this.#readiness = await offlineDeskState();
	};

	/** `onsettled` is told once how it ended. */
	prepare = (onsettled: (ready: boolean) => void) => {
		this.#readiness = { state: 'preparing', done: 0, total: 0 };
		prepareOfflineDesk((progress) => {
			this.#readiness = progress;
			if (progress.state === 'ready' || progress.state === 'failed') onsettled(progress.state === 'ready');
		});
	};
}
