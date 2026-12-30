import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import { Badge } from '#lib/components/primitives/index.ts';
import { TRIBE_ACTIONS } from '#lib/tribe/action.ts';
import type { SeedControlProps } from '#lib/tribe/action-control.ts';
import { type ControlLoaders, loadActionControls } from './action-controls.ts';
import SeedControls from './SeedControls.svelte';

const Control = ((payload: Parameters<typeof Badge>[0]) =>
	Badge(payload, { children: createRawSnippet(() => ({ render: () => '<b>control</b>' })) })) as unknown as Awaited<
	ReturnType<ControlLoaders<SeedControlProps>[string]>
>['default'];

const supply = () => vi.fn(async () => ({ default: Control }));

describe('controls of the tribe actions', () => {
	it('come in the agreed order, whatever order the files have', async () => {
		const loaders = {
			'./reporting/SeedControl.svelte': supply(),
			'./age/SeedControl.svelte': supply(),
			'./rating/SeedControl.svelte': supply(),
			'./follow/SeedControl.svelte': supply(),
		};
		const controls = await loadActionControls<SeedControlProps>(loaders, TRIBE_ACTIONS);
		expect(controls.map(({ action }) => action)).toEqual(['rating', 'age', 'follow', 'reporting']);
	});

	it('leave out what the app has not switched on, without loading it, and what nobody supplies', async () => {
		const loaders = { './rating/SeedControl.svelte': supply(), './age/SeedControl.svelte': supply() };
		const controls = await loadActionControls<SeedControlProps>(loaders, ['discussion', 'rating', 'follow']);
		expect(controls.map(({ action }) => action)).toEqual(['rating']);
		expect(loaders['./age/SeedControl.svelte']).not.toHaveBeenCalled();
	});

	it('survive one that does not load', async () => {
		const loaders = {
			'./rating/SeedControl.svelte': vi.fn(async () => Promise.reject(new Error('offline'))),
			'./age/SeedControl.svelte': supply(),
		};
		const controls = await loadActionControls<SeedControlProps>(loaders, TRIBE_ACTIONS);
		expect(controls.map(({ action }) => action)).toEqual(['age']);
	});

	it('stand in places named after their action', async () => {
		const controls = await loadActionControls<SeedControlProps>({ './age/SeedControl.svelte': supply() }, ['age']);
		const place = (shown: typeof controls) =>
			render(SeedControls, {
				props: {
					controls: shown,
					seed: { type: 'pattern', id: 'comments' },
					actions: [],
					opening: { summary: null, viewer: null, discussion: null },
					refresh: async () => {},
				},
			}).body;
		expect(place(controls)).toMatch(/data-tribe-action="age".*control/s);
		expect(place([])).not.toContain('div');
	});
});
