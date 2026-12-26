<script lang="ts">
/**
 * System flow: a request's layers from demand to value, the controls that act on each, the line
 * between what is spent before admission and what is admitted, and verification feeding back into
 * the design. The counts and the budget are read from the declarations at build time. Read aloud
 * leaves the controls' code names out (`data-read-aloud-skip`): they are labels for the eye.
 */
import type { CedView } from './view.ts';

let { view }: { view: CedView } = $props();
const words = $derived(view.copy.perspectives);
const lab = $derived(view.copy.lab);
</script>

<p class="muted lead">{words.flowIntro}</p>
<div class="plate flow" role="group" aria-label={words.flowAria}>
	<ol class="layers">
		<li class="layer">
			<p class="layer-name">{words.demand}</p>
			<p>{words.demandBody}</p>
		</li>
		<li class="layer">
			<p class="layer-name">{words.routing}</p>
			<p>{words.routingBody}</p>
			<ul class="controls">
				<li><code data-read-aloud-skip>DYNAMIC_PUBLIC_ROUTES</code> {view.flow.dynamic}</li>
				<li><code data-read-aloud-skip>REQUEST_STATE</code> {view.flow.state}</li>
				<li><code data-read-aloud-skip>CRAWLABLE_QUERY</code> {view.flow.crawlable}</li>
			</ul>
		</li>
		<li class="layer">
			<p class="layer-name">{words.admission}</p>
			<p>{words.admissionBody}</p>
			<ul class="controls">
				<li><code data-read-aloud-skip>RENDER_BUDGET</code> {view.flow.budget}</li>
				<li><code data-read-aloud-skip>createLimiter</code> {view.copy.kinds.rate}</li>
			</ul>
		</li>
		<li class="boundary"><span>↑ {words.before}</span><span>↓ {words.after}</span></li>
		<li class="layer">
			<p class="layer-name">{words.delivery}</p>
			<div class="lanes">
				<p data-delivery="static"><strong>{lab.deliveryStatic}</strong> {words.staticBody}</p>
				<p data-delivery="cached"><strong>{lab.deliveryCached}</strong> {words.cachedBody}</p>
				<p data-delivery="dynamic"><strong>{lab.deliveryDynamic}</strong> {words.dynamicBody}</p>
			</div>
		</li>
		<li class="layer">
			<p class="layer-name">{words.resources}</p>
			<div class="lanes">
				<p data-delivery="static">{words.resCdn}</p>
				<p data-delivery="cached">{words.resFunction}</p>
				<p data-delivery="dynamic">{words.resServices}<br />{words.resTokens}</p>
			</div>
		</li>
		<li class="layer">
			<p class="layer-name">{words.value}</p>
			<p>{words.valueBody}</p>
		</li>
	</ol>
	<p class="return"><span class="i-lucide-refresh-cw" aria-hidden="true"></span>{words.flowFeedback}</p>
</div>
