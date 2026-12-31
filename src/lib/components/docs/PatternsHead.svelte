<script lang="ts">
import { Breadcrumbs, PageHeader, StationRow } from '#lib/components/composites/index.ts';
import { DOCS_SECTIONS } from '#lib/docs/sections.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

interface Head {
	title: string;
	description: string;
	breadcrumbs: { label: string; href?: string }[];
}

let { current, head }: { current: (typeof DOCS_SECTIONS)[number]['href']; head: Head } = $props();

const stations = DOCS_SECTIONS.map(({ href, icon, title }) => ({ href: localizeHref(href), icon, label: title() }));
</script>

<Breadcrumbs breadcrumbs={head.breadcrumbs} />
<StationRow {stations} current={localizeHref(current)} label={m.nav_patterns()} />
<div class="head">
	<PageHeader title={head.title} description={head.description} />
</div>

<style>
	.head {
		--page-header-rise: 0px;
	}
</style>
