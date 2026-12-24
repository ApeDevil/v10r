import { browser } from '$app/env';
import { findShortcutByKeys } from './registry';

const SEQUENCE_TIMEOUT_MS = 500;

export function initKeyboardHandler(): () => void {
	if (!browser) return () => {};

	let sequenceStart = '';
	let sequenceTimeout: ReturnType<typeof setTimeout> | undefined;

	const handleKeydown = (event: KeyboardEvent) => {
		if (shouldIgnoreEvent(event)) return;

		const keys = keyStringOf(event);
		const shortcut = (sequenceStart && findShortcutByKeys(`${sequenceStart} ${keys}`)) || findShortcutByKeys(keys);

		clearTimeout(sequenceTimeout);
		sequenceStart = shortcut ? '' : keys;
		sequenceTimeout = setTimeout(() => {
			sequenceStart = '';
		}, SEQUENCE_TIMEOUT_MS);

		if (shortcut?.action) {
			event.preventDefault();
			shortcut.action();
		}
	};

	window.addEventListener('keydown', handleKeydown);

	return () => {
		window.removeEventListener('keydown', handleKeydown);
		clearTimeout(sequenceTimeout);
	};
}

/**
 * Modifier combos (Ctrl+K, Ctrl+J) and Escape work even from an input; plain keys do not.
 * Ignored everywhere: an input method's keystrokes, a held key repeating, and the keyless
 * keydown a browser sends when it fills a form.
 */
function shouldIgnoreEvent(event: KeyboardEvent): boolean {
	if (!event.key || event.isComposing || event.repeat) return true;
	if (event.key === 'Escape' || event.ctrlKey || event.metaKey || event.altKey) return false;

	const target = event.target as HTMLElement;
	return target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName);
}

/**
 * Examples: 'mod+k', 'mod+shift+r', '?', 'escape', 'g'. `mod` is Ctrl or ⌘. Shift counts only
 * with a letter: any other character already is what Shift made of the key, on every layout.
 */
function keyStringOf(event: KeyboardEvent): string {
	const key = latinKeyOf(event);
	if (key === 'escape') return key;
	const parts = [key];
	if (event.shiftKey && key !== key.toUpperCase()) parts.unshift('shift');
	if (event.altKey) parts.unshift('alt');
	if (event.ctrlKey || event.metaKey) parts.unshift('mod');
	return parts.join('+');
}

/** With Ctrl or ⌘ held, a layout without Latin letters (Russian `л`) means the key's Latin letter. */
function latinKeyOf(event: KeyboardEvent): string {
	const latin = /^Key([A-Z])$/.exec(event.code ?? '');
	const typedLatin = event.key.length !== 1 || event.key <= '\u007f';
	return ((event.ctrlKey || event.metaKey) && !typedLatin && latin ? latin[1] : event.key).toLowerCase();
}
