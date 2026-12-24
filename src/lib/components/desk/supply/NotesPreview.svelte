<script lang="ts">
import { MarkdownProse } from '#lib/components/composites/markdown/index.ts';
import type { SupplyPreviewProps } from './supply-panel.ts';

let { html, onready }: SupplyPreviewProps = $props();

$effect(() => onready());
</script>

<MarkdownProse {html} />
