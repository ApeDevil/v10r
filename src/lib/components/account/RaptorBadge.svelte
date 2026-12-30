<script lang="ts">
let { earned }: { earned: boolean } = $props();
</script>

<g class="raptor" class:earned>
	<path
		class="bone"
		d="M30 60C27 47 34 37 46 35c9-1.500 15 1 22 4.500 8 4 17 6 23 10.500 3.500 2.700 4.500 6 3.500 9.500l-3 1.500-2.500 5-3-4.500-4 .5-2.500 5.500-3-5-4.500.5-2.500 5.500-3-5-4.500.5-2.500 5-3-4.500c-5 .5-9 1.500-12 4.500-4 3.500-10 3-12-1.500-1.500-3-1.200-5.500-1.500-7.500Z"
	/>
	<path
		class="bone jaw"
		d="M35 72c4 3.500 9 4 14 3l2-3.500 3 3 5-.8 2-3.500 3 2.800 5-.8 2-3.500 3 2.800 5-.7 2-3 2.500 2.500 5-.8c-1 5-4 7.500-9 8.800-10 2.500-21 4.500-31 4.500-7 0-12-4-13.500-10.800Z"
	/>
	<ellipse class="hollow" cx="79" cy="53" rx="4.500" ry="2.200" transform="rotate(18 79 53)" />
	<ellipse class="hollow socket" cx="55" cy="49" rx="7" ry="6" />
	<g class="shades">
		<path d="M29 45l14-1.500" class="temple" />
		<path d="M42 42.500 69 46c1.500 6-1 13-8.500 13.500C51 60 44 53 42 42.500Z" class="lens" />
		<path d="M69 46l7 2.500c.5 3-.5 6-3 7-3-.5-4.500-4-4-9.500Z" class="lens" />
		<path d="M47 46.500l5 7M52 46.500l4 6" class="glint" />
	</g>
</g>

<style>
	.bone {
		fill: transparent;
		stroke: var(--color-muted);
		stroke-width: 1.5;
		stroke-dasharray: 3 3;
		stroke-linejoin: round;
		transition: fill var(--duration-slower) var(--ease-out);
	}

	.hollow {
		fill: none;
		stroke: var(--color-muted);
		stroke-width: 1.5;
		stroke-dasharray: 3 3;
	}

	.earned .bone {
		fill: var(--color-primary-container);
		stroke: var(--color-on-primary-container);
		stroke-dasharray: none;
	}

	.earned .hollow {
		fill: var(--color-on-primary-container);
		stroke: none;
	}

	.shades {
		opacity: 0;
		transform: translateY(-1.5rem);
		transition:
			transform var(--duration-slower) var(--ease-out),
			opacity var(--duration-normal) var(--ease-out);
	}

	.earned .shades {
		opacity: 1;
		transform: none;
	}

	.temple {
		fill: none;
		stroke: var(--color-accent);
		stroke-width: 3;
		stroke-linecap: round;
	}

	.lens {
		fill: var(--color-accent);
		stroke: var(--color-accent);
		stroke-width: 2;
		stroke-linejoin: round;
	}

	.glint {
		fill: none;
		stroke: var(--color-on-accent);
		stroke-width: 1.5;
		stroke-linecap: round;
		opacity: 0.7;
	}

	@media (prefers-reduced-motion: reduce) {
		.bone,
		.shades {
			transition: none;
		}

		.shades {
			transform: none;
		}
	}
</style>
