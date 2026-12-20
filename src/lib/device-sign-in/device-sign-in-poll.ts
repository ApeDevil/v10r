export const STATUS_CHECK_FIRST_MS = 1000;
export const STATUS_CHECK_LONGEST_MS = 5000;
export const STATUS_CHECK_GROWTH = 1.5;
export const STATUS_CHECK_MAX_REQUESTS = 80;

export type StatusCheckStep = 'stop' | 'unchanged' | 'changed';

export function nextStatusCheckDelay(previousMs: number | null): number {
	if (previousMs === null) return STATUS_CHECK_FIRST_MS;
	return Math.min(STATUS_CHECK_LONGEST_MS, Math.round(previousMs * STATUS_CHECK_GROWTH));
}

export interface StatusChecks {
	follow(check: () => Promise<StatusCheckStep>, expiresAt: string): void;
	stop(): void;
	pause(): void;
	resume(): void;
	readonly active: boolean;
}

export function statusChecks(onTimeout: () => void = () => {}): StatusChecks {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let check: (() => Promise<StatusCheckStep>) | null = null;
	let until = 0;
	let delay: number | null = null;
	let count = 0;
	let round = 0;
	let paused = false;

	function stop() {
		clearTimeout(timer);
		timer = undefined;
		check = null;
		round++;
	}

	function schedule() {
		clearTimeout(timer);
		timer = undefined;
		if (!check || paused) return;
		if (count >= STATUS_CHECK_MAX_REQUESTS || Date.now() >= until) {
			stop();
			onTimeout();
			return;
		}
		delay = nextStatusCheckDelay(delay);
		const current = round;
		timer = setTimeout(async () => {
			timer = undefined;
			if (!check || current !== round) return;
			count++;
			const step = await check();
			if (current !== round) return;
			if (step === 'stop') return stop();
			if (step === 'changed') delay = null;
			schedule();
		}, delay);
	}

	return {
		follow(next, expiresAt) {
			stop();
			check = next;
			until = Date.parse(expiresAt);
			delay = null;
			count = 0;
			schedule();
		},
		stop,
		pause() {
			paused = true;
			clearTimeout(timer);
			timer = undefined;
		},
		resume() {
			paused = false;
			if (!check || timer) return;
			delay = null;
			schedule();
		},
		get active() {
			return check !== null;
		},
	};
}
