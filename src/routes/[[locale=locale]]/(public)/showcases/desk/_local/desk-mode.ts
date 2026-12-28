/** Which Desk this browser opens: the one of the account (the demo for a visitor) or the one on this device. */
export type DeskMode = 'account' | 'local';

const DESK_MODE_KEY = 'desk-mode';

/** Storage can be refused altogether, and then the choice lasts as long as the page. */
export function preferredDeskMode(): DeskMode {
	try {
		return localStorage.getItem(DESK_MODE_KEY) === 'local' ? 'local' : 'account';
	} catch {
		return 'account';
	}
}

export function preferDeskMode(mode: DeskMode): void {
	try {
		if (mode === 'local') localStorage.setItem(DESK_MODE_KEY, mode);
		else localStorage.removeItem(DESK_MODE_KEY);
	} catch {
		return;
	}
}
