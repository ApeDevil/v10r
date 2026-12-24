import { describe, expect, it } from 'vitest';
import { createModalState } from './modals.svelte';

describe('app-level dialogs', () => {
	it('keeps at most one open: opening one replaces the other', () => {
		const modals = createModalState();
		modals.quickSearchOpen = true;
		modals.open('sessionExpiry');
		expect(modals.active).toBe('sessionExpiry');
		expect(modals.quickSearchOpen).toBe(false);
	});

	it('a palette that closes after being replaced does not close its replacement', () => {
		const modals = createModalState();
		modals.open('quickSearch');
		modals.open('sessionExpiry', { from: 'timer' });
		modals.quickSearchOpen = false;
		expect(modals.active).toBe('sessionExpiry');
		expect(modals.getData('from')).toBe('timer');
	});

	it('the same trigger closes what it opened', () => {
		const modals = createModalState();
		modals.toggle('quickSearch');
		modals.toggle('quickSearch');
		expect(modals.active).toBeNull();
	});
});
