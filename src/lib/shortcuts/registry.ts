export type ShortcutCategory = 'global' | 'navigation' | 'desk';

export interface Shortcut {
	id: string;
	keys: string; // e.g., 'mod+k', 'g h' (two keys), '?'
	description: string;
	category: ShortcutCategory;
	/**
	 * `false` lists the chord in the shortcuts dialog without dispatching it:
	 * another handler owns the keystroke (the desk matches its chords against its
	 * own composed menus), and two dispatchers for one chord would fire twice.
	 */
	dispatch?: false;
	action?: () => void;
}

const shortcuts = new Map<string, Shortcut>();

/**
 * @returns Unregister function
 */
export function registerShortcut(shortcut: Shortcut): () => void {
	shortcuts.set(shortcut.id, shortcut);

	return () => {
		shortcuts.delete(shortcut.id);
	};
}

export function getShortcutsByCategory(): Record<ShortcutCategory, Shortcut[]> {
	const byCategory: Record<ShortcutCategory, Shortcut[]> = {
		global: [],
		navigation: [],
		desk: [],
	};

	for (const shortcut of shortcuts.values()) {
		byCategory[shortcut.category].push(shortcut);
	}

	return byCategory;
}

/**
 * Find the dispatchable shortcut for a key combination. Display-only entries
 * (`dispatch: false`) never match — their owner handles the keystroke.
 */
export function findShortcutByKeys(keys: string): Shortcut | undefined {
	for (const shortcut of shortcuts.values()) {
		if (shortcut.dispatch === false) continue;
		if (normalizeKeys(shortcut.keys) === normalizeKeys(keys)) {
			return shortcut;
		}
	}
	return undefined;
}

function normalizeKeys(keys: string): string {
	if (keys.includes(' ')) {
		return keys.toLowerCase();
	}

	const parts = keys.toLowerCase().split('+');
	const modifiers = parts.filter((p) => ['mod', 'ctrl', 'cmd', 'alt', 'shift'].includes(p));
	const key = parts.find((p) => !modifiers.includes(p));

	return [...modifiers.sort(), key].filter(Boolean).join('+');
}
