<script lang="ts">
import { enterDigits, wholeCodeIn } from './enter-digits.ts';

interface Props {
	value?: string;
	length?: number;
	label: string;
	disabled?: boolean;
	error?: boolean;
}

let { value = $bindable(''), length = 6, label, disabled = false, error = false }: Props = $props();

let field: HTMLInputElement;
let selection = $state<{ start: number; end: number } | null>(null);

function readSelection() {
	selection =
		document.activeElement === field ? { start: field.selectionStart ?? 0, end: field.selectionEnd ?? 0 } : null;
}

function show(code: string, caret: number) {
	value = code;
	field.value = code;
	field.setSelectionRange(caret, caret);
	readSelection();
}

function enter() {
	const entry = enterDigits(field.value, field.selectionStart ?? field.value.length, length);
	show(entry.code, entry.caret);
}

function paste(event: ClipboardEvent) {
	const code = wholeCodeIn(event.clipboardData?.getData('text') ?? '', length);
	if (!code) return;
	event.preventDefault();
	show(code, length);
}

function selectBox(event: MouseEvent) {
	if (field.selectionStart !== field.selectionEnd) return;
	const { left, width } = field.getBoundingClientRect();
	const box = Math.min(Math.floor(((event.clientX - left) / width) * length), value.length);
	field.setSelectionRange(box, Math.min(box + 1, value.length));
	readSelection();
}

function isActive(box: number) {
	if (!selection) return false;
	const start = Math.min(selection.start, length - 1);
	return box === start || (box > start && box < selection.end);
}
</script>

<svelte:document onselectionchange={readSelection} />

<div class="code" class:error class:disabled style:--boxes={length}>
	<input
		bind:this={field}
		{value}
		type="text"
		inputmode="numeric"
		autocomplete="one-time-code"
		aria-label={label}
		aria-invalid={error ? 'true' : undefined}
		{disabled}
		oninput={enter}
		onpaste={paste}
		onclick={selectBox}
		onfocus={readSelection}
		onblur={readSelection}
	/>
	<div class="boxes" aria-hidden="true">
		{#each { length }, box}
			<span class:active={isActive(box)} class:empty={!value[box]}>{value[box] ?? ''}</span>
		{/each}
	</div>
</div>

<style>
	.code {
		position: relative;
		width: 100%;
		max-width: calc(var(--boxes) * 3.25rem);
	}

	input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		padding: 0;
		border: none;
		outline: none;
		background: transparent;
		color: transparent;
		caret-color: transparent;
		font-size: 1rem;
	}

	.boxes {
		position: relative;
		display: grid;
		grid-template-columns: repeat(var(--boxes), minmax(0, 1fr));
		gap: var(--spacing-2);
		pointer-events: none;
	}

	.boxes span {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 3.5rem;
		border: 1px solid var(--color-input-border);
		border-radius: var(--radius-md);
		background: var(--color-bg);
		color: var(--color-fg);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 1.5rem;
		font-weight: 600;
	}

	.error .boxes span {
		border-color: var(--color-error);
	}

	.boxes .active {
		border-color: var(--color-primary);
		outline: 2px solid var(--color-primary);
		outline-offset: -1px;
	}

	.boxes .active.empty::after {
		content: '';
		width: 2px;
		height: 1.5rem;
		background: var(--color-primary);
		animation: caret-blink 1s step-end infinite;
	}

	.disabled .boxes {
		opacity: 0.5;
	}

	@keyframes caret-blink {
		50% {
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.boxes .active.empty::after {
			animation: none;
		}
	}
</style>
