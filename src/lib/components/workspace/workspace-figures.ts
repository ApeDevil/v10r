import { byteText } from '#lib/i18n/byte-text.ts';
import { formatNumber } from '#lib/i18n/formatting.ts';
import * as m from '#lib/paraglide/messages.js';
import type { WorkspaceResource } from '#lib/workspace/resource-policy.ts';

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
