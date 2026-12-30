export const SETUP_CHANNELS = ['push', 'telegram', 'discord'] as const;
export type SetupChannel = (typeof SETUP_CHANNELS)[number];

/** `waiting`: linked, with no answer about a message yet. `reached`: the provider accepted one. `refused`: it turned one down. */
export type ChannelReach = 'none' | 'waiting' | 'reached' | 'refused';

export type SetupStepId = 'passkey' | 'recovery-codes' | 'channel';
export type SetupStepState = 'open' | 'waiting' | 'failed' | 'done';

export interface AccountHoldings {
	/** Null where the site offers no passkeys. */
	passkeys: number | null;
	recoveryCodesLeft: number;
	/** Only the channels that the site offers or the account already has. */
	channels: Partial<Record<SetupChannel, ChannelReach>>;
}

export interface AccountSetup {
	steps: { id: SetupStepId; state: SetupStepState }[];
	done: number;
	total: number;
	complete: boolean;
}

function channelStepState(reaches: readonly ChannelReach[]): SetupStepState {
	if (reaches.includes('reached')) return 'done';
	if (reaches.includes('refused')) return 'failed';
	return reaches.includes('waiting') ? 'waiting' : 'open';
}

/** The setup as the account stands now. Progress is never stored, so a step that comes undone shows at once. */
export function accountSetup({ passkeys, recoveryCodesLeft, channels }: AccountHoldings): AccountSetup {
	const reaches = Object.values(channels);
	const steps: AccountSetup['steps'] = [
		...(passkeys === null ? [] : [{ id: 'passkey', state: passkeys > 0 ? 'done' : 'open' } as const]),
		{ id: 'recovery-codes', state: recoveryCodesLeft > 0 ? 'done' : 'open' },
		...(reaches.length === 0 ? [] : [{ id: 'channel', state: channelStepState(reaches) } as const]),
	];
	const done = steps.filter(({ state }) => state === 'done').length;
	return { steps, done, total: steps.length, complete: done === steps.length };
}
