import { mount } from 'svelte';
import GeometryPage from './GeometryPage.svelte';

declare global {
	interface Window {
		geometryPage: {
			/** Stands still at one moment of the scene. */
			show: (moment: number) => Promise<void>;
			/** There and back again; milliseconds of each frame. */
			motion: () => Promise<number[]>;
			/** What reduced motion does instead: one still picture replaced by the next. */
			swaps: (times: number) => Promise<number[]>;
		};
	}
}

mount(GeometryPage, { target: document.body });
