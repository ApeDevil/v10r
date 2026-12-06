<script lang="ts">
/**
 * FeedbackBand — self-gating pre-footer band that prompts for feedback.
 * Mounted once in the (public) layout; renders nothing unless the current
 * route is a showcase or docs page (see `isFeedbackBandPath`). The CTA links
 * to /feedback with the current path (`?from=`) and route pattern (`?route=`)
 * once the page runs in a browser. The page's file links to the plain form: a
 * crawler then finds one feedback address for the whole site instead of one per
 * page (docs/foundation/cost-efficient-design.md).
 */

import PageContainer from '#lib/components/layout/PageContainer.svelte';
import { Button } from '#lib/components/primitives/button/index.ts';
import { feedbackFormHref, isFeedbackBandPath } from '#lib/feedback/source.ts';
import { deLocalizeHref, localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { page } from '$app/state';

const pathname = $derived(deLocalizeHref(page.url.pathname));
const visible = $derived(isFeedbackBandPath(pathname));
let inBrowser = $state(false);
$effect(() => {
	inBrowser = true;
});
const feedbackHref = $derived(localizeHref(inBrowser ? feedbackFormHref(pathname, page.route.id) : '/feedback'));
</script>

{#if visible}
	<div class="border-t border-border bg-subtle">
		<PageContainer width="content" class="py-7 flex flex-col items-center text-center gap-3">
			<p class="m-0 text-fluid-sm text-muted">{m.feedback_band_prompt()}</p>
			<Button href={feedbackHref} variant="outline" size="sm">
				<span class="i-lucide-message-square mr-2 text-icon-sm" aria-hidden="true"></span>
				{m.feedback_band_cta()}
			</Button>
		</PageContainer>
	</div>
{/if}
