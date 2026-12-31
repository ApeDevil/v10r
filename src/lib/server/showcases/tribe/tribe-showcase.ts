import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { DemoCast, FollowNotice } from '#lib/showcases/tribe/demo-tribe.ts';

export function tribeShowcase(locale: Locale) {
	const words = (message: (inputs: Record<string, never>, options: { locale: Locale }) => string) =>
		message({}, { locale });
	const member = (name: string) => m.showcase_tribe_member({ name }, { locale });
	const visitor = words(m.showcase_tribe_visitor);
	const storyTitle = words(m.showcase_tribe_story_title);

	const cast: DemoCast = {
		visitor,
		posts: [
			{ author: member('Mira'), body: words(m.showcase_tribe_post_goosebumps) },
			{ author: member('Rex'), body: words(m.showcase_tribe_post_advert), role: 'reported' },
			{ author: member('Tomasz'), body: words(m.showcase_tribe_post_tide) },
			{ author: visitor, body: words(m.showcase_tribe_post_own), role: 'own-hidden' },
			{ author: member('Priya'), body: words(m.showcase_tribe_post_children) },
		],
		critiques: [
			{ author: member('Ife'), stars: 5, words: words(m.showcase_tribe_critique_quiet) },
			{ author: member('Jonas'), stars: 3, words: words(m.showcase_tribe_critique_short) },
			{ author: member('Mira'), stars: 5, words: words(m.showcase_tribe_critique_salt) },
		],
		laterPosts: [
			{ author: member('Jonas'), body: words(m.showcase_tribe_post_keeper) },
			{ author: member('Ife'), body: words(m.showcase_tribe_post_again) },
		],
	};
	const notices: Record<FollowNotice, string> = {
		sent: m.showcase_tribe_notice_sent({ title: storyTitle }, { locale }),
		waiting: words(m.showcase_tribe_notice_waiting),
		not_following: words(m.showcase_tribe_notice_not_following),
	};
	return {
		lede: words(m.showcase_tribe_lede),
		notice: words(m.showcase_tribe_notice),
		story: { title: storyTitle, body: words(m.showcase_tribe_story_body) },
		cast,
		label: m.tribe_label({}, { locale }),
		purpose: words(m.showcase_tribe_purpose),
		settings: words(m.showcase_tribe_settings),
		labelField: words(m.showcase_tribe_label_field),
		signedIn: words(m.showcase_tribe_signed_in),
		provenAge: words(m.showcase_tribe_proven_age),
		provenAgeNote: words(m.showcase_tribe_proven_age_note),
		tryHeading: words(m.showcase_tribe_try),
		steps: [
			{ icon: 'i-lucide-messages-square', text: words(m.showcase_tribe_try_discuss) },
			{ icon: 'i-lucide-star', text: words(m.showcase_tribe_try_rate) },
			{ icon: 'i-lucide-shield-alert', text: words(m.showcase_tribe_try_age) },
			{ icon: 'i-lucide-flag', text: words(m.showcase_tribe_try_report) },
			{ icon: 'i-lucide-scale', text: words(m.showcase_tribe_try_appeal) },
			{ icon: 'i-lucide-bell', text: words(m.showcase_tribe_try_follow) },
		],
		letMemberWrite: words(m.showcase_tribe_let_write),
		notices,
		startAgain: words(m.showcase_tribe_start_again),
		restarted: words(m.showcase_tribe_restarted),
	};
}
