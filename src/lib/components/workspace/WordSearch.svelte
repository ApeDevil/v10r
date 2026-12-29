<!--
@component
Finds the documents of a project that hold some words. It works on this device; the example service can be chosen only where
the person allowed that, and each run shows what would be sent and waits for a yes.
-->
<script lang="ts">
import { tick } from 'svelte';
import { FormField } from '#lib/components/composites/form-field/index.ts';
import { Button } from '#lib/components/primitives/button/index.ts';
import Input from '#lib/components/primitives/input/Input.svelte';
import { RadioGroup } from '#lib/components/primitives/radio-group/index.ts';
import { byteText } from '#lib/i18n/byte-text.ts';
import * as m from '#lib/paraglide/messages.js';
import { DocumentIndex } from '#lib/workspace/document-index.ts';
import { createWorkerIndexer } from '#lib/workspace/document-indexer.ts';
import type { ExampleService } from '#lib/workspace/example-service.ts';
import {
	consentTo,
	type ExecutionPolicy,
	type RemoteConsent,
	type RemoteDisclosure,
} from '#lib/workspace/execution-policy.ts';
import type { DocumentId, ProjectId } from '#lib/workspace/identity.ts';
import { INDEXING_LIMITS, indexProject, MAX_INDEX_WORDS } from '#lib/workspace/index-project.ts';
import { runRemotely, type SentDocument } from '#lib/workspace/remote-run.ts';
import type { WorkspaceStorage } from '#lib/workspace/storage.ts';
import ProjectSelect from './ProjectSelect.svelte';
import { amountText, RESOURCE_NAME } from './workspace-figures.ts';

interface Props {
	storage: WorkspaceStorage;
	policy: ExecutionPolicy;
	service: ExampleService;
	locale: string;
	onserviceused: () => void;
}

let { storage, policy, service, locale, onserviceused }: Props = $props();

type Found = { state: 'found'; paths: string[]; leftOut: number };
type Result = Found | { state: 'failed' | 'refused' | 'declined' | 'cancelled' };

const RESULT_TEXT: Record<Exclude<Result['state'], 'found'>, () => string> = {
	failed: m.workspace_controls_search_failed,
	refused: m.workspace_controls_search_refused,
	declined: m.workspace_controls_search_declined,
	cancelled: m.workspace_controls_search_cancelled,
};

let project = $state('');
let words = $state('');
let chosen = $state('local');
let running = $state.raw<AbortController | null>(null);
let result = $state.raw<Result | null>(null);
let question = $state.raw<{ disclosure: RemoteDisclosure; answer: (consent: RemoteConsent | null) => void } | null>(
	null,
);
let asked = $state<HTMLElement>();

const place = $derived(policy.remote === 'ask' ? chosen : 'local');

$effect(() => () => running?.abort());

async function pathsOf(found: readonly DocumentId[], of: ProjectId): Promise<string[] | null> {
	const opened = await storage.openProject(of);
	if (opened.status === 'refused') return null;
	const wanted = new Set(found);
	return opened.value.documents.filter(({ id }) => wanted.has(id)).map(({ path }) => path);
}

async function findHere(of: ProjectId, signal: AbortSignal): Promise<Result> {
	const indexer = createWorkerIndexer(MAX_INDEX_WORDS);
	try {
		const outcome = await indexProject({ storage, project: of, indexer, signal });
		if (outcome.status !== 'indexed') return { state: outcome.status === 'cancelled' ? 'cancelled' : 'failed' };
		const paths = await pathsOf(await indexer.search(words), of);
		return paths ? { state: 'found', paths, leftOut: outcome.leftOut.length } : { state: 'failed' };
	} finally {
		indexer.close();
	}
}

/** Reads what would be sent, up to the limits of the same job on this device. */
async function textsOf(
	of: ProjectId,
	signal: AbortSignal,
): Promise<{ documents: SentDocument[]; leftOut: number } | null> {
	const opened = await storage.openProject(of);
	if (opened.status === 'refused') return null;
	const documents: SentDocument[] = [];
	let characters = 0;
	for (const { id } of opened.value.documents) {
		signal.throwIfAborted();
		const read = await storage.readDocument({ project: of, document: id });
		if (read.status === 'refused') continue;
		characters += read.value.content.length;
		if (characters > INDEXING_LIMITS.documentBytes) break;
		documents.push({ id, text: read.value.content });
	}
	return { documents, leftOut: opened.value.documents.length - documents.length };
}

const askConsent = (disclosure: RemoteDisclosure) =>
	new Promise<RemoteConsent | null>((answer) => {
		question = { disclosure, answer };
		void tick().then(() => asked?.focus());
	});

async function findInService(of: ProjectId, signal: AbortSignal): Promise<Result> {
	const texts = await textsOf(of, signal);
	if (!texts) return { state: 'failed' };
	const { documents, leftOut } = texts;
	const expected = new Set(documents.map(({ id }) => id));
	const outcome = await runRemotely({
		job: 'index-documents',
		project: of,
		documents,
		service: service.remote,
		circumstances: async () => ({ policy, allowances: await service.usage(), online: true }),
		askConsent,
		readAnswer: (answer) => DocumentIndex.fromUntrusted(answer, expected, MAX_INDEX_WORDS),
		signal,
	});
	if (outcome.status !== 'finished') return { state: outcome.status };
	const paths = await pathsOf(outcome.value.search(words), of);
	return paths ? { state: 'found', paths, leftOut } : { state: 'failed' };
}

async function find(event: SubmitEvent) {
	event.preventDefault();
	if (running || !project || !words.trim()) return;
	const stop = new AbortController();
	const find = place === 'remote' ? findInService : findHere;
	running = stop;
	result = null;
	const answer = await find(project as ProjectId, stop.signal).catch(
		(): Result => ({ state: stop.signal.aborted ? 'cancelled' : 'failed' }),
	);
	question = null;
	running = null;
	result = answer;
	onserviceused();
}

function decide(agreed: boolean) {
	question?.answer(agreed ? consentTo(question.disclosure) : null);
	question = null;
}
</script>

<form onsubmit={find}>
	<ProjectSelect {storage} bind:value={project} label={m.workspace_local_project()} disabled={running !== null} />
	<FormField label={m.workspace_controls_search_words()} description={m.workspace_controls_search_text()}>
		{#snippet children({ fieldId, describedBy })}
			<Input id={fieldId} aria-describedby={describedBy} bind:value={words} autocomplete="off" maxlength={200} />
		{/snippet}
	</FormField>
	{#if policy.remote === 'ask'}
		<RadioGroup
			legend={m.workspace_controls_search_where()}
			bind:value={chosen}
			disabled={running !== null}
			options={[
				{ value: 'local', label: m.showcase_desk_mode_local() },
				{ value: 'remote', label: m.workspace_controls_example_service(), description: m.workspace_controls_service_text() },
			]}
		/>
	{/if}
	<div class="actions">
		<Button type="submit" size="sm" disabled={running !== null || !project || !words.trim()}>{m.workspace_controls_search_find()}</Button>
		{#if running}
			{@const stop = running}
			<Button type="button" size="sm" variant="outline" onclick={() => stop.abort()}>{m.workspace_backup_cancel()}</Button>
		{/if}
	</div>
</form>

{#if question}
	{@const { recipient, sends, estimates } = question.disclosure}
	<div class="question" bind:this={asked} tabindex="-1" role="group" aria-label={m.workspace_controls_consent_title()} data-testid="remote-consent">
		<strong>{m.workspace_controls_consent_title()}</strong>
		<p>{m.workspace_controls_consent_text({ recipient, documents: sends.documents.length, size: byteText(sends.bytes, locale) })}</p>
		<ul>
			{#each estimates as { resource, amount } (resource)}
				<li>{RESOURCE_NAME[resource]()}: {amountText(resource, amount, locale)} ({m.workspace_controls_example()})</li>
			{/each}
		</ul>
		<div class="actions">
			<Button size="sm" onclick={() => decide(true)}>{m.workspace_controls_consent_send()}</Button>
			<Button size="sm" variant="outline" onclick={() => decide(false)}>{m.workspace_controls_consent_keep()}</Button>
		</div>
	</div>
{/if}

<div role="status" data-testid="search-result">
	{#if running && !question}
		{m.workspace_controls_search_running()}
	{:else if result?.state === 'found'}
		<p>{m.workspace_controls_search_found({ count: result.paths.length })}</p>
		{#if result.leftOut > 0}<p>{m.workspace_controls_search_left_out({ count: result.leftOut })}</p>{/if}
		<ul class="names">{#each result.paths as path (path)}<li>{path}</li>{/each}</ul>
	{:else if result}
		{RESULT_TEXT[result.state]()}
	{/if}
</div>

<style>
	form,
	.question {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
	}

	.question {
		padding: var(--spacing-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
	}

	p,
	ul {
		margin: 0;
		padding: 0;
	}

	.names {
		max-height: 14rem;
		overflow: auto;
		overflow-wrap: anywhere;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
	}
</style>
