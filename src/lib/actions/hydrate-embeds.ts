/**
 * Svelte action that hydrates embed placeholders in {@html} rendered blog content.
 *
 * - Unmount on viewport exit (context exhaustion guard)
 */
import { embedRegistry } from '#lib/components/blog/embeds/registry.ts';
import type { EmbedDescriptor } from '#lib/server/blog/types.ts';

const DEFAULT_HEIGHT = '400px';
const STAGGER_MS = 300;
const EXIT_GRACE_MS = 2000;
const ROOT_MARGIN = '200px';

interface EmbedInstance {
	placeholder: HTMLElement;
	descriptor: EmbedDescriptor;
	component: object | null;
	near: boolean;
	exitTimer?: ReturnType<typeof setTimeout>;
}

/** Hydrate one set of descriptors; the returned function ends that set and everything it started. */
function activate(node: HTMLElement, descriptors: readonly EmbedDescriptor[]): () => void {
	const instances = new Map<string, EmbedInstance>();
	const queue: EmbedInstance[] = [];
	let draining = false;
	let ended = false;

	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				const instance = instances.get(entry.target.getAttribute('data-embed-id') ?? '');
				if (!instance) continue;
				instance.near = entry.isIntersecting;
				clearTimeout(instance.exitTimer);
				if (!instance.near) instance.exitTimer = setTimeout(() => release(instance), EXIT_GRACE_MS);
				else if (!instance.component) queue.push(instance);
			}
			drain();
		},
		{ rootMargin: ROOT_MARGIN },
	);

	const descriptorById = new Map(descriptors.map((d) => [d.id, d]));
	for (const placeholder of node.querySelectorAll<HTMLElement>('[data-embed-id]')) {
		const embedId = placeholder.getAttribute('data-embed-id') ?? '';
		const descriptor = descriptorById.get(embedId);
		if (!descriptor || !embedRegistry[descriptor.kind]) continue;

		// Lock layout height to prevent CLS
		placeholder.style.minHeight = descriptor.attrs.height ? `${descriptor.attrs.height}px` : DEFAULT_HEIGHT;
		instances.set(embedId, { placeholder, descriptor, component: null, near: false });
		observer.observe(placeholder);
	}

	const wanted = (instance: EmbedInstance) => !ended && instance.near && !instance.component;

	async function drain() {
		if (draining) return;
		draining = true;
		for (let instance = queue.shift(); instance; instance = queue.shift()) {
			if (!wanted(instance)) continue;
			await hydrate(instance);
			if (queue.length > 0) await new Promise((r) => setTimeout(r, STAGGER_MS));
		}
		draining = false;
	}

	async function hydrate(instance: EmbedInstance) {
		const { placeholder: target, descriptor } = instance;
		try {
			// `mount` is imported lazily to avoid SSR evaluation
			const [module, { mount }] = await Promise.all([embedRegistry[descriptor.kind](), import('svelte')]);
			if (!wanted(instance)) return;

			// Clear placeholder content (the "scene embed" CSS ::before text)
			target.removeAttribute('data-embed-kind');
			target.textContent = '';
			instance.component = mount(module.default as import('svelte').Component, { target, props: { descriptor } });
		} catch (err) {
			console.warn('[hydrate-embeds] Failed to mount embed:', descriptor.id, err);
		}
	}

	async function release(instance: EmbedInstance) {
		const { component, descriptor, placeholder } = instance;
		if (!component) return;
		instance.component = null;
		try {
			(await import('svelte')).unmount(component);
		} catch (err) {
			console.warn('[hydrate-embeds] Failed to unmount embed:', descriptor.id, err);
		}
		if (!instance.component) placeholder.setAttribute('data-embed-kind', descriptor.kind);
	}

	return () => {
		ended = true;
		observer.disconnect();
		for (const instance of instances.values()) {
			clearTimeout(instance.exitTimer);
			release(instance);
		}
	};
}

export function hydrateEmbeds(node: HTMLElement, descriptors: EmbedDescriptor[] | unknown) {
	const start = (next: unknown) => activate(node, Array.isArray(next) ? next : []);
	let end = start(descriptors);

	return {
		update(next: EmbedDescriptor[] | unknown) {
			end();
			end = start(next);
		},
		destroy() {
			end();
		},
	};
}
