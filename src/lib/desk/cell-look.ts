/** How a cell is shown, beside what it holds. */
export interface CellLook {
	bold: boolean;
	/** `EUR` for an amount of money, `%` for a share, null for a number as it is. */
	unit: string | null;
	decimals: number | null;
}

export const MOST_LOOK_DECIMALS = 10;

const PLAIN: CellLook = { bold: false, unit: null, decimals: null };

/** The words a cell carries in `t`. An editor that does not know them keeps them. */
export function readLook(words = ''): CellLook {
	const look = { ...PLAIN };
	for (const word of words.split(' ')) {
		const [name, value] = word.split(':');
		if (word === 'bold') look.bold = true;
		else if (word === 'percent') look.unit = '%';
		else if (name === 'currency' && /^[A-Z]{3}$/.test(value)) look.unit = value;
		else if (name === 'decimals' && /^\d+$/.test(value)) look.decimals = Math.min(Number(value), MOST_LOOK_DECIMALS);
	}
	return look;
}

/** Empty for a cell that looks like every other. */
export const lookWords = ({ bold, unit, decimals }: CellLook) =>
	[bold && 'bold', unit && (unit === '%' ? 'percent' : `currency:${unit}`), decimals !== null && `decimals:${decimals}`]
		.filter(Boolean)
		.join(' ');
