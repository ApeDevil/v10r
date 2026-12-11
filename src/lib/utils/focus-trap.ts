const FOCUSABLE_SELECTOR = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Stores the previously focused element and restores focus on cleanup.
 */
export function trapFocus(container: HTMLElement): () => void {
	const previouslyFocused = document.activeElement as HTMLElement | null;

	const focusableElements = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);

	focusableElements[0]?.focus();

	function handleKeydown(e: KeyboardEvent) {
		if (e.key !== 'Tab') return;

		// Re-query focusable elements in case DOM changed
		const currentFocusable = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
		const first = currentFocusable[0];
		const last = currentFocusable[currentFocusable.length - 1];

		if (e.shiftKey && document.activeElement === first) {
			e.preventDefault();
			last?.focus();
		} else if (!e.shiftKey && document.activeElement === last) {
			e.preventDefault();
			first?.focus();
		}
	}

	container.addEventListener('keydown', handleKeydown);

	return () => {
		container.removeEventListener('keydown', handleKeydown);
		previouslyFocused?.focus();
	};
}
