import { cva, type VariantProps } from 'class-variance-authority';

export const buttonVariants = cva(
	[
		'inline-flex items-center justify-center',
		'rounded-control font-medium border-0',
		'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary',
		'disabled:pointer-events-none disabled:opacity-50',
	],
	{
		variants: {
			variant: {
				default: 'bg-fg text-bg hover:bg-primary hover:text-on-primary',
				primary: 'bg-primary text-on-primary',
				secondary: 'bg-secondary text-on-secondary hover:bg-fg-alpha',
				outline: 'border border-border bg-transparent text-fg',
				ghost: 'text-fg',
				destructive: 'border-error bg-transparent text-fg',
				/** An action that reads as inline text ("Clear", "Show all"): no surface, no lift. */
				link: 'button-link bg-transparent text-primary underline-offset-4 hover:underline',
			},
			size: {
				sm: 'h-8 px-3 text-sm',
				md: 'h-10 px-4',
				lg: 'h-12 px-6 text-lg',
				icon: 'h-10 w-10',
				/** Sized by its text: for `link` actions that sit inside a sentence or a row. */
				inline: 'h-auto p-0',
			},
		},
		defaultVariants: {
			variant: 'default',
			size: 'md',
		},
	},
);

export type ButtonVariants = VariantProps<typeof buttonVariants>;
