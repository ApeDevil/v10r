/**
 * Pagination utilities — offset-based and cursor-based.
 *
 * Offset-based (simpler):
 *   Query: ?page=1&pageSize=50
 *   Response: { items: T[], pagination: { page, pageSize, total, totalPages } }
 *
 * Cursor-based (for large/sorted sets):
 *   Query: ?cursor=X&limit=N
 *   Response: { items: T[], has_more: boolean, cursor?: string }
 */

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

export interface PaginationParams {
	page: number;
	pageSize: number;
	offset: number;
}

/**
 * The deepest page an offset list serves. `OFFSET` makes the database walk every row it skips,
 * so a caller-chosen page is a caller-chosen amount of work; past this the list answers its
 * deepest page (the response's `page` says which). 500 pages of the largest page size is 100,000
 * rows, beyond any list an account here can hold.
 */
export const MAX_PAGE = 500;

/**
 * The `page` query parameter as a whole number from 1 to `MAX_PAGE`. Anything else (missing,
 * negative, fractional, `Infinity`, text) reads as page 1, or the deepest page when too large.
 */
export function readPage(url: URL): number {
	const raw = Math.floor(Number(url.searchParams.get('page')));
	if (!Number.isFinite(raw)) return raw === Number.POSITIVE_INFINITY ? MAX_PAGE : 1;
	return Math.min(MAX_PAGE, Math.max(1, raw));
}

/** Parse page/pageSize query params with bounds enforcement. */
export function parsePagination(url: URL, defaultPageSize = DEFAULT_PAGE_SIZE): PaginationParams {
	const page = readPage(url);
	const requested = Math.floor(Number(url.searchParams.get('pageSize')));
	const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, requested || defaultPageSize));
	return { page, pageSize, offset: (page - 1) * pageSize };
}

export function apiPaginated<T>(items: T[], total: number, params: PaginationParams) {
	return Response.json({
		data: {
			items,
			pagination: {
				page: params.page,
				pageSize: params.pageSize,
				total,
				totalPages: Math.ceil(total / params.pageSize),
			},
		},
	});
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/** Encode cursor values as an opaque base64 string. */
export function encodeCursor(values: Record<string, string | number | null>): string {
	return btoa(JSON.stringify(values));
}

/** Decode a cursor back to its values. The caller can forge one, so any other shape reads as null. */
export function decodeCursor(cursor: string): Record<string, string | number | null> | null {
	try {
		const values: unknown = JSON.parse(atob(cursor));
		if (typeof values !== 'object' || values === null || Array.isArray(values)) return null;
		const readable = Object.values(values).every(
			(value) => value === null || typeof value === 'number' || (typeof value === 'string' && !value.includes('\0')),
		);
		return readable ? (values as Record<string, string | number | null>) : null;
	} catch {
		return null;
	}
}

/** Parse limit from query params with bounds enforcement. */
export function parseLimit(url: URL, defaultLimit = DEFAULT_LIMIT): number {
	const raw = Math.floor(Number(url.searchParams.get('limit')));
	if (!raw || raw < 1) return defaultLimit;
	return Math.min(raw, MAX_LIMIT);
}

/** Parse cursor from query params. Returns null if absent or invalid. */
export function parseCursor(url: URL): Record<string, string | number | null> | null {
	const raw = url.searchParams.get('cursor');
	if (!raw) return null;
	return decodeCursor(raw);
}

/**
 * Build a paginated response from a query result.
 *
 * Fetch limit+1 items from DB. If you got more than limit, there are more pages.
 * The cursor function extracts the sort key(s) from the last item.
 */
export function paginatedResponse<T>(
	items: T[],
	limit: number,
	cursorFn: (item: T) => Record<string, string | number | null>,
) {
	const hasMore = items.length > limit;
	const trimmed = hasMore ? items.slice(0, limit) : items;

	return {
		items: trimmed,
		has_more: hasMore,
		...(hasMore &&
			trimmed.length > 0 && {
				cursor: encodeCursor(cursorFn(trimmed[trimmed.length - 1])),
			}),
	};
}
