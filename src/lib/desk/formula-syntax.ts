/** A formula's text as tokens and as a tree. What a cell or a function means is `formula.ts`'s to say. */

export interface FormulaToken {
	kind: 'number' | 'text' | 'cell' | 'name' | 'lost' | 'mark';
	text: string;
	start: number;
	end: number;
}

export type Formula =
	| { is: 'value'; value: number | string | boolean | null }
	| { is: 'cell'; cell: string }
	| { is: 'range'; from: string; to: string }
	| { is: 'lost' }
	| { is: 'call'; name: string; given: Formula[] }
	| { is: 'percent' | 'negative'; of: Formula }
	| { is: 'operation'; sign: string; left: Formula; right: Formula };

/** What stands where a reference lost its cell, because its row or column was deleted. */
export const LOST_CELL = '#REF!';

const REST = String.raw`(?<text>"(?:[^"]|"")*")|(?<cell>\$?\p{L}{1,3}\$?\d+(?![\p{L}\d_(]))|(?<name>[\p{L}_][\p{L}\d_.]*)|(?<lost>#REF!)|(?<mark><>|<=|>=|[-+*/^%&=<>(),;:])`;
const PLAIN = new RegExp(
	String.raw`\s*(?:(?<number>(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?(?![\p{L}_]))|${REST})`,
	'uy',
);
const WITH_DECIMAL_COMMA = new RegExp(
	String.raw`\s*(?:(?<number>\d+(?:[.,]\d+)?(?:[eE][+-]?\d+)?(?![\p{L}_]))|${REST})`,
	'uy',
);

/** Null where a character belongs to no formula. */
export function formulaTokens(body: string, decimalComma = false): FormulaToken[] | null {
	const pattern = decimalComma ? WITH_DECIMAL_COMMA : PLAIN;
	const written = body.trimEnd();
	const tokens: FormulaToken[] = [];
	pattern.lastIndex = 0;
	while (pattern.lastIndex < written.length) {
		const found = pattern.exec(written);
		if (!found) return null;
		const [kind, text] = Object.entries(found.groups ?? {}).find(([, part]) => part !== undefined) ?? [];
		if (!kind || text === undefined) return null;
		tokens.push({
			kind: kind as FormulaToken['kind'],
			text,
			start: pattern.lastIndex - text.length,
			end: pattern.lastIndex,
		});
	}
	return tokens;
}

/** A formula with the closing brackets that its writer left out at the end. */
export function closedFormula(formula: string, decimalComma = false): string {
	const marks = formulaTokens(formula.slice(1), decimalComma)?.filter(({ kind }) => kind === 'mark') ?? [];
	const open = marks.filter(({ text }) => text === '(').length - marks.filter(({ text }) => text === ')').length;
	return open > 0 ? formula + ')'.repeat(open) : formula;
}

/** Weakest first. */
const OPERATIONS = [['=', '<>', '<', '>', '<=', '>='], ['&'], ['+', '-'], ['*', '/'], ['^']];
const CONSTANTS: Record<string, boolean> = { TRUE: true, FALSE: false };

const isSeparator = (mark?: string) => mark === ',' || mark === ';';

/** The tree of a formula without its `=`, or null where it cannot be read. */
export function parseFormula(body: string): Formula | null {
	const tokens = formulaTokens(body);
	if (!tokens || tokens.length === 0) return null;
	let at = 0;

	const mark = () => (tokens[at]?.kind === 'mark' ? tokens[at].text : undefined);
	const take = (text: string) => {
		if (mark() !== text) return false;
		at++;
		return true;
	};

	function operation(level: number): Formula | null {
		if (level === OPERATIONS.length) return signed();
		let left = operation(level + 1);
		for (let sign = mark(); left && sign && OPERATIONS[level].includes(sign); sign = mark()) {
			at++;
			const right = operation(level + 1);
			left = right && { is: 'operation', sign, left, right };
		}
		return left;
	}

	function signed(): Formula | null {
		if (take('+')) return signed();
		if (take('-')) {
			const of = signed();
			return of && { is: 'negative', of };
		}
		let read = single();
		while (read && take('%')) read = { is: 'percent', of: read };
		return read;
	}

	function single(): Formula | null {
		if (take('(')) {
			const inside = operation(0);
			return take(')') ? inside : null;
		}
		const token = tokens?.[at++];
		switch (token?.kind) {
			case 'number':
				return { is: 'value', value: Number(token.text) };
			case 'text':
				return { is: 'value', value: token.text.slice(1, -1).replaceAll('""', '"') };
			case 'lost':
				if (take(':')) at++;
				return { is: 'lost' };
			case 'cell':
				return cellOrRange(token.text);
			case 'name':
				return nameOrCall(token.text.toUpperCase());
			default:
				return null;
		}
	}

	function cellOrRange(from: string): Formula | null {
		if (!take(':')) return { is: 'cell', cell: from };
		const to = tokens?.[at++];
		if (to?.kind === 'lost') return { is: 'lost' };
		return to?.kind === 'cell' ? { is: 'range', from, to: to.text } : null;
	}

	function nameOrCall(name: string): Formula | null {
		if (!take('('))
			return name in CONSTANTS ? { is: 'value', value: CONSTANTS[name] } : { is: 'call', name, given: [] };
		const given: Formula[] = [];
		if (take(')')) return { is: 'call', name, given };
		for (;;) {
			const value: Formula | null = isSeparator(mark()) || mark() === ')' ? { is: 'value', value: null } : operation(0);
			if (!value) return null;
			given.push(value);
			if (take(')')) return { is: 'call', name, given };
			if (!isSeparator(mark())) return null;
			at++;
		}
	}

	const read = operation(0);
	return at === tokens.length ? read : null;
}

/** The formula with some of its tokens written anew, everything between them as it was. */
export function rewrittenFormula(
	formula: string,
	write: (token: FormulaToken, at: number, tokens: readonly FormulaToken[]) => string,
	decimalComma = false,
): string {
	const body = formula.slice(1);
	const tokens = formulaTokens(body, decimalComma);
	if (!tokens) return formula;
	let result = '=';
	let done = 0;
	tokens.forEach((token, at) => {
		result += body.slice(done, token.start) + write(token, at, tokens);
		done = token.end;
	});
	return result + body.slice(done);
}
