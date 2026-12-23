import { redirect } from '@sveltejs/kit';
import { fail, message, superValidate } from 'sveltekit-superforms';
import { valibot } from 'sveltekit-superforms/adapters';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { baseLocale, isLocale } from '#lib/paraglide/runtime.js';
import { userSettingsSchema } from '#lib/schemas/app/settings.ts';
import { requireStepUp } from '#lib/server/auth/step-up.ts';
import { getOrCreatePreferences, updatePreferences } from '#lib/server/db/preferences/mutations.ts';
import { updateDisplayName } from '#lib/server/db/user/index.ts';
import { deleteUserData, ErasureIncompleteError } from '#lib/server/privacy/index.ts';
import { AVATAR_ERROR_MESSAGES, removeAvatar, uploadAvatar, validateAvatar } from '#lib/server/store/avatar.ts';
import { parseSidebarWidth, SIDEBAR_WIDTH } from '#lib/state/sidebar-width.ts';
import type { Theme } from '#lib/types/db-enums.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, cookies }) => {
	if (!locals.user) redirect(303, localizeHref('/auth/login'));

	const prefs = await getOrCreatePreferences(locals.user.id);

	const form = await superValidate(
		{
			displayName: locals.user.name,
			theme: prefs.theme as Theme,
			displayDensity: prefs.displayDensity as 'compact' | 'comfortable' | 'spacious',
			locale: isLocale(prefs.locale) ? prefs.locale : baseLocale,
			timezone: prefs.timezone,
			dateFormat: prefs.dateFormat as 'relative' | 'absolute' | 'iso',
			// What this device shows (the cookie owns the width); the account's copy only when unset.
			sidebarWidth: parseSidebarWidth(cookies.get(SIDEBAR_WIDTH.cookie)) ?? prefs.sidebarWidth,
			reduceMotion: prefs.reduceMotion,
		},
		valibot(userSettingsSchema),
		{ errors: false },
	);

	return { title: m.nav_settings(), form, avatarUrl: locals.user.image };
};

export const actions: Actions = {
	default: async ({ request, locals, cookies }) => {
		if (!locals.user) redirect(303, localizeHref('/auth/login'));

		const form = await superValidate(request, valibot(userSettingsSchema));

		if (!form.valid) {
			return fail(400, { form });
		}

		const { displayName, theme, sidebarWidth, ...prefsData } = form.data;

		if (displayName !== locals.user.name) {
			await updateDisplayName(locals.user.id, displayName);
		}

		await updatePreferences(locals.user.id, { theme, sidebarWidth, ...prefsData });

		// Write theme cookie for SSR FOUC prevention (httpOnly:false — read client-side)
		cookies.set('theme', theme, {
			path: '/',
			maxAge: 31536000,
			sameSite: 'lax',
			httpOnly: false,
			secure: process.env.NODE_ENV === 'production',
		});

		cookies.set(SIDEBAR_WIDTH.cookie, String(sidebarWidth), {
			path: '/',
			maxAge: 31536000,
			sameSite: 'lax',
			httpOnly: false,
			secure: process.env.NODE_ENV === 'production',
		});

		return message(form, 'Settings saved.');
	},

	uploadAvatar: async ({ request, locals }) => {
		if (!locals.user) redirect(303, localizeHref('/auth/login'));

		const formData = await request.formData();
		const file = formData.get('avatar') as File | null;

		const validationError = validateAvatar(file);
		if (validationError || !file) {
			const error = validationError ?? 'no_file';
			return fail(error === 'storage_unavailable' ? 503 : 400, {
				avatarError: AVATAR_ERROR_MESSAGES[error],
			});
		}

		const avatarUrl = await uploadAvatar(locals.user.id, file);
		return { avatarUrl };
	},

	removeAvatar: async ({ locals }) => {
		if (!locals.user) redirect(303, localizeHref('/auth/login'));
		await removeAvatar(locals.user.id, locals.user.image ?? null);
		return { avatarUrl: null };
	},

	deleteAccount: async ({ request, locals }) => {
		if (!locals.user || !locals.session) redirect(303, localizeHref('/auth/login'));

		// Sensitive action: needs a fresh second-factor check when TOTP is enrolled.
		// The client opens StepUpDialog on `stepUpRequired` and resubmits.
		if (!(await requireStepUp(locals.user, locals.session.id))) {
			return fail(403, { stepUpRequired: true });
		}

		const formData = await request.formData();
		const confirmation = formData.get('confirmation');

		if (confirmation !== 'DELETE') {
			return fail(400, { error: 'Type DELETE to confirm account deletion' });
		}

		try {
			await deleteUserData(locals.user.id);
		} catch (err) {
			if (err instanceof ErasureIncompleteError) return fail(503, { error: err.message });
			throw err;
		}

		redirect(303, localizeHref('/'));
	},
};
