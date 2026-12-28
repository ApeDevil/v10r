const TOKEN = /"[^"\\]*(?:\\.[^"\\]*)*"(\s*:)?|-?\d[\d.eE+-]*/g;

/** The digits of a number that carry its value, so `1.50e3` and `1500` agree. */
const significantDigits = (number: string) =>
	number
		.replace(/[eE].*$/, '')
		.replace(/[-.]/g, '')
		.replace(/^0+|0+$/g, '');

/** `exact` is false when the text says more than the value holds: a repeated key, or a number with too many digits. */
export function parseExactJson(text: string): { value: unknown; exact: boolean } | null {
	let value: unknown;
	let kept = 0;
	try {
		value = JSON.parse(text, (_, part) => {
			if (part && typeof part === 'object' && !Array.isArray(part)) kept += Object.keys(part).length;
			return part;
		});
	} catch {
		return null;
	}
	let keys = 0;
	for (const [token, colon] of text.matchAll(TOKEN)) {
		if (colon !== undefined) keys++;
		else if (!token.startsWith('"') && significantDigits(token) !== significantDigits(String(Number(token))))
			return { value, exact: false };
	}
	return { value, exact: keys === kept };
}
