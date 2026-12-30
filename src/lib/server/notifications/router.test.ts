import { describe, expect, it } from 'vitest';
import { channelsForSettings, emailWaitsForDigest, typesInDigest } from './router';

describe('channelsForSettings', () => {
	it('sends a security notice to every channel, whatever is switched off', () => {
		const settings = { emailSecurity: false, telegramSecurity: false, pushSecurity: false, mutedUntil: null };
		expect(channelsForSettings(settings, 'security')).toEqual(['email', 'telegram', 'discord', 'push']);
	});

	it('respects email setting per type', () => {
		const settings = {
			emailMention: true,
			mutedUntil: null,
		};

		const channels = channelsForSettings(settings, 'mention');
		expect(channels).toContain('email');
	});

	it('excludes email when setting is false', () => {
		const settings = {
			emailComment: false,
			mutedUntil: null,
		};

		const channels = channelsForSettings(settings, 'comment');
		expect(channels).not.toContain('email');
	});

	it('returns [] when globally muted (mutedUntil in future)', () => {
		const settings = {
			emailMention: true,
			mutedUntil: new Date(Date.now() + 60_000),
		};

		const channels = channelsForSettings(settings, 'mention');
		expect(channels).toEqual([]);
	});

	it('includes telegram when telegram setting is true', () => {
		const settings = {
			emailMention: false,
			telegramMention: true,
			mutedUntil: null,
		};

		const channels = channelsForSettings(settings, 'mention');
		expect(channels).toContain('telegram');
	});

	it('includes push when the push setting is true', () => {
		const settings = {
			emailMention: false,
			pushMention: true,
			mutedUntil: null,
		};

		const channels = channelsForSettings(settings, 'mention');
		expect(channels).toContain('push');
	});

	it('excludes push when the push setting is false', () => {
		expect(channelsForSettings({ emailMention: true, pushMention: false }, 'mention')).toEqual(['email']);
	});

	it('gives a new follower the same channels as a mention', () => {
		const settings = { telegramFollow: true, discordFollow: true, pushFollow: true, emailFollow: false };
		expect(channelsForSettings(settings, 'follow')).toEqual(['telegram', 'discord', 'push']);
	});

	it('never routes push for a type without a push column (success)', () => {
		const settings = {
			emailSuccess: true,
			mutedUntil: null,
		};

		const channels = channelsForSettings(settings, 'success');
		expect(channels).not.toContain('push');
	});

	describe('digestFrequency: never', () => {
		it('suppresses every external channel', () => {
			const settings = {
				emailMention: true,
				pushMention: true,
				mutedUntil: null,
				digestFrequency: 'never',
			};

			expect(channelsForSettings(settings, 'mention')).toEqual([]);
		});

		it('does not suppress security', () => {
			const settings = {
				emailSecurity: true,
				mutedUntil: null,
				digestFrequency: 'never',
			};

			expect(channelsForSettings(settings, 'security')).toContain('email');
		});

		it('any other value routes normally', () => {
			const settings = {
				emailMention: true,
				mutedUntil: null,
				digestFrequency: 'instant',
			};

			expect(channelsForSettings(settings, 'mention')).toContain('email');
		});
	});

	describe('mutedUntil vs security', () => {
		it('an active global mute does NOT suppress a security alert', () => {
			const settings = {
				emailSecurity: false,
				mutedUntil: new Date(Date.now() + 60_000),
			};

			expect(channelsForSettings(settings, 'security')).toContain('email');
		});

		it('an active global mute still suppresses everything else', () => {
			const settings = {
				emailMention: true,
				mutedUntil: new Date(Date.now() + 60_000),
			};

			expect(channelsForSettings(settings, 'mention')).toEqual([]);
		});
	});
});

describe('the email digest', () => {
	it('holds email back for daily and weekly only', () => {
		const waiting = ['instant', 'daily', 'weekly', 'never'].filter((digestFrequency) =>
			emailWaitsForDigest({ digestFrequency }),
		);
		expect(waiting).toEqual(['daily', 'weekly']);
	});

	it('reports the types whose email switch is on, and never security', () => {
		const settings = { emailMention: true, emailComment: false, emailSecurity: true, telegramComment: true };
		expect(typesInDigest(settings)).toEqual(['mention']);
		expect(typesInDigest({ ...settings, mutedUntil: new Date(Date.now() + 60_000) })).toEqual([]);
	});
});
