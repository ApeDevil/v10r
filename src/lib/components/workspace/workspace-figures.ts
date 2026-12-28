import { formatNumber } from '#lib/i18n/formatting.ts';
import * as m from '#lib/paraglide/messages.js';
import type { WorkspaceResource } from '#lib/workspace/resource-policy.ts';

const BYTE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const;

/** In steps of 1,000, as disks and the limits of a workspace count. */
export function byteText(bytes: number, locale: string): string {
	const step = bytes < 1 ? 0 : Math.min(Math.floor(Math.log10(bytes) / 3), BYTE_UNITS.length - 1);
	return formatNumber(bytes / 1000 ** step, locale, {
		style: 'unit',
		unit: BYTE_UNITS[step],
		maximumFractionDigits: 1,
	});
}

export const RESOURCE_NAME: Record<WorkspaceResource, () => string> = {
	'storage-bytes': m.workspace_controls_resource_storage,
	'transfer-bytes': m.workspace_controls_resource_transfer,
	'compute-seconds': m.workspace_controls_resource_compute,
	'ai-tokens': m.workspace_controls_resource_ai,
};

export function amountText(resource: WorkspaceResource, amount: number, locale: string): string {
	if (resource === 'ai-tokens') return formatNumber(amount, locale);
	if (resource === 'compute-seconds') return formatNumber(amount, locale, { style: 'unit', unit: 'second' });
	return byteText(amount, locale);
}
