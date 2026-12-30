/**
 * PERSONAL DATA REPORT — the single source of truth for "all data we hold
 * about this user" (GDPR Art 15 access / Art 20 portability).
 *
 * One aggregator, many consumers: the /account/data page load and the
 * /api/account/data + /api/account/data/export endpoints. Surfaces must never
 * hand-assemble this — they call collectUserData() so the definition of
 * "all my data" cannot drift between them.
 *
 * Import direction: this module reads ONLY from #lib/server/db (the import
 * sink) — never from peer domains.
 *
 * Hard rules (compliance, not style):
 * - Secret columns (account tokens, session.token, password) are projected
 *   out at query level — only presence/scope/expiry may appear here.
 * - Prior-session IPs are masked (Art 15(4): a shared device means a
 *   historical IP can be a third party's data). The CURRENT session is
 *   shown in full — it is the requester's own connection.
 * - Each section degrades independently (settle() wrapper): one failed
 *   read renders that section unavailable, it never 500s the whole report.
 * - Analytics comes in TWO lanes and only one of them belongs here.
 *   `analytics.user_events` IS included (`behavior` section): it is keyed by
 *   user id, so it is plainly this user's data under Art 15.
 *   `analytics.events` is deliberately ABSENT: it is keyed by a hashed
 *   visitorId, and re-identifying that hash requires a documented Art 6(4)
 *   basis that does not exist. Do not add it without one — and note that
 *   joining the two lanes would not merely widen this report, it would move
 *   the anonymous lane onto a different legal footing entirely.
 */
import { isIP } from 'node:net';
import { and, count, eq, isNotNull, isNull, max, or, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { getPreferences } from '#lib/server/db/preferences/index.ts';
import { conversation } from '#lib/server/db/schema/ai/conversation.ts';
import { turn } from '#lib/server/db/schema/ai/turn.ts';
import { userEvents } from '#lib/server/db/schema/analytics/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { accountRecoveryCode } from '#lib/server/db/schema/auth/account-recovery-code.ts';
import { oauthClient, oauthConsent } from '#lib/server/db/schema/auth/oauth-provider.ts';
import { comment } from '#lib/server/db/schema/blog/comment.ts';
import { file as deskFile } from '#lib/server/db/schema/desk/file.ts';
import { deskWorkspace } from '#lib/server/db/schema/desk/workspace.ts';
import { feedback } from '#lib/server/db/schema/feedback/index.ts';
import { userDiscordAccounts } from '#lib/server/db/schema/notifications/discord.ts';
import { userTelegramAccounts } from '#lib/server/db/schema/notifications/telegram.ts';
import { customPalettes } from '#lib/server/db/schema/personalization/custom-palettes.ts';
import { imageAsset, imageMetadata } from '#lib/server/db/schema/showcase/image-metadata.ts';
import {
	tribe,
	tribeAgeVote,
	tribeDecision,
	tribeFollow,
	tribeMember,
	tribePost,
	tribeRating,
	tribeReport,
} from '#lib/server/db/schema/tribe/index.ts';
import {
	getUserOAuthSummary,
	getUserProfile,
	getUserSessions,
	listPasskeyDtos,
	realAddress,
} from '#lib/server/db/user/index.ts';
import { describeFailure } from '#lib/server/errors/index.ts';

export const REPORT_SCHEMA_VERSION = '2026-12-30';

/** Legal basis per domain — Art 20 portability applies only to consent/contract data. */
export type LegalBasis = 'contract' | 'consent';

interface Section<T> {
	available: boolean;
	basis: LegalBasis;
	/** True when the user can take this domain with them (GDPR Art 20). */
	portable: boolean;
	data: T | null;
}

export interface PersonalDataReport {
	meta: {
		schemaVersion: string;
		userId: string;
		generatedAt: string;
		art15: true;
	};
	identity: Section<{
		id: string;
		name: string;
		email: string | null;
		emailVerified: boolean;
		image: string | null;
		createdAt: string;
	}>;
	sessions: Section<{
		current: SessionEntry | null;
		prior: SessionEntry[];
	}>;
	oauthAccounts: Section<
		{
			provider: string;
			scope: string | null;
			linkedAt: string | null;
			hasAccessToken: boolean;
			hasRefreshToken: boolean;
			accessTokenExpiresAt: string | null;
		}[]
	>;
	/**
	 * External applications (OAuth clients such as MCP hosts) the user authorized to call a
	 * protected service. The client's name is what it declared about itself; no token, code or
	 * secret is ever part of this section, and no model the application sent is stored at all.
	 */
	applicationAuthorizations: Section<
		{
			clientId: string;
			declaredName: string | null;
			scopes: string[];
			resources: string[] | null;
			authorizedAt: string;
			updatedAt: string;
		}[]
	>;
	preferences: Section<Record<string, unknown> | null>;
	/**
	 * Counts only, and therefore `portable: false`. Conversation transcripts and
	 * desk file contents are bulk user data that belongs in a dedicated export,
	 * not inline in this summary — claiming Art-20 portability for a tally would
	 * be a false claim about what the user actually received.
	 */
	ai: Section<{ conversationCount: number; turnCount: number; totalTokens: number }>;
	/** Counts only — see the note on `ai`. */
	desk: Section<{ workspaceCount: number; fileCount: number }>;
	notifications: Section<{ telegramLinked: boolean; discordLinked: boolean }>;
	/** Full comment bodies — small, user-authored, genuinely portable. */
	blogComments: Section<{
		count: number;
		items: Array<{
			postId: string;
			locale: string;
			body: string;
			status: string;
			createdAt: Date;
			editedAt: Date | null;
		}>;
	}>;
	tribes: Section<{
		memberships: Array<TribeSeedColumns & { joinedAt: Date; lastVisitedAt: Date }>;
		posts: Array<
			TribeSeedColumns & {
				body: string | null;
				status: string;
				createdAt: Date;
				editedAt: Date | null;
				deletedAt: Date | null;
			}
		>;
		ratings: Array<
			TribeSeedColumns & { stars: number; critique: string | null; critiqueStatus: string; updatedAt: Date }
		>;
		ageVotes: Array<TribeSeedColumns & { ageLevel: number; castAt: Date }>;
		follows: Array<TribeSeedColumns & { followedAt: Date }>;
		reports: Array<TribeSeedColumns & { reason: string; note: string | null; status: string; createdAt: Date }>;
		appeals: Array<TribeSeedColumns & { appeal: string | null; appealedAt: Date | null }>;
	}>;
	/**
	 * Feedback sent while signed in, in full — the user's own words and the technical context
	 * they chose to attach. The admin's triage note is an internal working note and is not
	 * part of this portability export; a formal access request (Art. 15) is answered by hand
	 * and covers personal data in notes too (docs/blueprint/feedback/request-driven-development.md §R.1).
	 */
	feedback: Section<{
		count: number;
		items: Array<{
			id: string;
			category: string;
			subject: string;
			body: string;
			rating: number | null;
			contactEmail: string | null;
			status: string;
			submittedAt: Date;
			/** Null when the submitter did not tick "attach technical context". */
			technicalContext: {
				page: string;
				route: string | null;
				errorId: string | null;
				appVersion: string | null;
				/** Whether the analytics journey was linked; the key itself is internal. */
				journeyLinked: boolean;
			} | null;
		}>;
	}>;
	/** Full palette definitions — the user's own design work. */
	palettes: Section<{
		count: number;
		items: Array<{
			id: string;
			name: string;
			description: string;
			basePaletteId: string;
			lightColors: Record<string, string>;
			darkColors: Record<string, string>;
			accentOffset: number;
			createdAt: Date;
		}>;
	}>;
	/**
	 * Image Metadata Reader. withGpsCount = records where the user opted to
	 * persist location. Counts only — see the note on `ai`.
	 */
	images: Section<{ imageCount: number; metadataCount: number; withGpsCount: number }>;
	/**
	 * Authenticated-lane analytics (`analytics.user_events`) — how this user has
	 * used their own account area. NOT the anonymous visitor trail, which stays
	 * out of this report by design.
	 */
	behavior: Section<{
		eventCount: number;
		firstSeen: string | null;
		lastSeen: string | null;
		topRoutes: { route: string; count: number }[];
	}>;
	security: Section<{
		twoFactorEnabled: boolean;
		recoveryCodes: { left: number; createdAt: string | null };
		passkeys: {
			name: string | null;
			authenticatorLabel: string | null;
			deviceType: string;
			backedUp: boolean;
			createdAt: string | null;
			lastUsedAt: string | null;
		}[];
	}>;
}

interface TribeSeedColumns {
	seedType: string;
	seedId: string;
}

interface SessionEntry {
	createdAt: string;
	expiresAt: string;
	/** Current session: raw. Prior sessions: masked to 2 octets/groups. */
	ipAddress: string | null;
	userAgent: string | null;
	isCurrent: boolean;
}

const FULLY_MASKED = 'xxxx';

const maskIpv4 = (first: number | string, second: number | string) => `${first}.${second}.xxx.xxx`;

/** Keeps 2 octets (v4) or 2 groups (v6) for display; text that is no plain address is masked whole. */
export function maskIp(ip: string): string {
	const family = isIP(ip);
	if (family === 0) return FULLY_MASKED;
	if (family === 4) {
		const [first, second] = ip.split('.');
		return maskIpv4(first, second);
	}

	const [withoutZone] = ip.split('%');
	const canonical = new URL(`http://[${withoutZone}]`).hostname.slice(1, -1);
	const mappedIpv4 = /^::ffff:([0-9a-f]{1,4}):[0-9a-f]{1,4}$/.exec(canonical);
	if (mappedIpv4) {
		const firstTwoOctets = Number.parseInt(mappedIpv4[1], 16);
		return maskIpv4(firstTwoOctets >> 8, firstTwoOctets & 0xff);
	}
	const [first, second] = canonical.split(':');
	return `${first || '0'}:${second || '0'}:xxxx:xxxx:xxxx:xxxx`;
}

/** Wrap a section read so a failure degrades to unavailable instead of throwing. */
async function settle<T>(basis: LegalBasis, portable: boolean, read: () => Promise<T>): Promise<Section<T>> {
	try {
		return { available: true, basis, portable, data: await read() };
	} catch (err) {
		console.error('[privacy] section read failed:', describeFailure(err));
		return { available: false, basis, portable, data: null };
	}
}

async function countWhere(read: () => Promise<{ value: number }[]>): Promise<number> {
	const [row] = await read();
	return row?.value ?? 0;
}

export interface UserContentCounts {
	conversations: number;
	comments: number;
	feedback: number;
	palettes: number;
}

export async function countUserContent(userId: string): Promise<UserContentCounts> {
	const [conversations, comments, feedbackCount, palettes] = await Promise.all([
		countWhere(() => db.select({ value: count() }).from(conversation).where(eq(conversation.userId, userId))),
		countWhere(() => db.select({ value: count() }).from(comment).where(eq(comment.authorId, userId))),
		countWhere(() => db.select({ value: count() }).from(feedback).where(eq(feedback.userId, userId))),
		countWhere(() => db.select({ value: count() }).from(customPalettes).where(eq(customPalettes.createdBy, userId))),
	]);
	return { conversations, comments, feedback: feedbackCount, palettes };
}

async function collectTribeParticipation(userId: string) {
	const seed = { seedType: tribe.seedType, seedId: tribe.seedId };
	const [memberships, posts, ratings, ageVotes, follows, reports, appeals] = await Promise.all([
		db
			.select({ ...seed, joinedAt: tribeMember.joinedAt, lastVisitedAt: tribeMember.lastVisitedAt })
			.from(tribeMember)
			.innerJoin(tribe, eq(tribe.id, tribeMember.tribeId))
			.where(eq(tribeMember.userId, userId)),
		db
			.select({
				...seed,
				body: tribePost.body,
				status: tribePost.status,
				createdAt: tribePost.createdAt,
				editedAt: tribePost.editedAt,
				deletedAt: tribePost.deletedAt,
			})
			.from(tribePost)
			.innerJoin(tribe, eq(tribe.id, tribePost.tribeId))
			.where(eq(tribePost.authorId, userId)),
		db
			.select({
				...seed,
				stars: tribeRating.stars,
				critique: tribeRating.critique,
				critiqueStatus: tribeRating.critiqueStatus,
				updatedAt: tribeRating.updatedAt,
			})
			.from(tribeRating)
			.innerJoin(tribe, eq(tribe.id, tribeRating.tribeId))
			.where(eq(tribeRating.userId, userId)),
		db
			.select({ ...seed, ageLevel: tribeAgeVote.ageLevel, castAt: tribeAgeVote.castAt })
			.from(tribeAgeVote)
			.innerJoin(tribe, eq(tribe.id, tribeAgeVote.tribeId))
			.where(eq(tribeAgeVote.userId, userId)),
		db
			.select({ ...seed, followedAt: tribeFollow.followedAt })
			.from(tribeFollow)
			.innerJoin(tribe, eq(tribe.id, tribeFollow.tribeId))
			.where(eq(tribeFollow.userId, userId)),
		db
			.select({
				...seed,
				reason: tribeReport.reason,
				note: tribeReport.note,
				status: tribeReport.status,
				createdAt: tribeReport.createdAt,
			})
			.from(tribeReport)
			.innerJoin(tribe, eq(tribe.id, tribeReport.tribeId))
			.where(eq(tribeReport.reporterId, userId)),
		db
			.select({ ...seed, appeal: tribeDecision.appeal, appealedAt: tribeDecision.appealedAt })
			.from(tribeDecision)
			.innerJoin(tribe, eq(tribe.id, tribeDecision.tribeId))
			.leftJoin(tribePost, eq(tribePost.id, tribeDecision.postId))
			.leftJoin(tribeRating, eq(tribeRating.id, tribeDecision.ratingId))
			.where(and(isNotNull(tribeDecision.appeal), or(eq(tribePost.authorId, userId), eq(tribeRating.userId, userId)))),
	]);
	return { memberships, posts, ratings, ageVotes, follows, reports, appeals };
}

export async function collectUserData(
	userId: string,
	opts: { currentSessionId?: string } = {},
): Promise<PersonalDataReport> {
	const [
		identity,
		sessions,
		oauthAccounts,
		applicationAuthorizations,
		preferences,
		ai,
		desk,
		notifications,
		blogComments,
		tribes,
		feedbackItems,
		palettes,
		images,
		behavior,
		security,
	] = await Promise.all([
		settle('contract', true, async () => {
			const profile = await getUserProfile(userId);
			if (!profile) throw new Error('profile missing');
			return {
				id: profile.id,
				name: profile.name,
				email: realAddress(profile.email),
				emailVerified: profile.emailVerified,
				image: profile.image,
				createdAt: profile.createdAt.toISOString(),
			};
		}),
		settle('contract', false, async () => {
			const rows = await getUserSessions(userId);
			const toEntry = (s: (typeof rows)[number], isCurrent: boolean): SessionEntry => ({
				createdAt: s.createdAt.toISOString(),
				expiresAt: s.expiresAt.toISOString(),
				ipAddress: s.ipAddress ? (isCurrent ? s.ipAddress : maskIp(s.ipAddress)) : null,
				userAgent: s.userAgent,
				isCurrent,
			});
			const current = rows.find((s) => s.id === opts.currentSessionId);
			return {
				current: current ? toEntry(current, true) : null,
				prior: rows.filter((s) => s.id !== opts.currentSessionId).map((s) => toEntry(s, false)),
			};
		}),
		settle('contract', false, async () => {
			const rows = await getUserOAuthSummary(userId);
			return rows.map((a) => ({
				provider: a.provider,
				scope: a.scope,
				linkedAt: a.linkedAt?.toISOString() ?? null,
				hasAccessToken: a.hasAccessToken,
				hasRefreshToken: a.hasRefreshToken,
				accessTokenExpiresAt: a.accessTokenExpiresAt?.toISOString() ?? null,
			}));
		}),
		settle('contract', false, async () => {
			const rows = await db
				.select({
					clientId: oauthConsent.clientId,
					declaredName: oauthClient.name,
					scopes: oauthConsent.scopes,
					resources: oauthConsent.resources,
					authorizedAt: oauthConsent.createdAt,
					updatedAt: oauthConsent.updatedAt,
				})
				.from(oauthConsent)
				.innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
				.where(eq(oauthConsent.userId, userId));
			return rows.map((r) => ({
				...r,
				authorizedAt: r.authorizedAt.toISOString(),
				updatedAt: r.updatedAt.toISOString(),
			}));
		}),
		settle('consent', true, async () => {
			const row = await getPreferences(userId);
			if (!row) return null;
			const { userId: _omit, ...rest } = row;
			return rest as Record<string, unknown>;
		}),
		settle('consent', false, async () => {
			const [[row], [turns]] = await Promise.all([
				db
					.select({
						value: count(),
						totalTokens: sql<number>`COALESCE(SUM(${conversation.totalInputTokens} + ${conversation.totalOutputTokens}), 0)`,
					})
					.from(conversation)
					.where(eq(conversation.userId, userId)),
				// Each recorded turn holds the prompt as assembled and the tool I/O for 30 days
				// (`ai-turn-bodies`), then its outline — worth counting as its own tally.
				db.select({ value: count() }).from(turn).where(eq(turn.userId, userId)),
			]);
			return { conversationCount: row?.value ?? 0, turnCount: turns?.value ?? 0, totalTokens: row?.totalTokens ?? 0 };
		}),
		settle('consent', false, async () => {
			const [workspaceCount, fileCount] = await Promise.all([
				countWhere(() => db.select({ value: count() }).from(deskWorkspace).where(eq(deskWorkspace.userId, userId))),
				countWhere(() =>
					db
						.select({ value: count() })
						.from(deskFile)
						.where(and(eq(deskFile.userId, userId), isNull(deskFile.deletedAt))),
				),
			]);
			return { workspaceCount, fileCount };
		}),
		settle('consent', false, async () => {
			const [telegram, discord] = await Promise.all([
				countWhere(() =>
					db.select({ value: count() }).from(userTelegramAccounts).where(eq(userTelegramAccounts.userId, userId)),
				),
				countWhere(() =>
					db.select({ value: count() }).from(userDiscordAccounts).where(eq(userDiscordAccounts.userId, userId)),
				),
			]);
			return { telegramLinked: telegram > 0, discordLinked: discord > 0 };
		}),
		// Comments and palettes return the ACTUAL content, not a tally: Art 20
		// portability means the user receives their data, and a count is not data.
		// Both are small and unambiguously user-authored, so they travel in full.
		settle('consent', true, async () => {
			const items = await db
				.select({
					postId: comment.postId,
					locale: comment.locale,
					body: comment.body,
					status: comment.status,
					createdAt: comment.createdAt,
					editedAt: comment.editedAt,
				})
				.from(comment)
				.where(eq(comment.authorId, userId))
				.orderBy(comment.createdAt);
			return { count: items.length, items };
		}),
		settle('contract', true, () => collectTribeParticipation(userId)),
		settle('consent', true, async () => {
			const rows = await db
				.select({
					id: feedback.id,
					category: feedback.category,
					subject: feedback.subject,
					body: feedback.body,
					rating: feedback.rating,
					contactEmail: feedback.contactEmail,
					status: feedback.status,
					submittedAt: feedback.submittedAt,
					pageOfOrigin: feedback.pageOfOrigin,
					routeId: feedback.routeId,
					errorId: feedback.errorId,
					appVersion: feedback.appVersion,
					sessionId: feedback.sessionId,
				})
				.from(feedback)
				.where(eq(feedback.userId, userId))
				.orderBy(feedback.submittedAt);
			return {
				count: rows.length,
				items: rows.map(({ pageOfOrigin, routeId, errorId, appVersion, sessionId, ...item }) => {
					// Context is stored only when ticked, so any of these marks a ticked box.
					const attached =
						pageOfOrigin !== '' || routeId !== null || errorId !== null || appVersion !== null || sessionId !== null;
					return {
						...item,
						technicalContext: attached
							? { page: pageOfOrigin, route: routeId, errorId, appVersion, journeyLinked: sessionId !== null }
							: null,
					};
				}),
			};
		}),
		settle('consent', true, async () => {
			const items = await db
				.select({
					id: customPalettes.id,
					name: customPalettes.name,
					description: customPalettes.description,
					basePaletteId: customPalettes.basePaletteId,
					lightColors: customPalettes.lightColors,
					darkColors: customPalettes.darkColors,
					accentOffset: customPalettes.accentOffset,
					createdAt: customPalettes.createdAt,
				})
				.from(customPalettes)
				.where(eq(customPalettes.createdBy, userId))
				.orderBy(customPalettes.createdAt);
			return { count: items.length, items };
		}),
		// Image Metadata Reader. GPS lives in a typed column (never only inside a
		// blob), so location persistence is countable here — the canonical home the
		// aggregator must query. withGpsCount reflects records where the user opted in.
		// portable: false — counts only; the images themselves are not in this report.
		settle('consent', false, async () => {
			const [imageCount, metadataCount, withGpsCount] = await Promise.all([
				countWhere(() => db.select({ value: count() }).from(imageAsset).where(eq(imageAsset.userId, userId))),
				countWhere(() =>
					db
						.select({ value: count() })
						.from(imageMetadata)
						.innerJoin(imageAsset, eq(imageMetadata.imageId, imageAsset.id))
						.where(eq(imageAsset.userId, userId)),
				),
				countWhere(() =>
					db
						.select({ value: count() })
						.from(imageMetadata)
						.innerJoin(imageAsset, eq(imageMetadata.imageId, imageAsset.id))
						.where(and(eq(imageAsset.userId, userId), isNotNull(imageMetadata.gpsLat))),
				),
			]);
			return { imageCount, metadataCount, withGpsCount };
		}),
		// Authenticated-lane analytics, recorded only with analytics consent
		// (collector.hook.ts; an account is not consent). The anonymous visitor
		// lane is deliberately not reachable from here.
		// Portable: it is observed behavioural data about the user, and Art 20
		// covers data "provided by" the data subject, which the EDPB reads to
		// include observed activity.
		settle('consent', true, async () => {
			const [totals, topRoutes] = await Promise.all([
				db
					.select({
						eventCount: count(),
						firstSeen: sql<string | null>`min(${userEvents.timestamp})::text`,
						lastSeen: sql<string | null>`max(${userEvents.timestamp})::text`,
					})
					.from(userEvents)
					.where(eq(userEvents.userId, userId)),
				db
					.select({ route: userEvents.route, count: sql<number>`count(*)::int` })
					.from(userEvents)
					.where(eq(userEvents.userId, userId))
					.groupBy(userEvents.route)
					.orderBy(sql`count(*) desc`)
					.limit(10),
			]);
			const row = totals[0];
			return {
				eventCount: Number(row?.eventCount ?? 0),
				firstSeen: row?.firstSeen ?? null,
				lastSeen: row?.lastSeen ?? null,
				topRoutes: topRoutes.map((r) => ({ route: r.route, count: Number(r.count) })),
			};
		}),
		// Security credentials are not Art-20-portable (a passkey cannot be
		// "taken elsewhere"); TOTP secret/backupCodes never appear, even
		// encrypted — only enrollment state and passkey display metadata.
		settle('contract', false, async () => {
			const [profileRow, passkeys, recoveryCodes] = await Promise.all([
				db.select({ twoFactorEnabled: user.twoFactorEnabled }).from(user).where(eq(user.id, userId)),
				listPasskeyDtos(userId),
				db
					.select({ left: count(), createdAt: max(accountRecoveryCode.createdAt) })
					.from(accountRecoveryCode)
					.where(eq(accountRecoveryCode.userId, userId)),
			]);
			return {
				twoFactorEnabled: !!profileRow[0]?.twoFactorEnabled,
				recoveryCodes: {
					left: recoveryCodes[0]?.left ?? 0,
					createdAt: recoveryCodes[0]?.createdAt?.toISOString() ?? null,
				},
				passkeys: passkeys.map((p) => ({
					name: p.name,
					authenticatorLabel: p.authenticatorLabel,
					deviceType: p.deviceType,
					backedUp: p.backedUp,
					createdAt: p.createdAt?.toISOString() ?? null,
					lastUsedAt: p.lastUsedAt?.toISOString() ?? null,
				})),
			};
		}),
	]);

	return {
		meta: {
			schemaVersion: REPORT_SCHEMA_VERSION,
			userId,
			generatedAt: new Date().toISOString(),
			art15: true,
		},
		identity,
		sessions,
		oauthAccounts,
		applicationAuthorizations,
		preferences,
		ai,
		desk,
		notifications,
		blogComments,
		tribes,
		feedback: feedbackItems,
		palettes,
		images,
		behavior,
		security,
	};
}
