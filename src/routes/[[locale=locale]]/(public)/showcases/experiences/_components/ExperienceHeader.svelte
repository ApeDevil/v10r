<script lang="ts">
/** The header every reference experience page shares: its code, title and summary, and the way back to the lab. */
import { PageHeader, ShowcaseDocs } from '#lib/components/composites/index.ts';
import { Badge } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';

interface Props {
	code: string;
	title: string;
	summary: string;
}

let { code, title, summary }: Props = $props();
</script>

<PageHeader
	{title}
	description={summary}
	breadcrumbs={[
		{ label: m.showcase_breadcrumb_home(), href: '/' },
		{ label: m.showcase_breadcrumb_showcases(), href: '/showcases' },
		{ label: m.showcase_experiences_breadcrumb(), href: '/showcases/experiences' },
		{ label: code },
	]}
>
	<Badge variant="secondary">{code}</Badge>
	<ShowcaseDocs />
</PageHeader>
