<script lang="ts">
interface Props {
	labels: { real: string; simplified: string };
	real: string;
	simplified: string;
}

let { labels, real, simplified }: Props = $props();
</script>

<dl>
	<dt><span class="i-lucide-shield-check icon" aria-hidden="true"></span>{labels.real}</dt>
	<dd>{real}</dd>
	<dt><span class="i-lucide-info icon" aria-hidden="true"></span>{labels.simplified}</dt>
	<dd>{simplified}</dd>
</dl>

<style>
	dl {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: var(--spacing-1) var(--spacing-3);
		margin: 0;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	dt {
		display: flex;
		gap: var(--spacing-1);
		font-weight: 600;
	}

	dd {
		margin: 0;
	}

	.icon {
		flex: none;
		margin-block-start: 0.2em;
	}

	@media (max-width: 30rem) {
		dl {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
