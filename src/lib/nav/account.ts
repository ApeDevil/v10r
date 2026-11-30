import * as m from '#lib/paraglide/messages.js';
import type { SectionTab } from './types';

/**
 * The account area's sections, in display order: the one list the account layout's tabs, the
 * user menu and site search read. Pages below a section (notification settings, the data
 * export) are reached from that section's page (`routes.gate.test.ts`).
 *
 * Kept out of `navItems` on purpose: the account area is per-user, and the global nav ships on
 * every page.
 */
export const accountSections: SectionTab[] = [
	{ label: m.nav_dashboard, href: '/account/dashboard', icon: 'i-lucide-layout-dashboard' },
	{ label: m.nav_settings, href: '/account/settings', icon: 'i-lucide-settings' },
	{ label: m.nav_notifications, href: '/account/notifications', icon: 'i-lucide-bell' },
	{ label: m.nav_my_feedback, href: '/account/feedback', icon: 'i-lucide-message-square' },
	{ label: m.nav_security, href: '/account/security', icon: 'i-lucide-shield-check' },
	{ label: m.nav_connections, href: '/account/connections', icon: 'i-lucide-plug' },
];
