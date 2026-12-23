<script lang="ts">
import { localizeHref } from '#lib/i18n/index.ts';

interface Props {
	href: string;
	label: string;
}

let { href, label }: Props = $props();
</script>

<a href={localizeHref(href)} class="back-link"><span class="i-lucide-arrow-left" aria-hidden="true"></span>{label}</a>

<style>
	.back-link {
		display: inline-flex;
		align-items: center;
		gap: var(--spacing-2);
		min-height: 2.75rem;
		margin-top: var(--spacing-7);
		color: var(--color-primary);
		text-decoration: none;
		font-weight: 600;
	}

	.back-link:hover {
		text-decoration: underline;
	}
</style>
