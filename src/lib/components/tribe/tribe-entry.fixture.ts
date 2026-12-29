import { type ComponentProps, mount } from 'svelte';
import TribeEntry from './TribeEntry.svelte';

export function mountTribeEntry(props: ComponentProps<typeof TribeEntry>): void {
	const target = document.createElement('div');
	target.dataset.testid = 'seed';
	target.style.cssText = 'position: fixed; inset: auto 1rem 50% auto';
	document.body.append(target);
	mount(TribeEntry, { target, props });
}
