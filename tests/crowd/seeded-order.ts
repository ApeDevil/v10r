export interface SeededOrder {
	/** A whole number from 0 up to, not including, `below`. */
	below(below: number): number;
	pick<Item>(items: readonly Item[]): Item;
	shuffled<Item>(items: readonly Item[]): Item[];
}

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

function numberFor(text: string): number {
	let hash = FNV_OFFSET;
	for (let at = 0; at < text.length; at++) hash = Math.imul(hash ^ text.charCodeAt(at), FNV_PRIME);
	return hash >>> 0;
}

/** Named after its gathering, so one gathering alone repeats the order it had in the whole crowd. */
export function seededOrder(seed: number, name: string): SeededOrder {
	let state = numberFor(`${seed}:${name}`);
	const next = () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = Math.imul(state ^ (state >>> 15), state | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
	};
	const below = (limit: number) => Math.floor(next() * limit);
	return {
		below,
		pick: (items) => items[below(items.length)],
		shuffled(items) {
			const order = [...items];
			for (let last = order.length - 1; last > 0; last--) {
				const other = below(last + 1);
				[order[last], order[other]] = [order[other], order[last]];
			}
			return order;
		},
	};
}
