<script lang="ts">
import type { SupplyEvent, SupplyRecording } from '#lib/desk/supply-log.ts';
import { recordedFixture } from '#lib/showcases/supply/supply-recording.ts';
import SupplyInspector from './SupplyInspector.svelte';

interface Props {
	recording: SupplyRecording;
}

let { recording }: Props = $props();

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

<SupplyInspector {fixtures} follow />
