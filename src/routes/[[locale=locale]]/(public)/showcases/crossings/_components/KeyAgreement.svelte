<script lang="ts">
import Button from '#lib/components/primitives/button/Button.svelte';
import RadioGroup from '#lib/components/primitives/radio-group/RadioGroup.svelte';
import type { PageData } from '../$types';
import RealAndSimplified from './RealAndSimplified.svelte';

type Words = PageData['copy']['words'] & PageData['copy']['agreement'];
type Side = { secret: string; open: string; key: string };

let { words }: { words: Words } = $props();

let view = $state<'sides' | 'eavesdropper'>('sides');
let agreed = $state.raw<{ phone: Side; site: Side; sealed: string; unsealed: string | null } | null>(null);
let unsupported = $state(false);
const listening = $derived(view === 'eavesdropper');

async function agree() {
	try {
		const { createExchangePair, agreeOnKey, exposeKey, exposeSecret, sealText, unsealText } = await import(
			'#lib/showcases/crossings/browser-cryptography.ts'
		);
		const { shownBytes } = await import('#lib/showcases/crossings/attack-report.ts');
		const [phone, site] = await Promise.all([createExchangePair(), createExchangePair()]);
		const phoneKey = await agreeOnKey(phone.secret, site.open);
		const siteKey = await agreeOnKey(site.secret, phone.open);
		const sealed = await sealText(phoneKey, words.messageText);
		const shown = async (pair: typeof phone, key: CryptoKey): Promise<Side> => ({
			secret: shownBytes(await exposeSecret(pair.secret)),
			open: shownBytes(pair.open),
			key: shownBytes(await exposeKey(key)),
		});
		agreed = {
			phone: await shown(phone, phoneKey),
			site: await shown(site, siteKey),
			sealed: shownBytes(sealed.bytes),
			unsealed: await unsealText(siteKey, sealed),
		};
	} catch {
		unsupported = true;
	}
}
</script>

{#snippet hidden(reason: string)}
	<span class="hidden-value"><span class="i-lucide-eye-off icon" aria-hidden="true"></span>{reason}</span>
{/snippet}

{#snippet side(name: string, icon: string, values: Side)}
	<div class="side">
		<h3><span class="{icon} icon" aria-hidden="true"></span>{name}</h3>
		<dl>
			<dt><span class="i-lucide-lock icon" aria-hidden="true"></span>{words.secret}</dt>
			<dd data-value="secret">{#if listening}{@render hidden(words.neverSent)}{:else}<code>{values.secret}</code>{/if}</dd>
			<dt><span class="i-lucide-radio icon" aria-hidden="true"></span>{words.open}</dt>
			<dd data-value="open"><code>{values.open}</code></dd>
			<dt><span class="i-lucide-key icon" aria-hidden="true"></span>{words.key}</dt>
			<dd data-value="key">{#if listening}{@render hidden(words.notKnown)}{:else}<code class="key">{values.key}</code>{/if}</dd>
		</dl>
	</div>
{/snippet}

<h2 id="agree">{words.heading}</h2>
<p>{words.intro}</p>

{#if unsupported}
	<p role="alert">{words.unsupported}</p>
{:else}
	<div>
		<Button icon="i-lucide-key" onclick={agree}>{agreed ? words.again : words.run}</Button>
	</div>
{/if}

{#if agreed}
	<RadioGroup
		legend={words.view}
		orientation="horizontal"
		options={[
			{ value: 'sides', label: words.sides, icon: 'i-lucide-eye' },
			{ value: 'eavesdropper', label: words.eavesdropper, icon: 'i-lucide-eye-off' },
		]}
		bind:value={view}
	/>
	<div class="sides" data-view={view} aria-live="polite">
		{@render side(words.phone, 'i-lucide-smartphone', agreed.phone)}
		{@render side(words.site, 'i-lucide-globe', agreed.site)}
		<p class="message" data-value="message">
			<span class="i-lucide-mail icon" aria-hidden="true"></span>
			<strong>{words.message}:</strong>
			{#if listening}<code>{agreed.sealed}</code>{:else}<span>{agreed.unsealed}</span>{/if}
		</p>
	</div>
{/if}

<RealAndSimplified labels={words} real={words.realParts} simplified={words.simplifiedParts} />

<style>
	.sides {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--spacing-3);
	}

	.side,
	.message {
		padding: var(--spacing-3);
		border: 2px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--surface-1);
	}

	.message {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		grid-column: 1 / -1;
	}

	[data-view='eavesdropper'] > * {
		border-style: dashed;
	}

	h3,
	dt,
	.hidden-value {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
	}

	h3,
	dl,
	dd {
		margin: 0;
	}

	dt {
		margin-block-start: var(--spacing-3);
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	dd {
		min-height: 1.75rem;
	}

	code {
		overflow-wrap: anywhere;
	}

	.key {
		font-weight: 700;
		color: var(--color-primary);
	}

	.icon {
		flex: none;
	}

	@media (max-width: 40rem) {
		.sides {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
