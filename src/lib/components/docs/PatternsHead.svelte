<script lang="ts">
import { Breadcrumbs, PageHeader, StationRow } from '#lib/components/composites/index.ts';
import { DOCS_SECTIONS } from '#lib/docs/sections.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

let { current, description }: { current: (typeof DOCS_SECTIONS)[number]['href']; description: string } = $props();

const stations = DOCS_SECTIONS.map(({ href, icon, title }) => ({ href: localizeHref(href), icon, label: title() }));
const [patterns] = DOCS_SECTIONS;
const title = $derived(DOCS_SECTIONS.find((section) => section.href === current)?.title() ?? '');
const above = $derived(current === patterns.href ? [] : [{ label: patterns.title(), href: patterns.href }]);
</script>

<Breadcrumbs breadcrumbs={[{ label: m.nav_home(), href: '/' }, ...above, { label: title }]} />
<StationRow {stations} current={localizeHref(current)} label={patterns.title()} />
<div class="head">
	<PageHeader {title} {description} />
</div>

<style>
	.head {
		--page-header-rise: 0px;
	}
</style>
