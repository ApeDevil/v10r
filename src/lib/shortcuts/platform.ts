/**
 * Converts 'mod+k' → 'Ctrl+K'.
 * Converts 'g h' → 'G then H' for sequences.
 */
export function formatShortcut(shortcut: string): string {
	if (shortcut.includes(' ')) {
		return shortcut
			.split(' ')
			.map((k) => k.toUpperCase())
			.join(' then ');
	}

	const normalized = shortcut.replace(/mod/i, 'ctrl');

	const parts = normalized.split('+');

	const formatted = parts.map((part) => {
		const lower = part.toLowerCase();

		switch (lower) {
			case 'cmd':
			case 'ctrl':
				return 'Ctrl';
			case 'alt':
				return 'Alt';
			case 'shift':
				return '⇧';
			case 'escape':
			case 'esc':
				return 'Esc';
			default:
				return part.length === 1 ? part.toUpperCase() : part;
		}
	});

	return formatted.join('+');
}
