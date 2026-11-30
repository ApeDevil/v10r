/**
 * The sidebar width preference: one owner, every representation derived.
 *
 * - **Owner:** the `sidebar-width` cookie. It is per device (a width suits a screen, not an
 *   account), readable before hydration (`app.html`) and by the server (`+layout.server.ts`), so
 *   the first paint and the hydrated shell agree.
 * - **Derived:** the CSS custom properties (`sidebarGeometry`), the live rune state
 *   (`sidebar.svelte.ts`, seeded from the server's read of the cookie), other tabs (a broadcast
 *   of each change), and the account's copy in `user_preferences.sidebar_width`, written through on
 *   every change and shown in account settings only when this device has no cookie yet.
 * - `localStorage` holds no width (it held a second copy until Stage 8D, F-6).
 */
export const SIDEBAR_WIDTH = { min: 160, max: 320, default: 240, cookie: 'sidebar-width' } as const;

/** A stored width, or null when absent or out of range (never clamped: a bad value is ignored). */
export function parseSidebarWidth(raw: string | number | null | undefined): number | null {
	const width = Number(raw);
	return Number.isInteger(width) && width >= SIDEBAR_WIDTH.min && width <= SIDEBAR_WIDTH.max ? width : null;
}

export function clampSidebarWidth(px: number): number {
	return Math.max(SIDEBAR_WIDTH.min, Math.min(SIDEBAR_WIDTH.max, Math.round(px)));
}

/**
 * Icon, item and rail sizes for an expanded width. `app.html` repeats this formula inline (it runs
 * before any module loads); `sidebar-width.test.ts` evaluates that copy against this one.
 */
export function sidebarGeometry(expandedWidth: number): { icon: number; item: number; rail: number } {
	const icon = Math.max(18, Math.round(18 + (expandedWidth - 160) * (6 / 160)));
	const item = icon + Math.round(icon * 0.67); // icon padding scales with the icon
	const rail = item + 16; // item → rail padding (8 px each side)
	return { icon, item, rail };
}
