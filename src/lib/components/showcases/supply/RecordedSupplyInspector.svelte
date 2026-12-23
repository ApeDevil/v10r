<script lang="ts">
import Button from '#lib/components/primitives/button/Button.svelte';
import type { SupplyEvent, SupplyRecording } from '#lib/desk/supply-log.ts';
import { getLocale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { loadInspectorWords } from '#lib/showcases/supply/supply-inspector-catalogs.ts';
import { recordedFixture } from '#lib/showcases/supply/supply-recording.ts';
import SupplyInspector from './SupplyInspector.svelte';

interface Props {
	recording: SupplyRecording;
}

let { recording }: Props = $props();

const locale = getLocale();
let loading = $state.raw(loadInspectorWords(locale));
let latest = $state.raw<SupplyEvent | null>(null);

$effect(() =>
	recording.log.subscribe((event) => {
		latest = event;
	}),
);

const fixtures = $derived.by(() => {
	void latest;
	const events = [...recording.earlier, ...recording.log.snapshot()];
	return { [recording.variant]: recordedFixture(recording.variant, events) };
});
</script>

{#await loading then words}
	<SupplyInspector {fixtures} {words} {locale} follow />
{:catch}
	<p role="alert">{m.showcase_supply_inspector_failed()}</p>
	<Button size="sm" onclick={() => (loading = loadInspectorWords(locale))}>{m.composites_error_display_try_again()}</Button>
{/await}
