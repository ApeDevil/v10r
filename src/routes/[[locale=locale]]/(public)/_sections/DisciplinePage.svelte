<script lang="ts">
import '#lib/components/composites/read-aloud/read-aloud.css';
import './discipline-lead.css';
import type { Snippet } from 'svelte';
import { BackLink, Breadcrumbs, DisciplineMap, PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import type { DisciplineHref } from '#lib/nav/disciplines.ts';
import * as m from '#lib/paraglide/messages.js';
import { attachReadAloud } from '#lib/read-aloud/attach.ts';
import type { DisciplineSlots } from './discipline-slots.ts';

interface Props {
	current: DisciplineHref;
	title: string;
	slots: DisciplineSlots;
	listen: Snippet;
	children: Snippet;
}

let { current, title, slots, listen, children }: Props = $props();

let reading: HTMLElement | undefined = $state();
$effect(() => (reading ? attachReadAloud(reading) : undefined));
</script>

<PageContainer width="wide" class="pt-7">
	<Breadcrumbs breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: m.nav_foundation(), href: '/foundation' }, { label: title }]} />
	<DisciplineMap {current} />
	<div class="below-tabs" bind:this={reading}>
		<PageHeader
			{title}
			description={slots.summary}
			compact
		>
			{@render listen()}
		</PageHeader>
		{@html slots.lead}
		{@render children()}
	</div>

	<BackLink href="/foundation" label={m.nav_foundation()} />
</PageContainer>

<style>
	.below-tabs {
		--page-header-rise: 0px;
	}
</style>
