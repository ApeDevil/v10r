import type { Component } from 'svelte';
import type { TribeAction } from '#lib/tribe/action.ts';
import { SEED_CONTROL_ORDER, type SeedControlAction } from '#lib/tribe/action-control.ts';

export interface ActionControl<Props extends object> {
	action: SeedControlAction;
	Control: Component<Props>;
}

export type ControlLoaders<Props extends object> = Record<string, () => Promise<{ default: Component<Props> }>>;

export async function loadActionControls<Props extends object>(
	loaders: ControlLoaders<Props>,
	actions: readonly TribeAction[],
): Promise<ActionControl<Props>[]> {
	const supplied = SEED_CONTROL_ORDER.filter((action) => actions.includes(action)).flatMap((action) => {
		const path = Object.keys(loaders).find((candidate) => candidate.startsWith(`./${action}/`));
		return path ? [{ action, load: loaders[path] }] : [];
	});
	const loaded = await Promise.allSettled(
		supplied.map(async ({ action, load }) => ({ action, Control: (await load()).default })),
	);
	return loaded.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
}
