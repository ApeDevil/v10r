/**
 * The colours of every HTML email the app sends (sign-in mail, account alerts, notifications).
 * Mail clients get no CSS custom properties and no stylesheet, so an email carries literal
 * inline colours; this module is the one place they are written. A policy leaf with no
 * imports: `auth/send-auth-email.ts` and `notifications/channels/email.ts` read it by file.
 */
export const EMAIL_THEME = {
	/** Headings and the one-time code. */
	heading: '#1a1a1a',
	/** Body text. */
	text: '#333',
	/** Secondary text (instructions under a heading). */
	muted: '#666',
	/** Fine print (why you got this mail). */
	faint: '#999',
	/** Horizontal rules. */
	rule: '#eee',
	/** The call-to-action button and its label. */
	action: '#18181b',
	onAction: '#fff',
	/** The panel behind a one-time code. */
	codeBackground: '#f4f4f5',
} as const;
