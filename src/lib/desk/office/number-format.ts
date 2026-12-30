import { type CellLook, lookWords } from '../cell-look.ts';

/** The number formats that a workbook names by number alone, as far as they say more than "a number". */
const BUILT_IN: Record<number, string> = {
	1: '0',
	2: '0.00',
	3: '#,##0',
	4: '#,##0.00',
	9: '0%',
	10: '0.00%',
	14: 'yyyy-mm-dd',
	15: 'd-mmm-yy',
	16: 'd-mmm',
	17: 'mmm-yy',
	18: 'h:mm',
	19: 'h:mm:ss',
	20: 'h:mm',
	21: 'h:mm:ss',
	22: 'yyyy-mm-dd h:mm',
	37: '#,##0',
	38: '#,##0',
	39: '#,##0.00',
	40: '#,##0.00',
	45: 'mm:ss',
	46: 'h:mm:ss',
	47: 'mm:ss.0',
};

const CURRENCIES: Record<string, string> = {
	'€': 'EUR',
	$: 'USD',
	'£': 'GBP',
	'¥': 'JPY',
	'₽': 'RUB',
	'₴': 'UAH',
	'₹': 'INR',
	zł: 'PLN',
	Kč: 'CZK',
};

export type StoredNumber = { is: 'moment'; hasDay: boolean; hasTime: boolean } | { is: 'number'; look: string };

const signOf = (code: string) =>
	code.match(/\[\$([^\]-]+)/)?.[1] ??
	Object.keys(CURRENCIES).find((sign) => code.replace(/\[[^\]]*\]/g, '').includes(sign)) ??
	code.match(/"\s*([A-Z]{3})\s*"/)?.[1];

/** What a workbook's number format says that a sheet here can show too. */
export function readNumberFormat(id: number, code = BUILT_IN[id] ?? '', bold = false): StoredNumber {
	const [positive] = code.split(';');
	const marks = positive.replace(/"[^"]*"|\\.|_.|\*.|\[[^\]]*\]/g, '');
	const isTimed = /[hs]/i.test(marks) || /\[(?:h+|m+|s+)\]/i.test(positive);
	if (!/general/i.test(marks) && (/[dy]/i.test(marks) || isTimed || /m{3,}/i.test(marks)))
		return { is: 'moment', hasDay: /[dy]|m{3,}/i.test(marks), hasTime: isTimed };
	const sign = signOf(positive)?.trim();
	const currency = sign && (CURRENCIES[sign] ?? (/^[A-Z]{3}$/.test(sign) ? sign : null));
	const unit: CellLook['unit'] = marks.includes('%') ? '%' : currency || null;
	const decimals = /[0#?]/.test(marks) ? (marks.match(/\.([0#?]+)/)?.[1].length ?? 0) : null;
	return { is: 'number', look: lookWords({ bold, unit, decimals }) };
}

/** The format that shows a number elsewhere as it is shown here. */
export function numberFormatOf({ unit, decimals }: CellLook): string {
	const digits = (usual: number) => {
		const count = decimals ?? usual;
		return count > 0 ? `.${'0'.repeat(count)}` : '';
	};
	if (unit === '%') return decimals === null ? '0.##%' : `0${digits(0)}%`;
	if (unit) {
		const sign = Object.entries(CURRENCIES).find(([, code]) => code === unit)?.[0] ?? unit;
		return `#,##0${digits(2)}\\ "${sign}"`;
	}
	return decimals === null ? 'General' : `#,##0${digits(0)}`;
}
