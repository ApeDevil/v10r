import { fail, redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/i18n/index.ts';
import { createLimiter } from '#lib/server/http/rate-limit.ts';
import { sendNotification } from '#lib/server/notifications/index.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Each preset uses a stable `notif_*` key; render at viewer/delivery time
 * via `renderNotification` (`#lib/server/notifications/render-message.ts`).
 */
const PRESETS: Record<string, string> = {
	mention: 'notif_mention',
	comment: 'notif_comment',
	system: 'notif_system',
	success: 'notif_success',
	security: 'notif_security',
	follow: 'notif_follow',
};

const VALID_TYPES = Object.keys(PRESETS);

const PAGE_TITLE = 'Send - Notifications - Showcases';

const signInFirst = () => localizeHref(`/auth/login?returnTo=${encodeURIComponent('/showcases/notifications/send')}`);

/**
 * A send fans out to every channel the account connected: email, Telegram, Discord, web push.
 * Email and the bots have free quotas, so a showcase send is bounded per account.
 */
const sendLimiter = createLimiter('rl:showcase:notification-send', 10, '1 h');

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) return { title: PAGE_TITLE, signedOut: true, notificationTypes: VALID_TYPES };

	return {
		title: PAGE_TITLE,
		signedOut: false,
		notificationTypes: VALID_TYPES,
	};
};

export const actions: Actions = {
	quickSend: async ({ request, locals }) => {
		if (!locals.user) redirect(303, signInFirst());
		if (!(await sendLimiter.limit(locals.user.id)).success) {
			return fail(429, { error: 'Ten showcase sends an hour. Try again later.' });
		}

		const formData = await request.formData();
		const type = formData.get('type')?.toString();

		if (!type || !VALID_TYPES.includes(type)) {
			return fail(400, { error: 'Invalid notification type' });
		}

		await sendNotification({
			userId: locals.user.id,
			type: type as 'mention' | 'comment' | 'system' | 'success' | 'security' | 'follow',
			messageKey: PRESETS[type],
			messageParams: {},
		});

		return { sent: true };
	},

	customSend: async ({ request, locals }) => {
		if (!locals.user) redirect(303, signInFirst());
		if (!(await sendLimiter.limit(locals.user.id)).success) {
			return fail(429, { error: 'Ten showcase sends an hour. Try again later.' });
		}

		const formData = await request.formData();
		const type = formData.get('type')?.toString();
		const customText = formData.get('title')?.toString()?.trim();

		if (!type || !VALID_TYPES.includes(type)) {
			return fail(400, { error: 'Invalid notification type' });
		}

		if (!customText) {
			return fail(400, { error: 'Title is required' });
		}

		// Custom showcase sends use the generic `notif_custom` template with the
		// supplied text as a parameter, demonstrating ICU interpolation.
		await sendNotification({
			userId: locals.user.id,
			type: type as 'mention' | 'comment' | 'system' | 'success' | 'security' | 'follow',
			messageKey: 'notif_custom',
			messageParams: { text: customText },
		});

		return { sent: true };
	},
};

export const prerender = false;
