export interface DeferredWrite {
	schedule(): void;
	/** Runs a scheduled write now. A key that something else cleared since its last write stays cleared. */
	flush(): void;
}

function isStored(storageKey: string): boolean {
	try {
		return localStorage.getItem(storageKey) !== null;
	} catch {
		return false;
	}
}

export function createDeferredWrite(storageKey: string, write: () => void, delayMs = 300): DeferredWrite {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let wasStored = isStored(storageKey);

	function run() {
		timer = undefined;
		write();
		wasStored = isStored(storageKey);
	}

	return {
		schedule() {
			clearTimeout(timer);
			timer = setTimeout(run, delayMs);
		},
		flush() {
			if (timer === undefined) return;
			clearTimeout(timer);
			timer = undefined;
			if (wasStored && !isStored(storageKey)) return;
			run();
		},
	};
}
