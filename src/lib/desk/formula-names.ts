/** What a spreadsheet program calls each function in German and Russian. The stored form is the English name. */
const IN_GERMAN: Record<string, string> = {
	SUM: 'SUMME',
	AVERAGE: 'MITTELWERT',
	COUNT: 'ANZAHL',
	COUNTA: 'ANZAHL2',
	COUNTIF: 'ZÄHLENWENN',
	SUMIF: 'SUMMEWENN',
	IF: 'WENN',
	AND: 'UND',
	OR: 'ODER',
	ROUND: 'RUNDEN',
	TODAY: 'HEUTE',
	VLOOKUP: 'SVERWEIS',
	TRUE: 'WAHR',
	FALSE: 'FALSCH',
};

const IN_RUSSIAN: Record<string, string> = {
	SUM: 'СУММ',
	AVERAGE: 'СРЗНАЧ',
	MIN: 'МИН',
	MAX: 'МАКС',
	COUNT: 'СЧЁТ',
	COUNTA: 'СЧЁТЗ',
	COUNTIF: 'СЧЁТЕСЛИ',
	SUMIF: 'СУММЕСЛИ',
	IF: 'ЕСЛИ',
	AND: 'И',
	OR: 'ИЛИ',
	MEDIAN: 'МЕДИАНА',
	ROUND: 'ОКРУГЛ',
	TODAY: 'СЕГОДНЯ',
	VLOOKUP: 'ВПР',
	TRUE: 'ИСТИНА',
	FALSE: 'ЛОЖЬ',
};

const TRANSLATIONS: Record<string, Record<string, string>> = { de: IN_GERMAN, ru: IN_RUSSIAN };

/** Capitals and `Ё` or `Е` make no difference. */
const folded = (name: string) => name.normalize('NFC').toUpperCase().replaceAll('Ё', 'Е');

const STORED = new Map(
	Object.values(TRANSLATIONS).flatMap((names) => Object.entries(names).map(([stored, own]) => [folded(own), stored])),
);

export interface FormulaNames {
	/** The stored name for a German, Russian or English one, whatever language the person reads. */
	stored(typed: string): string;
	/** The name in the person's language. */
	own(stored: string): string;
}

export function formulaNames(locale: string): FormulaNames {
	const names = new Map(Object.entries(TRANSLATIONS[locale.split('-')[0]] ?? {}));
	return {
		stored: (typed) => STORED.get(folded(typed)) ?? typed,
		own: (stored) => names.get(stored.toUpperCase()) ?? stored,
	};
}
