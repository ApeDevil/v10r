import { cva, type VariantProps } from 'class-variance-authority';

export const chartContainerVariants = cva('relative w-full', {
	variants: {
		aspect: {
			square: 'aspect-square',
			chart: 'aspect-[3/2]',
			auto: '',
		},
	},
	defaultVariants: { aspect: 'chart' },
});

export type ChartContainerVariants = VariantProps<typeof chartContainerVariants>;
