/**
 * Admin notification queries — read-only views over delivery data
 * for the admin notifications dashboard.
 */

import { and, count, desc, eq, gte, max, sql } from 'drizzle-orm';
import { unionAll } from 'drizzle-orm/pg-core';
import { db } from '#lib/server/db/index.ts';
import { notificationChannelEnum, notificationDeliveries } from '#lib/server/db/schema/notifications/deliveries.ts';
import { userDiscordAccounts } from '#lib/server/db/schema/notifications/discord.ts';
import { type NotificationParams, notifications } from '#lib/server/db/schema/notifications/notifications.ts';
import { userTelegramAccounts } from '#lib/server/db/schema/notifications/telegram.ts';

// Per-user error codes excluded from channel health calculation
const PER_USER_ERROR_CODES = ['50007', '403'];

export interface ChannelHealthStats {
	channel: string;
	sent: number;
	systemFailures: number;
	userFailures: number;
	dead: number;
	lastSentAt: Date | null;
}

export async function getChannelHealthStats(): Promise<ChannelHealthStats[]> {
	const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);

	const rows = await db
		.select({
			channel: notificationDeliveries.channel,
			sent: sql<number>`count(*) filter (where ${notificationDeliveries.status} = 'sent')`,
			systemFailures: sql<number>`count(*) filter (where ${notificationDeliveries.status} IN ('failed', 'dead')
				AND (${notificationDeliveries.errorCode} IS NULL OR ${notificationDeliveries.errorCode} NOT IN (${sql.join(
					PER_USER_ERROR_CODES.map((c) => sql`${c}`),
					sql`, `,
				)})))`,
			userFailures: sql<number>`count(*) filter (where ${notificationDeliveries.status} IN ('failed', 'dead')
				AND ${notificationDeliveries.errorCode} IN (${sql.join(
					PER_USER_ERROR_CODES.map((c) => sql`${c}`),
					sql`, `,
				)}))`,
			dead: sql<number>`count(*) filter (where ${notificationDeliveries.status} = 'dead')`,
			lastSentAt: max(notificationDeliveries.sentAt),
		})
		.from(notificationDeliveries)
		.where(gte(notificationDeliveries.createdAt, cutoff))
		.groupBy(notificationDeliveries.channel);

	return rows.map((r) => ({
		channel: r.channel,
		sent: Number(r.sent),
		systemFailures: Number(r.systemFailures),
		userFailures: Number(r.userFailures),
		dead: Number(r.dead),
		lastSentAt: r.lastSentAt,
	}));
}

export interface DeliveryLogFilters {
	channel?: string;
	status?: string;
	page?: number;
}

export interface DeliveryLogEntry {
	id: string;
	channel: string;
	status: string;
	/** Raw i18n key + params — rendering into a locale-specific title is the caller's job. */
	messageKey: string;
	messageParams: NotificationParams;
	notificationType: string;
	errorCode: string | null;
	errorMessage: string | null;
	attempts: number;
	createdAt: Date;
}

const deliveryColumns = {
	id: notificationDeliveries.id,
	notificationId: notificationDeliveries.notificationId,
	channel: notificationDeliveries.channel,
	status: notificationDeliveries.status,
	errorCode: notificationDeliveries.errorCode,
	errorMessage: notificationDeliveries.errorMessage,
	attempts: notificationDeliveries.attempts,
	createdAt: notificationDeliveries.createdAt,
};

const newestDeliveryFirst = sql`${desc(notificationDeliveries.createdAt)} nulls last`;

export async function getDeliveryLog(filters: DeliveryLogFilters & { pageSize: number }) {
	const { pageSize } = filters;
	const page = Math.max(1, filters.page ?? 1);
	const offset = (page - 1) * pageSize;

	const conditions = [];
	if (filters.channel && filters.channel !== 'all') {
		conditions.push(eq(notificationDeliveries.channel, filters.channel as 'email' | 'telegram' | 'discord'));
	}
	if (filters.status && filters.status !== 'all') {
		conditions.push(
			eq(notificationDeliveries.status, filters.status as 'pending' | 'processing' | 'sent' | 'failed' | 'dead'),
		);
	}

	const where = conditions.length > 0 ? and(...conditions) : undefined;

	const everyChannel = !filters.channel || filters.channel === 'all';
	const readsFailedIndexBackwards = everyChannel && filters.status === 'failed';
	const pageOfDeliveries = db
		.select(deliveryColumns)
		.from(notificationDeliveries)
		.where(where)
		.orderBy(
			readsFailedIndexBackwards ? desc(notificationDeliveries.createdAt) : newestDeliveryFirst,
			desc(notificationDeliveries.id),
		)
		.limit(pageSize)
		.offset(offset)
		.as('delivery');

	const [rows, totalResult] = await Promise.all([
		db
			.select({
				id: pageOfDeliveries.id,
				channel: pageOfDeliveries.channel,
				status: pageOfDeliveries.status,
				messageKey: notifications.messageKey,
				messageParams: notifications.messageParams,
				notificationType: notifications.type,
				errorCode: pageOfDeliveries.errorCode,
				errorMessage: pageOfDeliveries.errorMessage,
				attempts: pageOfDeliveries.attempts,
				createdAt: pageOfDeliveries.createdAt,
			})
			.from(pageOfDeliveries)
			.innerJoin(notifications, eq(pageOfDeliveries.notificationId, notifications.id))
			.orderBy(desc(pageOfDeliveries.createdAt), desc(pageOfDeliveries.id)),
		db.select({ total: count() }).from(notificationDeliveries).where(where),
	]);

	const entries: DeliveryLogEntry[] = rows.map((r) => ({
		id: r.id,
		channel: r.channel,
		status: r.status,
		messageKey: r.messageKey,
		messageParams: r.messageParams,
		notificationType: r.notificationType,
		errorCode: r.errorCode,
		errorMessage: r.errorMessage,
		attempts: r.attempts,
		createdAt: r.createdAt,
	}));

	const total = totalResult[0]?.total ?? 0;

	return {
		entries,
		total,
		page,
		totalPages: Math.max(1, Math.ceil(total / pageSize)),
	};
}

export interface DeadDeliveryEntry {
	id: string;
	channel: string;
	/** Raw i18n key + params — rendering into a locale-specific title is the caller's job. */
	messageKey: string;
	messageParams: NotificationParams;
	errorCode: string | null;
	errorMessage: string | null;
	attempts: number;
	createdAt: Date;
}

const DEAD_DELIVERIES_SHOWN = 20;

function newestDeadDeliveries(channel: (typeof notificationChannelEnum.enumValues)[number]) {
	return db
		.select(deliveryColumns)
		.from(notificationDeliveries)
		.where(and(eq(notificationDeliveries.channel, channel), eq(notificationDeliveries.status, 'dead')))
		.orderBy(newestDeliveryFirst, desc(notificationDeliveries.id))
		.limit(DEAD_DELIVERIES_SHOWN);
}

/** One read per channel, because `delivery_dead_idx` keeps the newest-first order within a channel only. */
export async function getDeadDeliveries(): Promise<DeadDeliveryEntry[]> {
	const [first, second, ...rest] = notificationChannelEnum.enumValues.map(newestDeadDeliveries);
	const dead = unionAll(first, second, ...rest).as('dead');
	const rows = await db
		.select({
			id: dead.id,
			channel: dead.channel,
			messageKey: notifications.messageKey,
			messageParams: notifications.messageParams,
			errorCode: dead.errorCode,
			errorMessage: dead.errorMessage,
			attempts: dead.attempts,
			createdAt: dead.createdAt,
		})
		.from(dead)
		.innerJoin(notifications, eq(dead.notificationId, notifications.id))
		.orderBy(desc(dead.createdAt), desc(dead.id))
		.limit(DEAD_DELIVERIES_SHOWN);

	return rows.map((r) => ({
		id: r.id,
		channel: r.channel,
		messageKey: r.messageKey,
		messageParams: r.messageParams,
		errorCode: r.errorCode,
		errorMessage: r.errorMessage,
		attempts: r.attempts,
		createdAt: r.createdAt,
	}));
}

export async function getConnectedAccountsCounts() {
	const [discord, telegram] = await Promise.all([
		db.select({ total: count() }).from(userDiscordAccounts).where(eq(userDiscordAccounts.isActive, true)),
		db.select({ total: count() }).from(userTelegramAccounts).where(eq(userTelegramAccounts.isActive, true)),
	]);

	return {
		discord: discord[0]?.total ?? 0,
		telegram: telegram[0]?.total ?? 0,
	};
}
