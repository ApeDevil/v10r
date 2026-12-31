<!--
@component
Sets up a portable workspace in a folder on this device: create one, open one or a folder of notes, or reconnect one.
It says where the only copy will be and what the browser's permission covers before the browser's own window opens.
-->
<script lang="ts">
import { tick } from 'svelte';
import { Alert } from '#lib/components/composites/alert/index.ts';
import { FormField } from '#lib/components/composites/form-field/index.ts';
import { Button } from '#lib/components/primitives/button/index.ts';
import { Dialog } from '#lib/components/primitives/dialog/index.ts';
import Input from '#lib/components/primitives/input/Input.svelte';
import { RadioGroup } from '#lib/components/primitives/radio-group/index.ts';
import { formatRelative } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import {
	canWorkInFolder,
	chooseFolder,
	createWorkspaceIn,
	createWorkspaceInside,
	type FolderAnswer,
	type FolderConnection,
	type FolderPreview,
	type FolderProblem,
	lookAtRemembered,
	openWorkspaceFolder,
	previewFolder,
	type RememberedState,
	reconnectWorkspace,
	useFolder,
} from '#lib/workspace/folder-connection.ts';
import { folderReplacement } from '#lib/workspace/folder-storage.ts';
import {
	forgetFolder,
	type RememberedFolder,
	rememberedFolders,
	rememberFolder,
} from '#lib/workspace/remembered-folders.ts';
import { FOLDER_PROBLEM_TEXT } from './folder-problem-text.ts';

interface Props {
	open: boolean;
	/** What the person already chose before this opened. */
	start?: 'start' | 'create' | 'open';
	locale: string;
	/** `created` is false where documents may already be there. */
	onconnected: (connection: FolderConnection, how: { created: boolean }) => void;
}

let { open = $bindable(), start = 'start', locale, onconnected }: Props = $props();

type Step =
	| { name: 'start' | 'create' | 'open' }
	| { name: 'exists'; folder: FileSystemDirectoryHandle }
	| ({ name: 'use'; folder: FileSystemDirectoryHandle } & FolderPreview);

const MAX_NAMES_SHOWN = 12;

let step = $state.raw<Step>({ name: 'start' });
let problem = $state<FolderProblem | null>(null);
let waiting = $state(false);
let reading = $state<{ done: number; total: number } | null>(null);
let place = $state('inside');
let workspaceName = $state('');
let remembered = $state.raw<{ entry: RememberedFolder; look: RememberedState }[]>([]);
let supported = $state(true);
let interruptedSavesDamage = $state(false);
let content = $state<HTMLElement>();
let problemText = $state<HTMLElement>();
/** Counts how often the dialog was opened: an answer that arrives after it was closed is dropped. */
let visit = 0;
/** Told once the dialog has given the focus back, so that the cursor can go where the person types next. */
let connected: (() => void) | null = null;

function closed() {
	connected?.();
	connected = null;
}

$effect(() => {
	if (!open) return;
	visit += 1;
	step = { name: start };
	problem = null;
	waiting = false;
	place = 'inside';
	workspaceName = m.workspace_local_first_name();
	supported = canWorkInFolder();
	interruptedSavesDamage = folderReplacement() === 'none';
	void readRemembered();
	return () => {
		visit += 1;
	};
});

async function readRemembered() {
	const found = await rememberedFolders();
	remembered = await Promise.all(
		found.map(async (entry) => ({ entry, look: await lookAtRemembered(entry.folder, entry.workspace) })),
	);
}

async function goTo(next: Step) {
	step = next;
	problem = null;
	await tick();
	content?.focus();
}

type Found = FolderAnswer | { status: 'usable'; folder: FileSystemDirectoryHandle; preview: FolderPreview };

async function settle(answer: Found, how: { created: boolean }) {
	if (answer.status === 'refused') {
		problem = answer.problem;
		await tick();
		problemText?.scrollIntoView({ block: 'nearest' });
		return;
	}
	if (answer.status === 'already-a-workspace') return goTo({ name: 'exists', folder: answer.folder });
	if (answer.status === 'usable') return goTo({ name: 'use', folder: answer.folder, ...answer.preview });
	connected = () => onconnected(answer, how);
	open = false;
}

/** A workspace is opened. Of any other folder the person first sees what would be added. */
async function openAny(folder: FileSystemDirectoryHandle): Promise<Found> {
	const answer = await openWorkspaceFolder(folder);
	if (answer.status !== 'refused' || answer.problem !== 'not-a-workspace') return answer;
	const preview = await previewFolder(folder);
	return preview.status === 'refused' ? preview : { status: 'usable', folder, preview };
}

/** `act` starts inside the click, because the browser opens its window only then. */
async function connect(act: (stillOpen: () => boolean) => Promise<Found>, how: { created: boolean }) {
	const current = visit;
	const stillOpen = () => current === visit;
	problem = null;
	waiting = true;
	reading = null;
	const answer = await act(stillOpen);
	if (!stillOpen()) return;
	waiting = false;
	await settle(answer, how);
}

const choose = (use: (folder: FileSystemDirectoryHandle) => Promise<Found>, created: boolean) =>
	connect(
		async (stillOpen) => {
			const chosen = await chooseFolder();
			if (chosen.status === 'refused') return chosen;
			return stillOpen() ? use(chosen.folder) : { status: 'refused', problem: 'cancelled' };
		},
		{ created },
	);

const reconnect = ({ folder, workspace }: RememberedFolder) =>
	connect(
		async () => {
			const answer = await reconnectWorkspace(folder, workspace);
			if (answer.status === 'connected') void rememberFolder(folder, workspace);
			return answer;
		},
		{ created: false },
	);

function create(event: SubmitEvent) {
	event.preventDefault();
	const name = workspaceName.trim();
	if (waiting || !name) return;
	const make = place === 'inside' ? createWorkspaceInside : createWorkspaceIn;
	void choose((folder) => make(folder, name), true);
}

async function forget({ workspace }: RememberedFolder) {
	await forgetFolder(workspace);
	await readRemembered();
	content?.focus();
}
</script>

{#snippet beforeChoosing()}
	<Alert variant="warning" title={m.workspace_setup_risk_title()}>
		<p>{m.workspace_setup_risk_text()}</p>
		{#if interruptedSavesDamage}<p>{m.workspace_setup_android_text()}</p>{/if}
	</Alert>
{/snippet}

<Dialog bind:open title={m.workspace_setup_title()} description={m.workspace_setup_intro()} class="max-w-xl" onclosed={closed}>
	<div class="steps" bind:this={content} tabindex="-1">
		{#if step.name === 'start'}
			{#if !supported}
				<Alert variant="info" title={m.workspace_setup_unsupported_title()} description={m.workspace_setup_unsupported_text()} />
			{:else}
				{#if remembered.length > 0}
					<section>
						<h3>{m.workspace_setup_remembered_heading()}</h3>
						<ul>
							{#each remembered as { entry, look } (entry.workspace)}
								<li>
									<span id="remembered-{entry.workspace}" class="remembered-folder">
										<strong>{look.state === 'known' ? look.name : entry.folder.name}</strong>
										{#if look.state === 'known' && look.projects.length > 0}
											<span class="note">{m.workspace_setup_projects({ names: look.projects.join(', ') })}</span>
										{/if}
										<span class="note">
											{look.state === 'gone'
												? m.workspace_setup_gone()
												: m.workspace_setup_remembered_when({ when: formatRelative(new Date(entry.connectedAt), locale) })}
										</span>
									</span>
									{#if look.state !== 'gone'}
										<Button size="sm" disabled={waiting} aria-describedby="remembered-{entry.workspace}" onclick={() => reconnect(entry)}>
											{m.workspace_setup_reconnect()}
										</Button>
									{/if}
									<Button size="sm" variant="outline" disabled={waiting} aria-describedby="remembered-{entry.workspace}" onclick={() => forget(entry)}>
										{m.workspace_setup_forget()}
									</Button>
								</li>
							{/each}
						</ul>
					</section>
				{/if}
				<div class="choices">
					<Button disabled={waiting} onclick={() => goTo({ name: 'create' })}>{m.workspace_setup_create()}</Button>
					<Button variant="outline" disabled={waiting} onclick={() => goTo({ name: 'open' })}>{m.workspace_setup_open()}</Button>
				</div>
			{/if}
		{:else if step.name === 'create'}
			<form class="steps" autocomplete="off" onsubmit={create}>
				<h3>{m.workspace_setup_create()}</h3>
				<FormField label={m.workspace_setup_name()} description={m.workspace_setup_name_text()}>
					{#snippet children({ fieldId, describedBy })}
						<Input id={fieldId} aria-describedby={describedBy} autocomplete="off" maxlength={80} disabled={waiting} bind:value={workspaceName} />
					{/snippet}
				</FormField>
				<RadioGroup
					legend={m.workspace_setup_place_legend()}
					bind:value={place}
					disabled={waiting}
					options={[
						{ value: 'inside', label: m.workspace_setup_place_inside(), description: m.workspace_setup_place_inside_text() },
						{ value: 'dedicated', label: m.workspace_setup_place_dedicated(), description: m.workspace_setup_place_dedicated_text() },
					]}
				/>
				<p class="note">{m.workspace_setup_place_hint()}</p>
				{@render beforeChoosing()}
				<div class="actions">
					<Button type="button" variant="outline" disabled={waiting} onclick={() => goTo({ name: 'start' })}>{m.workspace_setup_back()}</Button>
					<Button type="submit" disabled={waiting || !workspaceName.trim()}>{m.workspace_setup_choose()}</Button>
				</div>
			</form>
		{:else if step.name === 'open'}
			<h3>{m.workspace_setup_open()}</h3>
			<p>{m.workspace_setup_open_hint()}</p>
			<div class="actions">
				<Button variant="outline" disabled={waiting} onclick={() => goTo({ name: 'start' })}>{m.workspace_setup_back()}</Button>
				<Button disabled={waiting} onclick={() => choose(openAny, false)}>{m.workspace_setup_choose()}</Button>
			</div>
		{:else if step.name === 'use'}
			{@const { folder, documents, pictures, others } = step}
			<h3>{m.workspace_setup_use_title({ folder: folder.name })}</h3>
			<p>{m.workspace_setup_use_text()}</p>
			<div>
				<p>{m.workspace_setup_use_documents({ count: documents.length })}</p>
				<ul class="names">
					{#each documents.slice(0, MAX_NAMES_SHOWN) as path (path)}<li>{path}</li>{/each}
					{#if documents.length > MAX_NAMES_SHOWN}
						<li class="note">{m.workspace_setup_use_more({ count: documents.length - MAX_NAMES_SHOWN })}</li>
					{/if}
				</ul>
				{#if pictures.length > 0}<p>{m.workspace_setup_use_pictures({ count: pictures.length })}</p>{/if}
				{#if others > 0}<p class="note">{m.workspace_setup_use_others({ count: others })}</p>{/if}
				<p class="note">{m.workspace_setup_use_hidden()}</p>
			</div>
			{@render beforeChoosing()}
			<div class="actions">
				<Button variant="outline" disabled={waiting} onclick={() => goTo({ name: 'open' })}>{m.workspace_setup_back()}</Button>
				<Button disabled={waiting} onclick={() => connect(() => useFolder(folder, folder.name, (done, total) => (reading = { done, total })), { created: false })}>{m.workspace_setup_use()}</Button>
			</div>
		{:else if step.name === 'exists'}
			{@const { folder } = step}
			<h3>{m.workspace_setup_exists_title()}</h3>
			<p>{m.workspace_setup_exists_text({ folder: folder.name })}</p>
			<div class="actions">
				<Button variant="outline" disabled={waiting} onclick={() => goTo({ name: 'create' })}>{m.workspace_setup_back()}</Button>
				<Button disabled={waiting} onclick={() => connect(() => openWorkspaceFolder(folder), { created: false })}>
					{m.workspace_setup_exists_open()}
				</Button>
			</div>
		{/if}

		{#if problem}<div bind:this={problemText}><Alert variant="error" description={FOLDER_PROBLEM_TEXT[problem]()} /></div>{/if}
		<p class="note" role="status">{!waiting ? '' : reading ? m.workspace_setup_use_reading(reading) : m.workspace_setup_waiting()}</p>
	</div>
</Dialog>

<style>
	.steps {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
		font-size: var(--text-fluid-sm);
		color: var(--color-body);
	}

	.steps:focus {
		outline: none;
	}

	h3 {
		margin: 0;
		font-size: var(--text-fluid-base);
		font-weight: 600;
		color: var(--color-fg);
	}

	p,
	ul {
		margin: 0;
		padding: 0;
	}

	.note {
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}

	.names li {
		display: list-item;
		padding: 0;
		margin-inline-start: 1.2em;
		overflow-wrap: anywhere;
		list-style: disc;
	}

	li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
		padding: var(--spacing-2) 0;
	}

	.remembered-folder {
		display: flex;
		flex: 1 1 12rem;
		flex-direction: column;
		overflow-wrap: anywhere;
	}

	.choices,
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-3);
	}

	.actions {
		justify-content: flex-end;
	}
</style>
