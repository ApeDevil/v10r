<script lang="ts">
import { useScheduler, useThrelte } from '@threlte/core';
import type { FrameLoopSleep } from '#lib/showcases/3d/static-scene/frame-loop-sleep.ts';
import { answerDocumentAsRoot } from './release-canvas.ts';

let { made }: { made: { frameLoop?: FrameLoopSleep } } = $props();

const scheduler = useScheduler();
const { dom, size, renderer, invalidate } = useThrelte();
const wake = () => made.frameLoop?.wake();

answerDocumentAsRoot(dom);

let invalidated = scheduler.frameInvalidated;
Object.defineProperty(scheduler, 'frameInvalidated', {
	get: () => invalidated,
	set: (next: boolean) => {
		invalidated = next;
		if (next) wake();
	},
});
const autoInvalidations = scheduler.autoInvalidations;
const add = autoInvalidations.add.bind(autoInvalidations);
autoInvalidations.add = (task) => {
	wake();
	return add(task);
};

$effect(() => {
	const inputs = ['pointerdown', 'pointermove', 'wheel'] as const;
	for (const input of inputs) dom.addEventListener(input, wake, { passive: true });
	const redraw = () => invalidate();
	renderer.domElement.addEventListener('webglcontextrestored', redraw);
	const unsubscribe = size.subscribe(wake);
	const visibility = new IntersectionObserver(([entry]) => made.frameLoop?.hold(!entry.isIntersecting));
	visibility.observe(dom);
	return () => {
		for (const input of inputs) dom.removeEventListener(input, wake);
		renderer.domElement.removeEventListener('webglcontextrestored', redraw);
		unsubscribe();
		visibility.disconnect();
	};
});
</script>
