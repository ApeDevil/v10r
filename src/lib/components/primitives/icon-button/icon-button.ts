import { cva, type VariantProps } from 'class-variance-authority';

/**
 * An icon-only action: square, compact, no hover lift (it sits in toolbars, headers and dense
 * rows, where `Button`'s lift would jostle its neighbours). The accessible name is required
 * (`IconButton.svelte`, `label`).
 */
export const iconButtonVariants = cva(
	[
		'icon-button inline-flex shrink-0 items-center justify-center rounded-control border-0 bg-transparent',
		'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
		'disabled:pointer-events-none disabled:opacity-50',
	],
	{
		variants: {
			variant: {
				/** Quiet: text-coloured icon, a tinted surface on hover. The default. */
				ghost: 'text-fg',
				/** Muted icon that brightens on hover (dismiss and close affordances). */
				subtle: 'text-muted',
				/** Bordered, for a standalone control on a busy surface. */
				outline: 'border border-solid border-border text-fg',
				/** Filled, for an icon action over media or a floating control. */
				solid: 'icon-button-solid',
			},
			size: {
				/** 24 px: inline in text, chips and dense rows. */
				xs: 'h-6 w-6 text-sm',
				/** 32 px: toolbars, card headers, dismiss buttons. The default. */
				sm: 'h-8 w-8 text-base',
				/** 40 px: the shell's own triggers and standalone controls (Button's `icon` size). */
				md: 'h-10 w-10 text-lg',
			},
		},
		defaultVariants: { variant: 'ghost', size: 'sm' },
	},
);

export type IconButtonVariants = VariantProps<typeof iconButtonVariants>;
