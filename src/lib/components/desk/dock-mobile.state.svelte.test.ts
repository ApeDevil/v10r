import { describe, expect, it } from 'vitest';
import { createDockMobileState } from './dock-mobile.state.svelte';

describe('mobile surfaces', () => {
	it('opening one surface closes the other', () => {
		const mobile = createDockMobileState();
		mobile.panelsOpen = true;
		mobile.commandsOpen = true;
		expect([mobile.panelsOpen, mobile.commandsOpen]).toEqual([false, true]);
	});

	it('a late close from the surface that already left does not close the current one', () => {
		const mobile = createDockMobileState();
		mobile.toggle('panels');
		mobile.toggle('commands');
		mobile.panelsOpen = false;
		expect(mobile.commandsOpen).toBe(true);
	});

	it('two docks do not share a surface', () => {
		const first = createDockMobileState();
		const second = createDockMobileState();
		first.panelsOpen = true;
		expect(second.panelsOpen).toBe(false);
	});
});
