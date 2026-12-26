export interface DigitEntry {
	code: string;
	caret: number;
}

const digitsOf = (text: string) => text.replace(/\D/g, '');

export function enterDigits(text: string, caret: number, length: number): DigitEntry {
	const before = digitsOf(text.slice(0, caret)).slice(0, length);
	const after = digitsOf(text.slice(caret));
	const overflow = Math.max(0, before.length + after.length - length);
	return { code: before + after.slice(overflow), caret: before.length };
}

export function wholeCodeIn(text: string, length: number): string | null {
	const digits = digitsOf(text);
	return digits.length === length ? digits : null;
}
