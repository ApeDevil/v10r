import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ browser: true }));

const { initKeyboardHandler } = await import('./keyboard');
const { registerShortcut } = await import('./registry');

const page = { tagName: 'BODY', isContentEditable: false };
let keydown: (event: KeyboardEvent) => void;
let cleanups: (() => void)[];
const fired = vi.fn();

function press(key: string | undefined, init: Record<string, unknown> = {}) {
	const event = { key, target: page, preventDefault: vi.fn(), ...init };
	keydown(event as unknown as KeyboardEvent);
	return event;
}

beforeEach(() => {
	vi.useFakeTimers();
	fired.mockClear();
	vi.stubGlobal('window', {
		addEventListener: (_: string, listener: typeof keydown) => {
			keydown = listener;
		},
		removeEventListener: vi.fn(),
	});
	cleanups = ['mod+k', 'mod+shift+r', '?', 'g h', 'escape'].map((keys) =>
		registerShortcut({
			id: `test:${keys}`,
			keys,
			description: keys,
			category: 'global',
			action: () => fired(keys),
		}),
	);
	cleanups.push(initKeyboardHandler());
});

afterEach(() => {
	for (const cleanup of cleanups) cleanup();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('keyboard shortcut dispatch', () => {
	it('fires the help shortcut from the character typed, whatever keys a layout needs for it', () => {
		press('?', { shiftKey: true });
		press('?');
		expect(fired.mock.calls).toEqual([['?'], ['?']]);
	});

	it('takes Ctrl and ⌘ as the same modifier, and keeps Shift significant for letters', () => {
		expect(press('k', { ctrlKey: true }).preventDefault).toHaveBeenCalled();
		press('k', { metaKey: true });
		press('R', { ctrlKey: true, shiftKey: true });
		press('r', { ctrlKey: true });
		expect(fired.mock.calls).toEqual([['mod+k'], ['mod+k'], ['mod+shift+r']]);
	});

	it('reaches a letter shortcut from a layout without Latin letters, but never remaps one that has them', () => {
		press('л', { code: 'KeyK', ctrlKey: true });
		press('К', { code: 'KeyR', metaKey: true, shiftKey: true });
		press('t', { code: 'KeyK', ctrlKey: true });
		press('п', { code: 'KeyG' });
		expect(fired.mock.calls).toEqual([['mod+k'], ['mod+shift+r']]);
	});

	it('runs a two-key sequence, also after an unrelated key, and lets it lapse', () => {
		press('x');
		press('g');
		press('h');
		expect(fired).toHaveBeenCalledExactlyOnceWith('g h');
		press('g');
		vi.advanceTimersByTime(501);
		press('h');
		expect(fired).toHaveBeenCalledTimes(1);
	});

	it.each([
		{ tagName: 'INPUT' },
		{ tagName: 'TEXTAREA' },
		{ tagName: 'SELECT' },
		{ tagName: 'DIV', isContentEditable: true },
	])('leaves plain keys to the field being used: %o', (target) => {
		press('?', { target });
		press('g', { target });
		press('h', { target });
		expect(fired).not.toHaveBeenCalled();
		press('k', { target, ctrlKey: true });
		press('Escape', { target });
		expect(fired.mock.calls).toEqual([['mod+k'], ['escape']]);
	});

	it('ignores an input method composing, a held key repeating and the keyless event of autofill', () => {
		press('Escape', { isComposing: true });
		press('k', { ctrlKey: true, repeat: true });
		expect(() => press(undefined)).not.toThrow();
		expect(fired).not.toHaveBeenCalled();
	});
});
