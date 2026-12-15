import { randomBelow } from './demo-secret.ts';

export type SlotClaim<T> = { ok: true; value: T } | { ok: false; reason: 'full' };

export function pickFreeSlot(taken: readonly number[], capacity: number): number | null {
	const used = new Set(taken);
	const free: number[] = [];
	for (let slot = 0; slot < capacity; slot++) if (!used.has(slot)) free.push(slot);
	return free.length === 0 ? null : free[randomBelow(free.length)];
}

export function isSlotCollision(error: unknown): boolean {
	let current: unknown = error;
	for (let depth = 0; depth < 3 && current && typeof current === 'object'; depth++) {
		if ((current as { code?: string }).code === '23505') return true;
		current = (current as { cause?: unknown }).cause;
	}
	return false;
}

export async function claimFreeSlot<T>(
	takenSlots: () => Promise<number[]>,
	capacity: number,
	use: (slot: number) => Promise<T>,
): Promise<SlotClaim<T>> {
	for (let attempt = 0; attempt <= capacity; attempt++) {
		const slot = pickFreeSlot(await takenSlots(), capacity);
		if (slot === null) return { ok: false, reason: 'full' };
		try {
			return { ok: true, value: await use(slot) };
		} catch (error) {
			if (!isSlotCollision(error)) throw error;
		}
	}
	return { ok: false, reason: 'full' };
}
