import { describe, expect, it } from 'vitest';
import { createPanelMenusState } from './panel-menus.state.svelte';

const menus = (label: string) => ({ menuBar: [{ label, items: [] }] });
const labels = (state: ReturnType<typeof createPanelMenusState>, panelId: string) =>
	state.getMenus(panelId).menuBar.map((menu) => menu.label);

describe('panel menu registry', () => {
	it('two docks on one page do not see each other’s menus', () => {
		const first = createPanelMenusState();
		const second = createPanelMenusState();
		first.register('p1', menus('Sheet'));
		expect(labels(first, 'p1')).toEqual(['Sheet']);
		expect(labels(second, 'p1')).toEqual([]);
	});

	it('keeps menus per panel instance and drops them when the panel goes', () => {
		const state = createPanelMenusState();
		const leave = state.register('sheet-a', menus('A'));
		state.register('sheet-b', menus('B'));
		leave();
		expect(labels(state, 'sheet-a')).toEqual([]);
		expect(labels(state, 'sheet-b')).toEqual(['B']);
	});
});
