import { describe, expect, it } from 'vitest';
import { claimFreeSlot, isSlotCollision, pickFreeSlot } from './capacity-slots.ts';

const collision = Object.assign(new Error('wrapped'), { cause: { code: '23505' } });

describe('capacity slots', () => {
	it('picks only free slots and reports none when full', () => {
		for (let run = 0; run < 50; run++) expect([1, 3]).toContain(pickFreeSlot([0, 2, 4], 5));
		expect(pickFreeSlot([0, 1, 2], 3)).toBeNull();
	});

	it('recognises a unique violation through a wrapped cause', () => {
		expect(isSlotCollision(collision)).toBe(true);
		expect(isSlotCollision(new Error('other'))).toBe(false);
	});

	it('retries a lost slot race, and gives up only after more lost races than the capacity', async () => {
		let calls = 0;
		const won = await claimFreeSlot(
			async () => [],
			3,
			async (slot) => {
				calls++;
				if (calls === 1) throw collision;
				return slot;
			},
		);
		expect(won.ok).toBe(true);
		expect(calls).toBe(2);

		let attempts = 0;
		const lost = await claimFreeSlot(
			async () => [],
			3,
			async () => {
				attempts++;
				throw collision;
			},
		);
		expect(lost).toEqual({ ok: false, reason: 'full' });
		expect(attempts).toBe(4);
	});

	it('does not swallow other errors', async () => {
		await expect(
			claimFreeSlot(
				async () => [],
				3,
				async () => {
					throw new Error('boom');
				},
			),
		).rejects.toThrow('boom');
	});
});
