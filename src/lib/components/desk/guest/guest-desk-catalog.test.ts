import { describe, expect, it } from 'vitest';
import {
	clearGuestDesk,
	GUEST_LAYOUT_NAMES,
	GUEST_LAYOUTS,
	GUEST_PANEL_TYPES,
	guestPanelType,
} from './guest-desk-catalog.ts';

function leafTabs(node: (typeof GUEST_LAYOUTS)[keyof typeof GUEST_LAYOUTS]): string[] {
	return node.type === 'leaf' ? node.tabs : node.children.flatMap(leafTabs);
}

describe('guest desk catalog', () => {
	it.each(GUEST_LAYOUT_NAMES)('the %s layout places every panel type once', (name) => {
		expect(leafTabs(GUEST_LAYOUTS[name]).sort()).toEqual([...GUEST_PANEL_TYPES].sort());
	});

	it('names the type of a panel opened again from the activity bar', () => {
		expect(guestPanelType('notes')).toBe('notes');
		expect(guestPanelType('sheet-1767000000000')).toBe('sheet');
		expect(guestPanelType('editor')).toBeUndefined();
	});

	it('clears only the guest desk keys', () => {
		const values = new Map([
			['desk-guest:notes', 'x'],
			['desk-guest:desk-theme', 'y'],
			['desk-layout', 'z'],
		]);
		const storage = {
			get length() {
				return values.size;
			},
			key: (index: number) => [...values.keys()][index] ?? null,
			removeItem: (key: string) => values.delete(key),
		} as unknown as Storage;
		clearGuestDesk(storage);
		expect([...values.keys()]).toEqual(['desk-layout']);
	});
});
