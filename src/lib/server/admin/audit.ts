import { and, count, desc, eq, getTableColumns, gte, ilike, lt, type SQL, sql } from 'drizzle-orm';
import { type DbHandle, db } from '#lib/server/db/index.ts';
import { adminAuditLog } from '#lib/server/db/schema/admin/index.ts';
import { realAddress } from '#lib/server/db/user/placeholder-address.ts';
import { AUDIT_PAGE_SIZE } from './config';

/** The log keeps `actorId` beside it, which names the account. */
const ACTOR_WITHOUT_ADDRESS = 'no email address';

export interface AuditEventInput {
	actorId: string;
	actorEmail: string;
	action: string;
	targetType?: string;
	targetId?: string;
	detail?: Record<string, unknown>;
	ipAddress?: string;
}

export interface AuditLogFilters {
	action?: string;
	actorId?: string;
	targetType?: string;
	/** First UTC day included, `YYYY-MM-DD`; a value that is no date is ignored. */
	dateFrom?: string;
	/** Last UTC day included, the whole of it. */
	dateTo?: string;
	page?: number;
	pageSize?: number;
}

/**
 * `handle` is the transaction the caller already holds when the audit row must commit or
 * roll back with the change it records (a feedback transition); otherwise the database.
 */
export async function recordAuditEvent(input: AuditEventInput, handle: DbHandle = db): Promise<void> {
	await handle.insert(adminAuditLog).values({
		action: input.action,
		actorId: input.actorId,
		actorEmail: realAddress(input.actorEmail) ?? ACTOR_WITHOUT_ADDRESS,
		targetType: input.targetType,
		targetId: input.targetId,
		detail: input.detail,
		ipAddress: input.ipAddress,
	});
}

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfUtcDay(day: string | undefined): Date | null {
	if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
	const start = new Date(`${day}T00:00:00Z`);
	return Number.isNaN(start.getTime()) ? null : start;
}

function buildWhereClause(filters: AuditLogFilters) {
	const conditions = [];

	if (filters.action) {
		conditions.push(eq(adminAuditLog.action, filters.action));
	}
	if (filters.actorId) {
		conditions.push(ilike(adminAuditLog.actorEmail, `%${filters.actorId}%`));
	}
	if (filters.targetType) {
		conditions.push(eq(adminAuditLog.targetType, filters.targetType));
	}
	const from = startOfUtcDay(filters.dateFrom);
	if (from) conditions.push(gte(adminAuditLog.occurredAt, from));
	const to = startOfUtcDay(filters.dateTo);
	if (to) conditions.push(lt(adminAuditLog.occurredAt, new Date(to.getTime() + DAY_MS)));

	return conditions.length > 0 ? and(...conditions) : undefined;
}

const newestFirst = [sql`${desc(adminAuditLog.occurredAt)} nulls last`, desc(adminAuditLog.id)];

export async function queryAuditLog(filters: AuditLogFilters = {}) {
	const pageSize = filters.pageSize ?? AUDIT_PAGE_SIZE;
	const page = Math.max(1, filters.page ?? 1);
	const offset = (page - 1) * pageSize;
	const where = buildWhereClause(filters);

	const [entries, totalResult] = await Promise.all([
		db
			.select()
			.from(adminAuditLog)
			.where(where)
			.orderBy(...newestFirst)
			.limit(pageSize)
			.offset(offset),
		db.select({ total: count() }).from(adminAuditLog).where(where),
	]);

	const total = totalResult[0]?.total ?? 0;

	return {
		entries: entries.map((e) => ({
			...e,
			occurredAt: e.occurredAt.toISOString(),
		})),
		total,
		page,
		totalPages: Math.max(1, Math.ceil(total / pageSize)),
	};
}

export async function getDistinctActions(): Promise<string[]> {
	const result = await db
		.selectDistinct({ action: adminAuditLog.action })
		.from(adminAuditLog)
		.orderBy(adminAuditLog.action);
	return result.map((r) => r.action);
}

const CSV_HEADERS = ['Timestamp', 'Action', 'Actor Email', 'Target Type', 'Target ID', 'Detail', 'IP Address'];
const CSV_EXPORT_BATCH_SIZE = 1000;

function escapeCsv(val: string): string {
	// Formula injection: a leading =, +, -, @, tab or line break can execute when the CSV is
	// opened in a spreadsheet. Detail fields can carry user-controlled strings (e.g. passkey
	// names), so neutralize with a leading quote.
	const neutralized = /^[=+\-@＝＋－＠\t\r\n]/.test(val) ? `'${val}` : val;
	if (/[,"\r\n]/.test(neutralized)) {
		return `"${neutralized.replace(/"/g, '""')}"`;
	}
	return neutralized;
}

function toCsvRow(e: typeof adminAuditLog.$inferSelect): string {
	return [
		e.occurredAt.toISOString(),
		e.action,
		e.actorEmail,
		e.targetType ?? '',
		e.targetId ?? '',
		e.detail ? JSON.stringify(e.detail) : '',
		e.ipAddress ?? '',
	]
		.map(escapeCsv)
		.join(',');
}

/**
 * Stream the (filtered) audit log as CSV in keyset-paged batches. The log is an
 * unbounded growth table, so materializing it whole risks Vercel's 4.5MB response
 * cap and unbounded memory; this keeps resident memory to one batch. Yields the
 * header row first, then one \n-terminated string per batch.
 *
 * The cursor is the database's own text of the timestamp: a `Date` drops the microseconds, and
 * the rows between the two values would be missing from the export.
 */
export async function* streamAuditLogCsv(filters: AuditLogFilters = {}): AsyncGenerator<string> {
	const where = buildWhereClause(filters);
	yield `${CSV_HEADERS.join(',')}\n`;

	let cursor: { exactOccurredAt: string; id: number } | null = null;
	for (;;) {
		const olderThanCursor: SQL | undefined = cursor
			? sql`(${adminAuditLog.occurredAt}, ${adminAuditLog.id}) < (${cursor.exactOccurredAt}::timestamptz, ${cursor.id}::integer)`
			: undefined;
		const batch: (typeof adminAuditLog.$inferSelect & { exactOccurredAt: string })[] = await db
			.select({ ...getTableColumns(adminAuditLog), exactOccurredAt: sql<string>`${adminAuditLog.occurredAt}::text` })
			.from(adminAuditLog)
			.where(and(where, olderThanCursor))
			.orderBy(...newestFirst)
			.limit(CSV_EXPORT_BATCH_SIZE);
		if (batch.length === 0) break;
		yield `${batch.map(toCsvRow).join('\n')}\n`;
		if (batch.length < CSV_EXPORT_BATCH_SIZE) break;
		const last = batch[batch.length - 1];
		if (!last) break;
		cursor = { exactOccurredAt: last.exactOccurredAt, id: last.id };
	}
}
