<!--
@component
Sets up a portable workspace in a folder on this device: create one, open one, or reconnect a remembered one.
It says where the only copy will be and what the browser's permission covers before the browser's own window opens.
-->
<script lang="ts">
import { tick } from 'svelte';
import { Alert } from '#lib/components/composites/alert/index.ts';
import { Button } from '#lib/components/primitives/button/index.ts';
import Checkbox from '#lib/components/primitives/checkbox/Checkbox.svelte';
import { Dialog } from '#lib/components/primitives/dialog/index.ts';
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
	type FolderProblem,
	openWorkspaceFolder,
	reconnectWorkspace,
	WORKSPACE_FOLDER_NAME,
} from '#lib/workspace/folder-connection.ts';
import { folderReplacement } from '#lib/workspace/folder-storage.ts';
import {
	forgetFolder,
	type RememberedFolder,
	rememberedFolders,
	rememberFolder,
} from '#lib/workspace/remembered-folders.ts';

interface Props {
	open: boolean;
	locale: string;
	onconnected: (connection: FolderConnection) => void;
}

let { open = $bindable(), locale, onconnected }: Props = $props();

type Step =
	| { name: 'start' | 'create' | 'open' }
	| { name: 'exists'; folder: FileSystemDirectoryHandle }
	| { name: 'connected'; folderName: string; created: boolean; rememberFailed: boolean };

const PROBLEM_TEXT: Record<FolderProblem, () => string> = {
	cancelled: m.workspace_setup_problem_cancelled,
	denied: m.workspace_setup_problem_denied,
	missing: m.workspace_setup_problem_missing,
	'not-empty': m.workspace_setup_problem_not_empty,
	'not-a-workspace': m.workspace_setup_problem_not_a_workspace,
	'different-workspace': m.workspace_setup_problem_different_workspace,
	damaged: m.workspace_setup_problem_damaged,
	'newer-format': m.workspace_setup_problem_newer_format,
	'no-space': m.workspace_setup_problem_no_space,
	'not-writable': m.workspace_setup_problem_not_writable,
	failed: m.workspace_setup_problem_failed,
};

const folderText = { folder: WORKSPACE_FOLDER_NAME };

let step = $state.raw<Step>({ name: 'start' });
let problem = $state<FolderProblem | null>(null);
let waiting = $state(false);
let place = $state('inside');
let remember = $state(false);
let remembered = $state.raw<RememberedFolder[]>([]);
let supported = $state(true);
let interruptedSavesDamage = $state(false);
let content = $state<HTMLElement>();
let problemText = $state<HTMLElement>();
/** Counts how often the dialog was opened: an answer that arrives after it was closed is dropped. */
let visit = 0;

$effect(() => {
	if (!open) return;
	visit += 1;
	step = { name: 'start' };
	problem = null;
	waiting = false;
	place = 'inside';
	remember = false;
	supported = canWorkInFolder();
	interruptedSavesDamage = folderReplacement() === 'none';
	void readRemembered();
	return () => {
		visit += 1;
	};
});

async function readRemembered() {
	remembered = await rememberedFolders();
}

async function goTo(next: Step) {
	step = next;
	problem = null;
	await tick();
	content?.focus();
}

async function settle(answer: FolderAnswer, { created, keep }: { created: boolean; keep: boolean }) {
	if (answer.status === 'refused') {
		problem = answer.problem;
		await tick();
		problemText?.scrollIntoView({ block: 'nearest' });
		return;
	}
	if (answer.status === 'already-a-workspace') return goTo({ name: 'exists', folder: answer.folder });
	const kept = !keep || (await rememberFolder(answer.folder, answer.workspace));
	await goTo({ name: 'connected', folderName: answer.folder.name, created, rememberFailed: !kept });
	onconnected(answer);
}

/** `act` starts inside the click, because the browser opens its window only then. */
async function connect(
	act: (stillOpen: () => boolean) => Promise<FolderAnswer>,
	how: { created: boolean; keep: boolean },
) {
	const current = visit;
	const stillOpen = () => current === visit;
	problem = null;
	waiting = true;
	const answer = await act(stillOpen);
	if (!stillOpen()) return;
	waiting = false;
	await settle(answer, how);
}

const choose = (use: (folder: FileSystemDirectoryHandle) => Promise<FolderAnswer>, created: boolean) =>
	connect(
		async (stillOpen) => {
			const chosen = await chooseFolder();
			if (chosen.status === 'refused') return chosen;
			return stillOpen() ? use(chosen.folder) : { status: 'refused', problem: 'cancelled' };
		},
		{ created, keep: remember },
	);

const reconnect = ({ folder, workspace }: RememberedFolder) =>
	connect(() => reconnectWorkspace(folder, workspace), { created: false, keep: true });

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

{#snippet rememberChoice()}
	<div>
		<Checkbox bind:checked={remember} label={m.workspace_setup_remember()} />
		<p class="note">{m.workspace_setup_remember_text()}</p>
	</div>
{/snippet}

{#snippet actions(onchoose: () => void)}
	<div class="actions">
		<Button variant="outline" disabled={waiting} onclick={() => goTo({ name: 'start' })}>{m.workspace_setup_back()}</Button>
		<Button disabled={waiting} onclick={onchoose}>{m.workspace_setup_choose()}</Button>
	</div>
{/snippet}

<Dialog bind:open title={m.workspace_setup_title()} description={m.workspace_setup_intro()} class="max-w-xl">
	<div class="steps" bind:this={content} tabindex="-1">
		{#if step.name === 'start'}
			{#if !supported}
				<Alert variant="info" title={m.workspace_setup_unsupported_title()} description={m.workspace_setup_unsupported_text()} />
			{:else}
				{#if remembered.length > 0}
					<section>
						<h3>{m.workspace_setup_remembered_heading()}</h3>
						<ul>
							{#each remembered as entry (entry.workspace)}
								<li>
									<span id="remembered-{entry.workspace}" class="remembered-folder">
										<strong>{entry.folder.name}</strong>
										<span class="note">
											{m.workspace_setup_remembered_when({ when: formatRelative(new Date(entry.connectedAt), locale) })}
										</span>
									</span>
									<Button size="sm" disabled={waiting} aria-describedby="remembered-{entry.workspace}" onclick={() => reconnect(entry)}>
										{m.workspace_setup_reconnect()}
									</Button>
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
			<h3>{m.workspace_setup_create()}</h3>
			{@render beforeChoosing()}
			<RadioGroup
				legend={m.workspace_setup_place_legend()}
				bind:value={place}
				disabled={waiting}
				options={[
					{ value: 'inside', label: m.workspace_setup_place_inside(), description: m.workspace_setup_place_inside_text(folderText) },
					{ value: 'dedicated', label: m.workspace_setup_place_dedicated(), description: m.workspace_setup_place_dedicated_text() },
				]}
			/>
			<p class="note">{m.workspace_setup_place_hint()}</p>
			{@render rememberChoice()}
			{@render actions(() => choose(place === 'inside' ? createWorkspaceInside : createWorkspaceIn, true))}
		{:else if step.name === 'open'}
			<h3>{m.workspace_setup_open()}</h3>
			<p>{m.workspace_setup_open_hint(folderText)}</p>
			{@render beforeChoosing()}
			{@render rememberChoice()}
			{@render actions(() => choose(openWorkspaceFolder, false))}
		{:else if step.name === 'exists'}
			{@const { folder } = step}
			<h3>{m.workspace_setup_exists_title()}</h3>
			<p>{m.workspace_setup_exists_text({ folder: folder.name })}</p>
			<div class="actions">
				<Button variant="outline" disabled={waiting} onclick={() => goTo({ name: 'create' })}>{m.workspace_setup_back()}</Button>
				<Button disabled={waiting} onclick={() => connect(() => openWorkspaceFolder(folder), { created: false, keep: remember })}>
					{m.workspace_setup_exists_open()}
				</Button>
			</div>
		{:else if step.name === 'connected'}
			<Alert
				variant="success"
				title={m.workspace_setup_connected_title({ folder: step.folderName })}
				description={step.created ? m.workspace_setup_connected_created() : m.workspace_setup_connected_opened()}
			/>
			{#if step.rememberFailed}<p>{m.workspace_setup_not_remembered()}</p>{/if}
			<div class="actions"><Button onclick={() => (open = false)}>{m.workspace_setup_done()}</Button></div>
		{/if}

		{#if problem}<div bind:this={problemText}><Alert variant="error" description={PROBLEM_TEXT[problem]()} /></div>{/if}
		<p class="note" role="status">{waiting ? m.workspace_setup_waiting() : ''}</p>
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
