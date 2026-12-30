<!--
@component
What can be done with a text beside typing it: marks for Markdown, its outline, its words, and find and replace.
-->
<script lang="ts">
import { type DropdownItem, DropdownMenu } from '#lib/components/composites/dropdown-menu/index.ts';
import { IconButton } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import FindAndReplace from './FindAndReplace.svelte';
import { type EditedField, type MarkdownTool, outlineOf, toolChange, writtenWordCount } from './markdown-tools.ts';

interface Props {
	text: string;
	field: EditedField;
	readonly: boolean;
	marks: boolean;
}

let { text, field, readonly, marks }: Props = $props();

const COUNTING_PAUSE_MS = 400;
const TOOLS: { tool: MarkdownTool; icon: string; label: () => string }[] = [
	{ tool: 'heading', icon: 'i-lucide-heading', label: m.workspace_text_heading },
	{ tool: 'bold', icon: 'i-lucide-bold', label: m.workspace_text_bold },
	{ tool: 'list', icon: 'i-lucide-list', label: m.workspace_text_list },
	{ tool: 'checkbox', icon: 'i-lucide-list-checks', label: m.workspace_text_checkbox },
	{ tool: 'link', icon: 'i-lucide-link', label: m.workspace_text_link },
	{ tool: 'table', icon: 'i-lucide-table', label: m.workspace_text_table },
];

// svelte-ignore state_referenced_locally
let settled = $state(text);
let finding = $state(false);

$effect(() => {
	const typed = text;
	const timer = setTimeout(() => {
		settled = typed;
	}, COUNTING_PAUSE_MS);
	return () => clearTimeout(timer);
});

const words = $derived(writtenWordCount(settled));
const outline = $derived<DropdownItem[]>(
	marks
		? outlineOf(settled).map(({ level, title, at }) => ({
				label: `${'\u2003'.repeat(level - 1)}${title}`,
				onclick: () => setTimeout(() => field.selectText(at, at)),
			}))
		: [],
);

export function use(tool: MarkdownTool) {
	const selected = field.read();
	if (!selected || readonly) return;
	field.change(
		toolChange(tool, selected, { link: m.workspace_text_link_words(), column: m.workspace_text_table_column() }),
	);
}
</script>

<div class="tools" role="toolbar" aria-label={m.workspace_text_tools()}>
	{#if marks}
		{#each TOOLS as { tool, icon, label }}
			<IconButton size="sm" {icon} label={label()} title={label()} disabled={readonly} onclick={() => use(tool)} />
		{/each}
		<DropdownMenu
			align="start"
			items={outline.length > 0 ? outline : [{ label: m.workspace_text_outline_empty(), disabled: true }]}
		>
			{#snippet trigger({ props })}
				<IconButton {...props} size="sm" icon="i-lucide-list-tree" label={m.workspace_text_outline()} title={m.workspace_text_outline()} />
			{/snippet}
		</DropdownMenu>
	{/if}
	<IconButton
		size="sm"
		icon="i-lucide-search"
		label={m.workspace_text_find()}
		title={m.workspace_text_find()}
		aria-expanded={finding}
		onclick={() => (finding = !finding)}
	/>
	<span class="words">{m.workspace_text_words({ count: words })}</span>
</div>
{#if finding}<FindAndReplace {text} {field} {readonly} onclose={() => (finding = false)} />{/if}

<style>
	.tools {
		display: flex;
		flex: none;
		align-items: center;
		gap: var(--spacing-1);
		padding: var(--spacing-1) var(--spacing-2);
		overflow-x: auto;
		border-bottom: 1px solid var(--color-border);
	}

	.words {
		margin-inline-start: auto;
		padding-inline-start: var(--spacing-2);
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
		white-space: nowrap;
	}
</style>
