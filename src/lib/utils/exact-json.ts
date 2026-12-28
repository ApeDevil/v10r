const TOKEN = /"[^"\\]*(?:\\.[^"\\]*)*"(\s*:)?|-?\d[\d.eE+-]*/g;

/** The digits of a number that carry its value, so `1.50e3` and `1500` agree. */
const significantDigits = (number: string) =>
	number
		.replace(/[eE].*$/, '')
		.replace(/[-.]/g, '')
		.replace(/^0+|0+$/g, '');

/** Walks without recursion, which a deeply nested file would exhaust. */
function countKeys(value: unknown): number {
	const waiting = [value];
	let keys = 0;
	while (waiting.length > 0) {
		const next = waiting.pop();
		if (next === null || typeof next !== 'object') continue;
		const inner = Object.values(next);
		if (!Array.isArray(next)) keys += inner.length;
		for (const item of inner) waiting.push(item);
	}
	return keys;
}

/** `exact` is false when the text says more than the value holds: a repeated key, or a number with too many digits. */
export function parseExactJson(text: string): { value: unknown; exact: boolean } | null {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		return null;
	}
	let keys = 0;
	for (const [token, colon] of text.matchAll(TOKEN)) {
		if (colon !== undefined) keys++;
		else if (!token.startsWith('"') && significantDigits(token) !== significantDigits(String(Number(token))))
			return { value, exact: false };
	}
	return { value, exact: keys === countKeys(value) };
}
