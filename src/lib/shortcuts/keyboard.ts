import { browser } from '$app/env';
import { findShortcutByKeys } from './registry';

let sequenceKeys: string[] = [];
let sequenceTimeout: ReturnType<typeof setTimeout> | null = null;
const SEQUENCE_TIMEOUT_MS = 500;

export function initKeyboardHandler(): () => void {
	if (!browser) return () => {};

	const handleKeydown = (event: KeyboardEvent) => {
		if (shouldIgnoreEvent(event)) return;

		const keyString = buildKeyString(event);
		if (!keyString) return;

		if (isSequenceStart(keyString)) {
			handleSequence(keyString, event);
			return;
		}

		const shortcut = findShortcutByKeys(keyString);
		if (shortcut?.action) {
			event.preventDefault();
			shortcut.action();
		}
	};

	window.addEventListener('keydown', handleKeydown);

	return () => {
		window.removeEventListener('keydown', handleKeydown);
		if (sequenceTimeout) clearTimeout(sequenceTimeout);
	};
}

/**
 * Always allows modifier combos (Ctrl+K, Ctrl+J) and Escape through,
 * even when focused on inputs — only plain keys are ignored.
 */
function shouldIgnoreEvent(event: KeyboardEvent): boolean {
	if (event.key === 'Escape') return false;
	if (event.ctrlKey || event.metaKey || event.altKey) return false;

	const target = event.target as HTMLElement;
	const tagName = target.tagName.toLowerCase();

	if (tagName === 'input' || tagName === 'textarea') return true;
	if (target.isContentEditable) return true;

	return false;
}

/**
 * Examples: 'mod+k', 'shift+/', 'escape', 'g'
 */
function buildKeyString(event: KeyboardEvent): string | null {
	const parts: string[] = [];

	if (event.ctrlKey) parts.push('mod');
	if (event.altKey) parts.push('alt');
	if (event.shiftKey && !isSingleShiftKey(event)) parts.push('shift');

	const key = event.key.toLowerCase();

	if (key === 'escape') return 'escape';

	if (key.length === 1) {
		parts.push(key);
		return parts.join('+');
	}

	return null;
}

function isSingleShiftKey(event: KeyboardEvent): boolean {
	return event.key === 'Shift' && !event.metaKey && !event.ctrlKey && !event.altKey;
}

function isSequenceStart(keyString: string): boolean {
	return /^[a-z]$/.test(keyString);
}

function handleSequence(keyString: string, event: KeyboardEvent) {
	sequenceKeys.push(keyString);

	if (sequenceTimeout) clearTimeout(sequenceTimeout);

	const sequenceString = sequenceKeys.join(' ');
	const shortcut = findShortcutByKeys(sequenceString);

	if (shortcut?.action) {
		event.preventDefault();
		shortcut.action();
		resetSequence();
		return;
	}

	sequenceTimeout = setTimeout(() => {
		resetSequence();
	}, SEQUENCE_TIMEOUT_MS);
}

function resetSequence() {
	sequenceKeys = [];
	if (sequenceTimeout) {
		clearTimeout(sequenceTimeout);
		sequenceTimeout = null;
	}
}
