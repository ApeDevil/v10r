<script lang="ts">
import Card from '#lib/components/composites/card/Card.svelte';
import { ReadAloud } from '#lib/components/composites/read-aloud/index.ts';
import ShowcaseLayout from '#lib/components/composites/showcase-layout/ShowcaseLayout.svelte';
import Button from '#lib/components/primitives/button/Button.svelte';
import Progress from '#lib/components/primitives/progress/Progress.svelte';
import DataFlow from '#lib/components/showcases/read-aloud/DataFlow.svelte';
import { localizeHref } from '#lib/i18n/index.ts';
import { attachReadAloud } from '#lib/read-aloud/attach.ts';
import { scenarioOfPhase } from '#lib/showcases/read-aloud/data-flow.ts';
import { provisioningOpen } from '#lib/showcases/read-aloud/provisioning-release.ts';
import { RUNTIME_SOURCES, sourcePage } from '#lib/showcases/read-aloud/source-availability.ts';
import { openWorkerSynthesis } from '#lib/showcases/read-aloud/synthesis.ts';
import { createVoiceDemo, type DemoState } from '#lib/showcases/read-aloud/voice-demo.ts';
import { THORSTEN_CC0 } from '#lib/showcases/read-aloud/voice-manifest.ts';
import { getShowcaseCard } from '../showcases';

let { data } = $props();

const card = getShowcaseCard('/showcases/read-aloud');
const view = $derived(data.readAloud);
const copy = $derived(view.copy);
const voice = THORSTEN_CC0;

let root: HTMLElement | undefined = $state();
let demo = $state<DemoState>({
	phase: 'closed',
	stored: false,
	progress: null,
	failure: null,
	measures: {
		transfers: [],
		runtime: [],
		verifyMs: null,
		storageReadMs: null,
		runtimeMs: null,
		sessionMs: null,
		start: null,
		phonemizeMs: null,
		inferenceMs: null,
		audioSeconds: null,
		storageBytes: null,
		heapBytes: null,
	},
});
let open = $state(PROVISIONING_STAGE === 'public');
const controller = createVoiceDemo(
	voice,
	(next) => (demo = next),
	() => open,
	openWorkerSynthesis,
);

$effect(() => {
	open = provisioningOpen(PROVISIONING_STAGE, document.cookie);
});

$effect(() => {
	if (!root) return;
	const detach = attachReadAloud(root);
	return () => {
		detach();
		controller.close();
	};
});

const bytes = (value: number) =>
	new Intl.NumberFormat(data.locale, {
		style: 'unit',
		unit: value >= 1e6 ? 'megabyte' : 'kilobyte',
		maximumFractionDigits: 1,
	}).format(value >= 1e6 ? value / 1e6 : value / 1e3);
const ms = (value: number | null) =>
	value === null
		? '–'
		: new Intl.NumberFormat(data.locale, { style: 'unit', unit: 'millisecond', maximumFractionDigits: 0 }).format(
				value,
			);
const fill = (template: string, values: Record<string, string>) =>
	template.replace(/\{(\w+)\}/g, (match, name: string) => values[name] ?? match);

const now = $derived(scenarioOfPhase(demo.phase, demo.measures.start));
const offering = $derived(demo.phase !== 'closed');
const busy = $derived(demo.phase === 'checking' || demo.phase === 'downloading' || demo.phase === 'loading');
const progressText = $derived.by(() => {
	const progress = demo.progress;
	if (!progress) return '';
	const role = progress.role === 'model' ? copy.role_model : copy.role_config;
	return progress.total === null
		? fill(copy.status_downloading_unknown, { role, received: bytes(progress.received) })
		: fill(copy.status_downloading, { role, received: bytes(progress.received), total: bytes(progress.total) });
});
const status = $derived.by(() => {
	switch (demo.phase) {
		case 'declined':
			return copy.status_declined;
		case 'checking':
			return copy.status_checking;
		case 'downloading':
			return progressText;
		case 'loading':
			return copy.status_loading;
		case 'ready':
			return copy.status_ready;
		case 'speaking':
			return copy.status_speaking;
		case 'deleted':
			return copy.status_deleted;
		case 'failed':
			return demo.failure ? copy[`failure_${demo.failure.replaceAll('-', '_')}` as keyof typeof copy] : '';
		default:
			return '';
	}
});
const audioRatio = $derived(
	demo.measures.inferenceMs !== null && demo.measures.audioSeconds
		? new Intl.NumberFormat(data.locale, { maximumFractionDigits: 2 }).format(
				demo.measures.inferenceMs / 1000 / demo.measures.audioSeconds,
			)
		: '–',
);

async function openSetup() {
	const control = root?.querySelector<HTMLElement>('[data-read-aloud="voice-sample"]');
	if (!control) return;
	const { showVoiceAssistance } = await import('#lib/read-aloud/voice-assistance.ts');
	const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
	await showVoiceAssistance(
		control,
		synth
			? {
					synth,
					languagesOf: () => [voice.language],
					preview(chosen, text) {
						synth.cancel();
						const utterance = new SpeechSynthesisUtterance(text);
						utterance.voice = chosen;
						utterance.lang = chosen.lang;
						synth.speak(utterance);
					},
				}
			: undefined,
	);
}
</script>

<ShowcaseLayout {card}>
	<div class="page" bind:this={root}>
		<p class="lede">{copy.lede}</p>

		<section class="part" aria-labelledby="native-voice">
			<ReadAloud target={['voice-sample']} labels={view.readAloud}>
				<h2 id="native-voice">{copy.native_heading}</h2>
			</ReadAloud>
			<p>{copy.native_body}</p>
			<blockquote class="sample" id="voice-sample" lang="de">
				<p>{view.sample}</p>
			</blockquote>
			<p class="note" data-read-aloud-skip>{copy.sample_note}</p>
			{@html view.readingControls}
		</section>

		<section class="part" aria-labelledby="neural-voice">
			<h2 id="neural-voice">{copy.neural_heading}</h2>
			<p>{copy.neural_body}</p>

			{#if !offering}
				<div class="actions">
					<Button variant="outline" onclick={() => controller.open()} data-voice-offer-open>{copy.offer_open}</Button>
				</div>
			{:else}
				<Card>
					<div class="offer" data-voice-phase={demo.phase}>
						<h3>{copy.offer_heading}</h3>
						<dl class="facts">
							<dt>{copy.fact_voice_label}</dt>
							<dd>{copy.fact_voice}</dd>
							<dt>{copy.fact_source_label}</dt>
							<dd><a href={voice.repository} rel="noopener noreferrer external" target="_blank">{copy.fact_source}</a></dd>
							<dt>{copy.fact_license_label}</dt>
							<dd>{copy.fact_license}</dd>
							<dt>{copy.fact_runtime_source_label}</dt>
							<dd data-voice-runtime-source>
								{#each RUNTIME_SOURCES as source}
									<a href={sourcePage(source)} rel="noopener noreferrer external" target="_blank">{source.name} {source.commit.slice(0, 12)}</a>,
								{/each}
								<a href="/third-party-licenses.txt" data-sveltekit-reload>{copy.fact_runtime_notices}</a>
							</dd>
							<dt>{copy.fact_lineage_label}</dt>
							<dd>{copy.fact_lineage}</dd>
							<dt>{copy.fact_size_label}</dt>
							<dd>{copy.fact_size}</dd>
							<dt>{copy.fact_hosts_label}</dt>
							<dd>{copy.fact_hosts}</dd>
							<dt>{copy.fact_transfer_label}</dt>
							<dd>{copy.fact_transfer}</dd>
							<dt>{copy.fact_basis_label}</dt>
							<dd>{copy.fact_basis}</dd>
							<dt>{copy.fact_storage_label}</dt>
							<dd>{copy.fact_storage}</dd>
							<dt>{copy.fact_compute_label}</dt>
							<dd>{copy.fact_compute}</dd>
							<dt>{copy.fact_integrity_label}</dt>
							<dd>{copy.fact_integrity}</dd>
							<dt>{copy.fact_limits_label}</dt>
							<dd>{copy.fact_limits}</dd>
						</dl>

						{#if !open}
							<p class="notice" data-voice-unreleased>{copy.unreleased}</p>
						{/if}

						<div class="actions">
							{#if demo.phase === 'offer' || demo.phase === 'declined' || demo.phase === 'deleted' || (demo.phase === 'failed' && demo.failure !== 'unsupported')}
								<Button onclick={() => controller.provision()} disabled={!open} data-voice-download>
									{copy.download}
								</Button>
								{#if demo.phase !== 'declined'}
									<Button variant="outline" onclick={() => controller.decline()} data-voice-decline>{copy.decline}</Button>
								{/if}
							{:else if demo.phase === 'checking' || demo.phase === 'downloading'}
								<Button variant="outline" onclick={() => controller.cancel()} data-voice-cancel>{copy.cancel}</Button>
							{:else if demo.phase === 'ready'}
								<Button onclick={() => controller.speak(view.sample)} data-voice-speak>{copy.speak}</Button>
							{:else if demo.phase === 'speaking'}
								<Button variant="outline" onclick={() => controller.stop()} data-voice-stop>{copy.stop}</Button>
							{/if}
							{#if demo.stored && !busy}
								<Button variant="ghost" onclick={() => controller.remove()} data-voice-delete>{copy.delete}</Button>
							{/if}
							<Button variant="ghost" onclick={openSetup} data-voice-native-setup>{copy.native_setup}</Button>
						</div>

						{#if demo.phase === 'downloading'}
							<Progress
								value={demo.progress?.total ? demo.progress.received : undefined}
								max={demo.progress?.total ?? 100}
								label={progressText}
							/>
						{/if}
						<p class="status" aria-live="polite" data-voice-status data-voice-failure={demo.failure ?? undefined}>{status}</p>
					</div>
				</Card>
			{/if}
		</section>

		<section class="part" aria-labelledby="voice-flow">
			<h2 id="voice-flow">{copy.flow_heading}</h2>
			<p>{copy.flow_intro}</p>
			<DataFlow {copy} {now} />
		</section>

		<section class="part" aria-labelledby="voice-measures">
			<h2 id="voice-measures">{copy.measures_heading}</h2>
			<p class="note">{copy.measures_intro}</p>
			<dl class="facts measures" data-voice-measures>
				{#each demo.measures.transfers as transfer}
					<dt>{fill(copy.m_transfer, { host: transfer.host })}</dt>
					<dd>{bytes(transfer.bytes)} · {ms(transfer.ms)}</dd>
				{/each}
				{#if demo.measures.runtime.length > 0}
					<dt>{copy.m_runtime_assets}</dt>
					<dd data-voice-runtime-transferred={demo.measures.runtime.reduce((sum, file) => sum + file.transferredBytes, 0)}>
						{demo.measures.runtime
							.map((file) => `${file.name} ${file.transferredBytes > 0 ? bytes(file.transferredBytes) : copy.m_runtime_kept}`)
							.join(', ')}
					</dd>
				{/if}
				<dt>{copy.m_start}</dt>
				<dd>{demo.measures.start === 'cold' ? copy.m_start_cold : demo.measures.start === 'warm' ? copy.m_start_warm : '–'}</dd>
				<dt>{copy.m_verify}</dt>
				<dd>{ms(demo.measures.verifyMs)}</dd>
				<dt>{copy.m_storage_read}</dt>
				<dd>{ms(demo.measures.storageReadMs)}</dd>
				<dt>{copy.m_runtime_start}</dt>
				<dd>{ms(demo.measures.runtimeMs)}</dd>
				<dt>{copy.m_session}</dt>
				<dd>{ms(demo.measures.sessionMs)}</dd>
				<dt>{copy.m_phonemize}</dt>
				<dd>{ms(demo.measures.phonemizeMs)}</dd>
				<dt>{copy.m_inference}</dt>
				<dd>{ms(demo.measures.inferenceMs)}</dd>
				<dt>{copy.m_audio}</dt>
				<dd>{demo.measures.audioSeconds === null ? '–' : ms(demo.measures.audioSeconds * 1000)}</dd>
				<dt>{copy.m_rtf}</dt>
				<dd>{audioRatio}</dd>
				<dt>{copy.m_storage}</dt>
				<dd>{demo.measures.storageBytes === null ? '–' : bytes(demo.measures.storageBytes)}</dd>
				<dt>{copy.m_heap}</dt>
				<dd>{demo.measures.heapBytes === null ? '–' : bytes(demo.measures.heapBytes)}</dd>
			</dl>
		</section>

		<section class="part" aria-labelledby="voice-rights">
			<h2 id="voice-rights">{copy.rights_heading}</h2>
			<p>
				{copy.rights_body}
				<a href={localizeHref('/docs/blueprint/design/read-aloud-provisioned-voice')}>{copy.rights_heading}</a>
			</p>
		</section>
	</div>
</ShowcaseLayout>

<style>
	.page,
	.part,
	.offer {
		display: grid;
		gap: var(--spacing-4);
	}

	.page {
		gap: var(--spacing-8);
	}

	.lede,
	.note,
	.notice {
		color: var(--color-muted);
	}

	.sample {
		margin: 0;
		padding-inline-start: var(--spacing-4);
		border-inline-start: 3px solid var(--color-primary);
		font-size: var(--text-fluid-lg);
	}

	.facts {
		display: grid;
		grid-template-columns: minmax(8rem, max-content) 1fr;
		gap: var(--spacing-2) var(--spacing-4);
		margin: 0;
	}

	.facts dt {
		font-weight: 600;
	}

	.facts dd {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.facts a,
	.part a {
		color: var(--color-fg);
		text-decoration: underline;
	}

	@media (max-width: 40rem) {
		.facts {
			grid-template-columns: 1fr;
		}

		.facts dd {
			margin-block-end: var(--spacing-2);
		}
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
	}

	.status:empty {
		display: none;
	}
</style>
