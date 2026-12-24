import * as m from '#lib/paraglide/messages.js';
import type { getToast } from '#lib/state/toast.svelte.ts';

/** For a part of the shell that could not be downloaded when the reader asked for it. */
export function offerReload(toast: ReturnType<typeof getToast>, feature: string): void {
	toast.show({
		type: 'error',
		message: feature,
		duration: 0,
		action: { label: m.shell_update_reload(), onclick: () => location.reload() },
	});
}
