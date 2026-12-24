const LONE_SURROGATE = /\p{Surrogate}/u;

/** False when `text` holds half of a surrogate pair, which PostgreSQL `jsonb` refuses. */
export function isWellFormedText(text: string): boolean {
	return !LONE_SURROGATE.test(text);
}

/** At most `max` UTF-16 code units of `text`, without cutting a character in half. */
export function truncateText(text: string, max: number): string {
	const cut = text.slice(0, max);
	return cut.length < text.length && /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}
