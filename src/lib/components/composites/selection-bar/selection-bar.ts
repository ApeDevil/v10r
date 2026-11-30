import { cva } from 'class-variance-authority';

export const selectionBarVariants = cva([
	'fixed bottom-[calc(2rem+var(--safe-bottom))] left-1/2 -translate-x-1/2 z-panel',
	'flex items-center gap-3 max-w-[calc(100vw-1rem)] flex-wrap justify-center',
	'rounded-full border',
	'px-5 py-2',
]);

export const selectionBarCountVariants = cva(['text-fluid-sm font-medium text-primary whitespace-nowrap']);
