import { cva } from 'class-variance-authority';

export const chartRootVariants = cva('relative flex flex-col gap-2 text-sm');

export const chartGridVariants = cva('stroke-border stroke-opacity-30', { variants: {}, defaultVariants: {} });

export const chartAxisVariants = cva('fill-muted font-normal', { variants: {}, defaultVariants: {} });

export const chartTooltipVariants = cva([
	'absolute z-10 pointer-events-none',
	'rounded-md border border-border',
	'bg-surface-3 px-3 py-2 shadow-lg',
	'text-sm text-fg',
	'transition-opacity duration-fast',
]);

export function zeroBasedDomain(values: number[]): [min: number, max: number] {
	const min = Math.min(0, ...values);
	const max = Math.max(0, ...values);
	return min === max ? [0, 1] : [min, max];
}

export function tickValues([min, max]: [number, number], steps: number): number[] {
	return Array.from({ length: steps + 1 }, (_, i) => Number((max - ((max - min) * i) / steps).toPrecision(6)));
}
