<!--
@component
Says that this Desk is unfinished, and leads to the form for telling us. The form opens with nothing filled in.
-->
<script lang="ts">
import { Badge, Popover } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/runtime.ts';
import * as m from '#lib/paraglide/messages.js';
</script>

<Popover align="start">
	{#snippet trigger()}<Badge variant="secondary">{m.workspace_beta()}</Badge>{/snippet}
	{#snippet content()}
		<div>
			<p>{m.workspace_beta_text()}</p>
			<p><a href={localizeHref('/feedback')} target="_blank" rel="noopener noreferrer">{m.workspace_beta_tell()}</a></p>
			<p class="note">{m.workspace_beta_tell_note()}</p>
		</div>
	{/snippet}
</Popover>

<style>
	div {
		display: grid;
		gap: var(--spacing-2);
		max-width: 18rem;
		font-size: var(--text-fluid-sm);
	}

	p {
		margin: 0;
	}

	a {
		color: var(--color-primary);
		text-decoration: underline;
	}

	.note {
		color: var(--color-muted);
	}
</style>
