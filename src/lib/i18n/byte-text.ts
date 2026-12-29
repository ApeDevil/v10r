import { formatNumber } from './formatting.ts';

const BYTE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const;

/** In steps of 1,000, as disks and the limits of a workspace count. */
export function byteText(bytes: number, locale: string): string {
	const step = bytes < 1 ? 0 : Math.min(Math.floor(Math.log10(bytes) / 3), BYTE_UNITS.length - 1);
	return formatNumber(bytes / 1000 ** step, locale, {
		style: 'unit',
		unit: BYTE_UNITS[step],
		unitDisplay: step === 0 ? 'long' : 'short',
		maximumFractionDigits: 1,
	});
}
