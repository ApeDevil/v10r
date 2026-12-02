/**
 * A multi-selection: the one authority for which records a feature has selected (F-12).
 *
 * Selection is feature-owned state (`docs/blueprint/state.md`, "State conventions"): each table,
 * list or explorer creates its own and owns it; there is no global selection store. It holds keys,
 * never records, so the selected record and its details are always read from the feature's data
 * and cannot drift from it.
 *
 * Kept apart on purpose:
 * - **selected** (this): the set an action applies to, possibly empty, possibly many;
 * - **active item**: the one record whose details are shown (a single key the feature owns);
 * - **focus**: where the keyboard is (the DOM owns it);
 * - **persisted choice**: a saved preference (stored by its own owner, never inferred from this).
 *
 * "All" and "some" are asked of a scope (`allOf(pageKeys)`), because a paginated table's header
 * checkbox speaks for the visible page, not for the whole set.
 */
import { SvelteSet } from 'svelte/reactivity';

export interface KeySelection<K> {
	readonly size: number;
	/** The selected keys, in selection order. */
	readonly keys: K[];
	has(key: K): boolean;
	toggle(key: K): void;
	clear(): void;
	/** Every key of `scope` is selected (false for an empty scope). */
	allOf(scope: readonly K[]): boolean;
	/** Some but not every key of `scope` is selected: the header checkbox's mixed state. */
	someOf(scope: readonly K[]): boolean;
	/** Select all of `scope`, or, when any of it is selected, deselect all of it. */
	toggleAll(scope: readonly K[]): void;
	/** Keep only keys still present (after a filter or a delete). */
	retain(present: readonly K[]): void;
}

export function createSelection<K>(initial: Iterable<K> = []): KeySelection<K> {
	const selected = new SvelteSet<K>(initial);
	return {
		get size() {
			return selected.size;
		},
		get keys() {
			return [...selected];
		},
		has: (key) => selected.has(key),
		toggle(key) {
			if (selected.has(key)) selected.delete(key);
			else selected.add(key);
		},
		clear: () => selected.clear(),
		allOf: (scope) => scope.length > 0 && scope.every((k) => selected.has(k)),
		someOf: (scope) => scope.some((k) => selected.has(k)) && !scope.every((k) => selected.has(k)),
		toggleAll(scope) {
			if (scope.some((k) => selected.has(k))) for (const k of scope) selected.delete(k);
			else for (const k of scope) selected.add(k);
		},
		retain(present) {
			const keep = new Set(present);
			for (const k of [...selected]) if (!keep.has(k)) selected.delete(k);
		},
	};
}
