import { setupCopy } from '#lib/account-setup/setup-copy.ts';
import type { Locale } from '#lib/i18n/index.ts';
import { resolvedCopy } from '#lib/i18n/resolved-copy.ts';
import * as m from '#lib/paraglide/messages.js';

const WORDS = {
	lede: m.showcase_account_setup_lede,
	playHeading: m.showcase_account_setup_play_heading,
	pretendCodes: m.showcase_account_setup_pretend_codes,
	arrivedHeading: m.showcase_account_setup_arrived_heading,
	arrivedSubject: m.notif_channel_test_subject,
	arrivedBody: m.notif_channel_test_body,
	mishapHeading: m.showcase_account_setup_mishap_heading,
	mishapBody: m.showcase_account_setup_mishap_body,
	mishapNone: m.showcase_account_setup_mishap_none,
	losePasskey: m.showcase_account_setup_lose_passkey,
	useUpCodes: m.showcase_account_setup_use_up_codes,
	blockBot: m.showcase_account_setup_block_bot,
	unblockBot: m.showcase_account_setup_unblock_bot,
	leaveDiscord: m.showcase_account_setup_leave_discord,
	restart: m.showcase_account_setup_restart,
};

/** Resolved here, so that no page script carries the words in three languages. */
export const accountSetupShowcase = (locale: Locale) => ({
	setup: setupCopy(locale),
	words: resolvedCopy(WORDS, locale),
});
