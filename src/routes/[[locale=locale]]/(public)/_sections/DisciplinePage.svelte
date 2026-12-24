<script lang="ts">
import '#lib/components/composites/read-aloud/read-aloud.css';
import './discipline-lead.css';
import type { Snippet } from 'svelte';
import { BackLink, DisciplineMap, PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import type { DisciplineHref } from '#lib/nav/disciplines.ts';
import * as m from '#lib/paraglide/messages.js';
import { attachReadAloud } from '#lib/read-aloud/attach.ts';
import type { DisciplineSlots } from './discipline-slots.ts';

interface Props {
	current: DisciplineHref;
	title: string;
	slots: DisciplineSlots;
	introId?: string;
	listen: Snippet;
	children: Snippet;
}

let { current, title, slots, introId, listen, children }: Props = $props();

let reading: HTMLElement | undefined = $state();
$effect(() => (reading ? attachReadAloud(reading) : undefined));
</script>

<PageContainer width="wide" class="pt-7">
	<div bind:this={reading}>
		<div id={introId}>
			<PageHeader
				{title}
				description={slots.summary}
				breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: m.docs_section_foundation_title(), href: '/foundation' }, { label: title }]}
				compact
			>
				{@render listen()}
			</PageHeader>
		</div>
		<DisciplineMap {current} />
		{@html slots.lead}
		{@render children()}
	</div>

	<BackLink href="/foundation" label={m.docs_section_foundation_title()} />
</PageContainer>
