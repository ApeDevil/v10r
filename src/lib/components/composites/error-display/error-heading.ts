import * as m from '#lib/paraglide/messages.js';

export function errorHeading(status: number): string {
	if (status === 404) return m.composites_error_display_404_heading();
	if (status === 403) return m.composites_error_display_403_heading();
	if (status >= 500) return m.composites_error_display_500_heading();
	return m.composites_error_display_default_heading();
}
