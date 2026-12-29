import { describe, expect, it } from 'vitest';
import { type DifferenceRow, type ShownLine, textDifferences } from './text-difference.ts';

const shown = (line: ShownLine | null) =>
	line && `${line.number}:${line.parts.map(({ text, marked }) => (marked ? `[${text}]` : text)).join('')}`;
const drawn = (rows: readonly DifferenceRow[]) =>
	rows.map((row) => (row.kind === 'skipped' ? '…' : [shown(row.left), shown(row.right)]));
const differences = (left: string, right: string) => drawn(textDifferences(left, right).rows);

describe('the differences of two texts', () => {
	it('marks the changed words in a line and keeps two lines around it', () => {
		const lines = ['1', '2', '3', '4', 'the red cat', '6', '7', '8', '9'];
		const other = lines.with(4, 'the blue cat');
		expect(differences(lines.join('\n'), other.join('\n'))).toEqual([
			'…',
			['3:3', '3:3'],
			['4:4', '4:4'],
			['5:the [red] cat', '5:the [blue] cat'],
			['6:6', '6:6'],
			['7:7', '7:7'],
			'…',
		]);
	});

	it('shows added and removed lines on their own side', () => {
		expect(differences('a\nb\nc', 'a\nc\nd')).toEqual([
			['1:a', '1:a'],
			['2:[b]', null],
			['3:c', '2:c'],
			[null, '3:[d]'],
		]);
	});

	it('finds nothing where only line breaks differ', () => {
		expect(differences('a\r\nb', 'a\nb')).toEqual([]);
	});

	it('does not cut a character in half', () => {
		expect(differences('x🦖', 'x🦕')).toEqual([['1:x[🦖]', '1:x[🦕]']]);
	});

	it('answers soon for long texts without a common line, and says that it left something out', () => {
		const long = (word: string) => Array.from({ length: 20_000 }, (_, at) => `${word} ${at}`).join('\n');
		const { rows, cut } = textDifferences(long('left'), long('right'));
		expect(rows).toHaveLength(400);
		expect(cut).toBe(true);
	});
});
