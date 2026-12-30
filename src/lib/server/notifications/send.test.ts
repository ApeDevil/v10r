import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockCreateNotification = vi.fn();
// `notifyUser` is async now (it may be a Redis PUBLISH) and is awaited inside
// waitUntil — a bare vi.fn() returning undefined would throw on `.catch`.
const mockNotifyUser = vi.fn().mockResolvedValue(undefined);
// `routeExternal` loads the settings row ONCE and passes it to the pure
// `channelsForSettings`: the test controls the channel list through this mock
// and the quiet-hours window through `mockSettings`.
const mockChannelsForSettings = vi.fn();
const mockCreateDeliveries = vi.fn();
const mockDeliverNotification = vi.fn();
const mockChannelSend = vi.fn();
let reachable = new Set<string>();

/** The settings row `getOrCreateSettings` returns. Quiet hours off by default. */
let mockSettings: Record<string, unknown> = { quietStart: null, quietEnd: null };

vi.mock('#lib/server/db/notifications/mutations.ts', () => ({
	createNotification: mockCreateNotification,
	getOrCreateSettings: vi.fn(async () => mockSettings),
}));

vi.mock('./stream', () => ({
	notifyUser: mockNotifyUser,
}));

vi.mock('./router', async (importOriginal) => ({
	...(await importOriginal<typeof import('./router')>()),
	channelsForSettings: mockChannelsForSettings,
}));

vi.mock('./deliver', () => ({
	deliverNotification: mockDeliverNotification,
}));

vi.mock('#lib/server/db/notifications/queries.ts', () => ({
	getReachableMessagingChannels: vi.fn(async () => reachable),
}));

let emailAddress: string | null = 'person@example.test';
vi.mock('#lib/server/db/user/index.ts', () => ({ getEmailAddress: async () => emailAddress }));

vi.mock('./outbox', () => ({
	createDeliveries: mockCreateDeliveries,
}));

vi.mock('./channels', () => ({
	getChannel: vi.fn(() => ({ send: mockChannelSend })),
}));

vi.mock('./render-message', () => ({
	renderNotification: vi.fn((key: string) => `rendered:${key}`),
}));

vi.mock('#lib/server/db/index.ts', () => ({
	db: {
		select: vi.fn(() => ({
			from: vi.fn(() => ({
				where: vi.fn(() => ({
					limit: vi.fn(() => [{ locale: 'de', timeZone: 'UTC' }]),
				})),
			})),
		})),
	},
}));

// Partial mock: the schema modules imported by send.ts need the real
// pg-core column builders — only stub what the test controls.
vi.mock('drizzle-orm', async (importOriginal) => {
	const actual = await importOriginal<typeof import('drizzle-orm')>();
	return { ...actual, eq: vi.fn() };
});

vi.mock('#lib/server/db/schema/personalization/user-preferences.ts', () => ({
	userPreferences: { userId: 'userId', locale: 'locale', timezone: 'timezone' },
}));

const { sendNotification, sendNotificationAndWait } = await import('./send');

/** routeExternal is fire-and-forget — let its microtasks settle. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('sendNotification', () => {
	const input = {
		userId: 'user-1',
		type: 'mention' as const,
		messageKey: 'notif_mention' as const,
		messageParams: {},
	};

	const fakeNotification = {
		id: 'notif-1',
		userId: 'user-1',
		type: 'mention',
		messageKey: 'notif_mention' as const,
		messageParams: {},
		actionUrl: null,
		createdAt: new Date(),
	};

	beforeEach(() => {
		vi.clearAllMocks();
		mockSettings = { quietStart: null, quietEnd: null };
		mockCreateNotification.mockResolvedValue(fakeNotification);
		mockChannelsForSettings.mockReturnValue([]);
		mockCreateDeliveries.mockResolvedValue([]);
		mockDeliverNotification.mockResolvedValue(undefined);
		reachable = new Set(['telegram', 'discord']);
		emailAddress = 'person@example.test';
		mockChannelSend.mockResolvedValue({ success: true });
	});

	it('calls notifyUser with SSE payload', async () => {
		await sendNotification(input);
		expect(mockNotifyUser).toHaveBeenCalledWith('user-1', {
			type: 'new',
			notification: expect.objectContaining({
				id: 'notif-1',
				type: 'mention',
				messageKey: 'notif_mention' as const,
			}),
		});
	});

	it('external routing failure does not throw', async () => {
		mockChannelsForSettings.mockImplementation(() => {
			throw new Error('routing boom');
		});

		// send() itself should not throw — routing is async/caught
		const result = await sendNotification(input);
		expect(result).toBe(fakeNotification);
	});

	it('partitions push OUT of the outbox and sends it synchronously', async () => {
		mockChannelsForSettings.mockReturnValue(['email', 'push']);

		await sendNotification(input);
		await flush();

		// Outbox gets only the durable channels — push must never become a pending row.
		expect(mockCreateDeliveries).toHaveBeenCalledWith('notif-1', ['email']);
		// Push goes straight to the channel with the no-PII contract.
		expect(mockChannelSend).toHaveBeenCalledWith({
			to: 'user-1',
			subject: expect.any(String),
			body: 'rendered:notif_push_mention',
			navigate: '/account/notifications?n=notif-1',
			lang: 'de',
		});
	});

	it('push-only routing skips the outbox entirely', async () => {
		mockChannelsForSettings.mockReturnValue(['push']);

		await sendNotification(input);
		await flush();

		expect(mockCreateDeliveries).not.toHaveBeenCalled();
		expect(mockChannelSend).toHaveBeenCalled();
	});

	it('delivers what it has scheduled in the same go, on every platform', async () => {
		mockChannelsForSettings.mockReturnValue(['email', 'telegram']);

		await sendNotification(input);
		await flush();

		expect(mockDeliverNotification).toHaveBeenCalledExactlyOnceWith('notif-1', 'de');
	});

	it.each(['daily', 'weekly'])('leaves only email to the %s digest', async (digestFrequency) => {
		mockChannelsForSettings.mockReturnValue(['email', 'telegram', 'discord', 'push']);
		mockSettings = { ...mockSettings, digestFrequency };

		await sendNotification(input);
		await flush();

		expect(mockCreateDeliveries).toHaveBeenCalledWith('notif-1', ['telegram', 'discord']);
		expect(mockChannelSend).toHaveBeenCalled();
	});

	it('sends a security email at once whatever the digest says', async () => {
		mockChannelsForSettings.mockReturnValue(['email']);
		mockSettings = { ...mockSettings, digestFrequency: 'daily' };

		await sendNotification({ ...input, type: 'security' });
		await flush();

		expect(mockCreateDeliveries).toHaveBeenCalledWith('notif-1', ['email']);
	});

	it('leaves out a chat that is not connected and the channel the event has just added', async () => {
		mockChannelsForSettings.mockReturnValue(['email', 'telegram', 'discord']);
		reachable = new Set(['discord']);
		await sendNotificationAndWait({ ...input, type: 'security' });
		expect(mockCreateDeliveries).toHaveBeenLastCalledWith('notif-1', ['email', 'discord']);

		await sendNotificationAndWait({ ...input, type: 'security', exceptChannel: 'discord' });
		expect(mockCreateDeliveries).toHaveBeenLastCalledWith('notif-1', ['email']);
	});

	it('schedules no email for an account without an address', async () => {
		mockChannelsForSettings.mockReturnValue(['email', 'telegram']);
		emailAddress = null;
		await sendNotificationAndWait({ ...input, type: 'security' });
		expect(mockCreateDeliveries).toHaveBeenCalledWith('notif-1', ['telegram']);
	});

	it('delivers the messages even when push fails, and push even when the outbox does', async () => {
		mockChannelsForSettings.mockReturnValue(['email', 'push']);
		mockChannelSend.mockRejectedValueOnce(new Error('push down'));
		await sendNotificationAndWait(input);
		expect(mockDeliverNotification).toHaveBeenCalledOnce();

		mockCreateDeliveries.mockRejectedValueOnce(new Error('outbox down'));
		await sendNotificationAndWait(input);
		expect(mockChannelSend).toHaveBeenCalledTimes(2);
	});

	describe('quiet hours', () => {
		// The db mock returns a fixed row for every select, so `timezone` resolves
		// to the string 'UTC' below via the shared fixture.
		it('suppresses BOTH the outbox and push inside the window', async () => {
			mockChannelsForSettings.mockReturnValue(['email', 'push']);
			mockSettings = { quietStart: '00:00', quietEnd: '23:59' };

			await sendNotification(input);
			await flush();

			// Push bypasses the outbox entirely, so a check placed in the outbox
			// path alone would leave the 3am lock-screen buzz — the whole point.
			expect(mockCreateDeliveries).not.toHaveBeenCalled();
			expect(mockChannelSend).not.toHaveBeenCalled();
		});

		it('still delivers the in-app notification and its live frame', async () => {
			mockChannelsForSettings.mockReturnValue(['email']);
			mockSettings = { quietStart: '00:00', quietEnd: '23:59' };

			await sendNotification(input);
			await flush();

			expect(mockNotifyUser).toHaveBeenCalled();
			expect(mockCreateDeliveries).not.toHaveBeenCalled();
		});

		it('security alerts are exempt', async () => {
			mockChannelsForSettings.mockReturnValue(['email']);
			mockSettings = { quietStart: '00:00', quietEnd: '23:59' };

			await sendNotification({ ...input, type: 'security' });
			await flush();

			expect(mockCreateDeliveries).toHaveBeenCalledWith('notif-1', ['email']);
		});

		it('delivers normally outside the window', async () => {
			mockChannelsForSettings.mockReturnValue(['email']);
			mockSettings = { quietStart: null, quietEnd: null };

			await sendNotification(input);
			await flush();

			expect(mockCreateDeliveries).toHaveBeenCalledWith('notif-1', ['email']);
		});
	});
});
