import { describe, expect, it } from 'vitest';
import { cellNotation } from './cell-notation.ts';
import { parseLiteral } from './formula.ts';

const [en, de, ru, swiss] = ['en-US', 'de-DE', 'ru-RU', 'de-CH'].map(cellNotation);

describe('numbers as people type them', () => {
	it.each([
		['1,50', '1.50', '1.50', '1.50'],
		['1.5', '1.5', '1.5', '1.5'],
		['1,500', '1500', '1.500', '1.500'],
		['1.500', '1.500', '1500', '1.500'],
		['1.234,50', '1234.50', '1234.50', '1234.50'],
		['1,234.50', '1234.50', '1234.50', '1234.50'],
		['1.234.567', '1234567', '1234567', '1234567'],
		['12,5 %', '12.5%', '12.5%', '12.5%'],
		['-0,5', '-0.5', '-0.5', '-0.5'],
		['\u22125', '-5', '-5', '-5'],
		[',5', '0.5', '0.5', '0.5'],
		['1 234,5', '1 234,5', '1 234,5', '1234.5'],
	])('%s', (typed, inEnglish, inGerman, inRussian) => {
		expect([en, de, ru].map((notation) => notation.read(typed))).toEqual([inEnglish, inGerman, inRussian]);
	});

	it('knows the Swiss sign between thousands', () => {
		expect(swiss.read("1'234.50")).toBe('1234.50');
	});

	it.each([
		'007',
		'+49170123456',
		'12345678901234567890',
		'1E5',
		'1.',
		'1.2.3',
		'12,34,5',
		'0x10',
		'-',
		'%',
		'5 apples',
		'Infinity',
	])('leaves %s as text', (typed) => {
		for (const notation of [en, de, ru]) {
			expect(notation.read(typed)).toBe(typed);
			expect(parseLiteral(typed)).toBe(typed);
			expect(notation.show(typed, parseLiteral(typed))).toBe(typed);
		}
	});

	it('shows a typed number with its decimals and a result without needless ones', () => {
		expect(de.show('1234.50', 1234.5)).toBe('1.234,50');
		expect(de.show('12.5%', 0.125)).toBe('12,5%');
		expect(de.show('=A1/3', 10 / 3)).toBe('3,333333');
		expect(en.show('=A1', 1e-9)).toBe('1E-9');
	});

	it('hands every digit to another program', () => {
		expect(de.copy('=A1/3', 1234 / 3)).toBe('411,3333333333333');
		expect(de.copy('50%', 0.5)).toBe('50%');
	});
});

describe('days as people type them', () => {
	it.each([
		['29.12.2026', '2026-12-29', '2026-12-29'],
		['3/4/2026', '2026-03-04', '2026-04-03'],
		['31.2.2026', '31.2.2026', '31.2.2026'],
		['1.2.26', '1.2.26', '1.2.26'],
	])('%s', (typed, inEnglish, inGerman) => {
		expect([en.read(typed), de.read(typed)]).toEqual([inEnglish, inGerman]);
	});

	it('shows a stored day in their language', () => {
		expect(de.show('2026-12-29', '2026-12-29')).toBe('29.12.2026');
		expect(de.write('2026-12-29')).toBe('29.12.2026');
	});
});

describe('formulas as people type them', () => {
	it.each([
		['=SUM(A1;A2)', '=SUM(A1,A2)', '=SUM(A1,A2)'],
		['=ROUND(1.234,1)', '=ROUND(1.234,1)', '=ROUND(1.234,1)'],
		['=ROUND((A1+2)*3;1', '=ROUND((A1+2)*3,1)', '=ROUND((A1+2)*3,1)'],
		['=SUM(A1&"("', '=SUM(A1&"(")', '=SUM(A1&"(")'],
		['=A1)', '=A1)', '=A1)'],
		['=ROUND(1,234;1)', '=ROUND(1,234,1)', '=ROUND(1.234,1)'],
		['=IF(A1>1,5;"a;b";0)', '=IF(A1>1,5,"a;b",0)', '=IF(A1>1.5,"a;b",0)'],
	])('%s', (typed, inEnglish, inGerman) => {
		expect([en.read(typed), de.read(typed)]).toEqual([inEnglish, inGerman]);
	});

	it.each([
		'=IF(A1>1.5,"a,b",SUM(B1:B2,3))',
		'1234.50',
		'2026-12-29',
		'50%',
		'007',
		'=1,5\u00A7',
		'text',
	])('%s survives being shown for editing and stored again', (raw) => {
		for (const notation of [en, de, ru, swiss]) expect(notation.read(notation.write(raw))).toBe(raw);
	});
});
