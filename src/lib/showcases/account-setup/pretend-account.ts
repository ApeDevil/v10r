import {
	type AccountHoldings,
	accountSetup,
	type ChannelReach,
	type SetupChannel,
} from '#lib/account-setup/account-setup.ts';

/** What the visitor pretends to own, and the two circumstances outside our site that decide whether a chat is reachable. */
export interface PretendAccount {
	holdings: AccountHoldings;
	startedBot: boolean;
	blockedBot: boolean;
	onDiscordServer: boolean;
	/** The channel that accepted the latest message. */
	arrivedOn: SetupChannel | null;
}

export type PretendMove =
	| 'add-passkey'
	| 'lose-passkey'
	| 'create-codes'
	| 'use-up-codes'
	| 'allow-push'
	| 'start-bot'
	| 'check-bot'
	| 'block-bot'
	| 'unblock-bot'
	| 'join-discord'
	| 'leave-discord'
	| 'link-discord';

export const PRETEND_CODES = ['MAKE-BELIEVE-0001', 'MAKE-BELIEVE-0002', 'MAKE-BELIEVE-0003'];

export function newPretendAccount(): PretendAccount {
	return {
		holdings: { passkeys: 0, recoveryCodesLeft: 0, channels: { push: 'none', telegram: 'none', discord: 'none' } },
		startedBot: false,
		blockedBot: false,
		onDiscordServer: false,
		arrivedOn: null,
	};
}

/** Every message to a linked chat gets the answer that the real service would give in these circumstances. */
export function pretendMessage(account: PretendAccount, channel: SetupChannel): PretendAccount {
	const refused = (channel === 'telegram' && account.blockedBot) || (channel === 'discord' && !account.onDiscordServer);
	const reach: ChannelReach = refused ? 'refused' : 'reached';
	return {
		...account,
		holdings: { ...account.holdings, channels: { ...account.holdings.channels, [channel]: reach } },
		arrivedOn: refused ? null : channel,
	};
}

/** Being turned away shows only with the next message, so a linked chat gets one at once. */
function messageIfLinked(account: PretendAccount, channel: SetupChannel): PretendAccount {
	return account.holdings.channels[channel] === 'none' ? account : pretendMessage(account, channel);
}

export function pretend(account: PretendAccount, move: PretendMove): PretendAccount {
	const holding = (changed: Partial<AccountHoldings>): PretendAccount => ({
		...account,
		holdings: { ...account.holdings, ...changed },
	});
	switch (move) {
		case 'add-passkey':
			return holding({ passkeys: 1 });
		case 'lose-passkey':
			return holding({ passkeys: 0 });
		case 'create-codes':
			return holding({ recoveryCodesLeft: PRETEND_CODES.length });
		case 'use-up-codes':
			return holding({ recoveryCodesLeft: 0 });
		case 'allow-push':
			return pretendMessage(account, 'push');
		case 'start-bot':
			return { ...account, startedBot: true, blockedBot: false };
		case 'check-bot':
			return account.startedBot ? pretendMessage(account, 'telegram') : account;
		case 'block-bot':
			return messageIfLinked({ ...account, blockedBot: true }, 'telegram');
		case 'unblock-bot':
			return { ...account, blockedBot: false };
		case 'join-discord':
			return { ...account, onDiscordServer: true };
		case 'leave-discord':
			return messageIfLinked({ ...account, onDiscordServer: false }, 'discord');
		case 'link-discord':
			return pretendMessage(account, 'discord');
	}
}

/** The mishaps that make sense for the account as it stands. */
export function possibleMishaps({ holdings, blockedBot, onDiscordServer }: PretendAccount): PretendMove[] {
	const { steps } = accountSetup(holdings);
	const done = (id: string) => steps.some((step) => step.id === id && step.state === 'done');
	const mishaps: [PretendMove, boolean][] = [
		['lose-passkey', done('passkey')],
		['use-up-codes', done('recovery-codes')],
		['block-bot', holdings.channels.telegram !== 'none' && !blockedBot],
		['unblock-bot', blockedBot],
		['leave-discord', holdings.channels.discord !== 'none' && onDiscordServer],
	];
	return mishaps.filter(([, possible]) => possible).map(([move]) => move);
}
