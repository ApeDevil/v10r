export const pillColorVariants = {
	default: 'bg-primary-container text-primary',
	secondary: 'bg-surface-2 text-muted',
	// Quieter than secondary: sits on the base surface instead of an elevated one,
	// for de-emphasized states (off, n/a, historical).
	muted: 'bg-surface-1 text-muted',
	success: 'bg-success-light text-success',
	warning: 'bg-warning-light text-warning-fg',
	error: 'bg-error-light text-error',
	outline: 'border border-solid border-fg text-fg',
};

export const pillSizeVariants = {
	sm: 'gap-1 px-2 py-0.5 text-fluid-xs',
	md: 'gap-1.5 px-2.5 py-1 text-fluid-sm',
};
