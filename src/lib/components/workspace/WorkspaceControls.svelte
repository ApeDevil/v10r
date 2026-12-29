<!--
@component
What a person can see and change about their workspaces, wherever a page shows it: which are connected, whether work is saved
and backed up, how much space it takes, what a cloud would include, and where work may run. It needs no account.
-->
<script lang="ts">
import type { Snippet } from 'svelte';
import { suspendTelemetry } from '#lib/analytics/telemetry.ts';
import { Alert } from '#lib/components/composites/alert/index.ts';
import Badge from '#lib/components/primitives/badge/Badge.svelte';
import { Button } from '#lib/components/primitives/button/index.ts';
import { RadioGroup } from '#lib/components/primitives/radio-group/index.ts';
import type { DeskMode } from '#lib/desk/desk-mode.ts';
import { formatDate, formatRelative } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { type ExampleService, exampleService } from '#lib/workspace/example-service.ts';
import { preferExecutionPolicy, preferredExecutionPolicy } from '#lib/workspace/execution-preference.ts';
import {
	canWorkInFolder,
	type FolderConnection,
	type FolderProblem,
	reconnectWorkspace,
} from '#lib/workspace/folder-connection.ts';
import {
	forgetFolder,
	type RememberedFolder,
	rememberedFolders,
	rememberFolder,
} from '#lib/workspace/remembered-folders.ts';
import type { ResourceUsage } from '#lib/workspace/resource-account.ts';
import { createTabWorkspace } from '#lib/workspace/tab-workspace.ts';
import type { WorkspaceSession } from '#lib/workspace/workspace-session.ts';
import { FOLDER_PROBLEM_TEXT } from './folder-problem-text.ts';
import ProjectTransfer from './ProjectTransfer.svelte';
import WordSearch from './WordSearch.svelte';
import WorkspaceAllowances from './WorkspaceAllowances.svelte';
import WorkspaceBackupDialog from './WorkspaceBackupDialog.svelte';
import WorkspaceLeaveQuestion from './WorkspaceLeaveQuestion.svelte';
import WorkspaceSetupDialog from './WorkspaceSetupDialog.svelte';
import WorkspaceTabNotice from './WorkspaceTabNotice.svelte';
import WorkspaceUsage from './WorkspaceUsage.svelte';

interface Props {
	session: WorkspaceSession;
	locale: string;
	/** Which Desk this browser opens. Left out where only the one on this device is there. */
	preferred?: { mode: DeskMode; guest: boolean; onchoose: (mode: DeskMode) => void };
	/** Leads to the open workspace. Left out where it is on the screen already. */
	onopendesk?: () => void;
}

let { session, locale, preferred, onopendesk }: Props = $props();

const folders = canWorkInFolder();
let remembered = $state.raw<RememberedFolder[]>([]);
let service = $state.raw<ExampleService | null>(null);
let usage = $state.raw<ResourceUsage[]>([]);
let policy = $state.raw(preferredExecutionPolicy());
let problem = $state<FolderProblem | null>(null);
let setupOpen = $state(false);
let backupOpen = $state(false);
let copying = $state(false);
let content = $state<HTMLElement>();
let question = $state<{ ask: (next: () => void) => Promise<void> }>();

const place = $derived(session.place);
const storage = $derived(place?.kind === 'tab' ? place.tab.storage : (place?.storage ?? null));
const placeName = $derived(session.connection?.folder.name ?? m.workspace_backup_tab_title());
const others = $derived(remembered.filter(({ workspace }) => workspace !== session.connection?.workspace));

$effect(() => suspendTelemetry());
$effect(() => {
	void readRemembered();
	void exampleService().then((opened) => {
		service = opened;
		void readUsage();
	});
});

async function readRemembered() {
	remembered = await rememberedFolders();
}

async function readUsage() {
	usage = (await service?.usage()) ?? [];
}

/** The control that was used is often gone afterwards, so the keyboard goes on from the top of this panel. */
function settle() {
	content?.focus();
	void readRemembered();
}

function connect(connection: FolderConnection) {
	const go = () => void session.connect(connection).then(settle);
	if (connection.workspace === session.connection?.workspace) go();
	else void question?.ask(go);
}

/** Runs directly in the click, because the browser may ask. */
async function reconnect({ folder, workspace }: RememberedFolder) {
	problem = null;
	const answer = await reconnectWorkspace(folder, workspace);
	if (answer.status === 'refused') problem = answer.problem;
	if (answer.status !== 'connected') return;
	await rememberFolder(folder, workspace);
	connect(answer);
}

async function forget({ workspace }: RememberedFolder) {
	await forgetFolder(workspace);
	settle();
}

const disconnect = () =>
	question?.ask(() => {
		session.disconnect();
		settle();
	});

/** A backup reads what is stored, so typed text is stored first. */
async function openBackups() {
	await session.saveAll();
	backupOpen = true;
}

function showOverview() {
	copying = false;
	content?.focus();
}

const dated = (at: number) => formatDate(new Date(at), locale, { dateStyle: 'medium', timeStyle: 'short' });
</script>

{#snippet section(heading: string, body: Snippet)}
	<section>
		<h3>{heading}</h3>
		{@render body()}
	</section>
{/snippet}

{#snippet workspaces()}
	{#if place}
		<p>
			<strong>{session.connection ? m.workspace_local_working_in({ folder: placeName }) : placeName}</strong>
			<Badge variant="success">{m.workspace_controls_open_now()}</Badge>
		</p>
		<div class="actions">
			{#if onopendesk}<Button size="sm" onclick={onopendesk}>{m.workspace_controls_open_desk()}</Button>{/if}
			<Button size="sm" variant="outline" onclick={disconnect}>
				{session.connection ? m.workspace_local_disconnect() : m.workspace_local_end_tab()}
			</Button>
		</div>
	{:else}
		<p>{m.workspace_controls_none_open()}</p>
	{/if}
	{#if others.length > 0}
		<h4>{m.workspace_setup_remembered_heading()}</h4>
		<ul>
			{#each others as entry (entry.workspace)}
				<li>
					<span id="known-{entry.workspace}" class="folder">
						<strong>{entry.folder.name}</strong>
						<span class="note">{m.workspace_setup_remembered_when({ when: formatRelative(new Date(entry.connectedAt), locale) })}</span>
					</span>
					<Button size="sm" variant="outline" aria-describedby="known-{entry.workspace}" onclick={() => reconnect(entry)}>
						{place ? m.workspace_controls_switch() : m.workspace_setup_reconnect()}
					</Button>
					<Button size="sm" variant="ghost" aria-describedby="known-{entry.workspace}" onclick={() => forget(entry)}>{m.workspace_setup_forget()}</Button>
				</li>
			{/each}
		</ul>
	{/if}
	{#if problem}<Alert variant="error" description={FOLDER_PROBLEM_TEXT[problem]()} />{/if}
	<div class="actions">
		{#if folders}
			<Button size="sm" variant="outline" onclick={() => (setupOpen = true)}>{m.workspace_controls_connect()}</Button>
		{:else}
			<p>{m.workspace_setup_unsupported_title()}. {m.workspace_setup_unsupported_text()}</p>
		{/if}
		{#if !place}
			<Button size="sm" variant="outline" onclick={() => void session.openTab(createTabWorkspace()).then(settle)}>{m.workspace_local_start_in_tab()}</Button>
		{/if}
	</div>
	<p class="note">{m.workspace_controls_this_browser()}</p>
{/snippet}

{#snippet saved()}
	{#if session.unsaved.length > 0}<p>{m.workspace_local_unsaved({ count: session.unsaved.length })}</p>{/if}
	{#if session.accessLost}
		<Alert variant="error" description={m.workspace_local_access_lost()} />
		<Button size="sm" onclick={() => session.reconnect()}>{m.workspace_setup_reconnect()}</Button>
	{/if}
	{#if place?.kind === 'tab'}
		<WorkspaceTabNotice tab={place.tab} onsave={openBackups} />
	{:else if place}
		{#if session.unsaved.length === 0 && !session.accessLost}<p>{m.workspace_controls_all_saved({ folder: placeName })}</p>{/if}
		<p>
			{#if !session.lastBackup}
				{m.workspace_controls_no_backup()}
			{:else if session.lastBackup.complete}
				{m.workspace_controls_last_backup({ date: dated(session.lastBackup.at) })}
			{:else}
				{m.workspace_controls_partial_backup({ date: dated(session.lastBackup.at) })}
			{/if}
		</p>
		<p class="note">{m.workspace_setup_risk_text()}</p>
	{:else}
		<p>{m.workspace_controls_nothing_to_save()}</p>
	{/if}
	<div class="actions">
		<Button size="sm" variant="outline" onclick={openBackups}>
			{place ? m.workspace_controls_backup() : m.workspace_backup_open_heading()}
		</Button>
		{#if place && service}
			<Button size="sm" variant="outline" onclick={() => (copying = true)}>{m.workspace_controls_transfer_heading()}</Button>
		{/if}
	</div>
{/snippet}

{#snippet space()}
	{#if storage}<WorkspaceUsage {storage} {locale} />{:else}<p>{m.workspace_controls_none_open()}</p>{/if}
	<p class="note">{m.workspace_controls_account_not_measured()}</p>
{/snippet}

{#snippet allowances()}
	<p>{m.workspace_controls_allowances_text()}</p>
	<WorkspaceAllowances {usage} {locale} />
{/snippet}

{#snippet computation()}
	<RadioGroup
		aria-label={m.workspace_controls_computation_heading()}
		bind:value={() => policy.remote, (remote) => (policy = preferExecutionPolicy({ remote: remote === 'ask' ? 'ask' : 'never' }))}
		options={[
			{ value: 'never', label: m.workspace_controls_computation_never(), description: m.workspace_controls_computation_never_text() },
			{ value: 'ask', label: m.workspace_controls_computation_ask(), description: m.workspace_controls_computation_ask_text() },
		]}
	/>
	<p class="note">{m.workspace_controls_computation_ai()}</p>
	{#if storage && service}
		<h4>{m.workspace_controls_search_heading()}</h4>
		{#key storage}<WordSearch {storage} {policy} {service} {locale} onserviceused={readUsage} />{/key}
	{/if}
{/snippet}

<div class="controls" bind:this={content} tabindex="-1" data-testid="workspace-controls">
	{#if copying && storage && service}
		<ProjectTransfer
			{session}
			here={{ name: placeName, storage }}
			{service}
			{locale}
			onservicechanged={readUsage}
			onswitch={(connection) => {
				copying = false;
				connect(connection);
			}}
			onback={showOverview}
		/>
	{:else}
		{@render section(m.workspace_controls_workspaces_heading(), workspaces)}
		{#if preferred}
			{@const { mode, guest, onchoose } = preferred}
			<RadioGroup
				legend={m.workspace_controls_mode()}
				bind:value={() => mode, (next) => onchoose(next === 'local' ? 'local' : 'account')}
				options={[
					{ value: 'account', label: guest ? m.showcase_desk_mode_demo() : m.showcase_desk_mode_account(), description: guest ? m.workspace_controls_mode_demo_text() : m.workspace_controls_mode_account_text() },
					{ value: 'local', label: m.showcase_desk_mode_local(), description: m.workspace_setup_intro() },
				]}
			/>
		{/if}
		{@render section(m.workspace_controls_saved_heading(), saved)}
		{@render section(m.workspace_controls_space_heading(), space)}
		{@render section(m.workspace_controls_allowances_heading(), allowances)}
		{@render section(m.workspace_controls_computation_heading(), computation)}
	{/if}
</div>

<WorkspaceSetupDialog bind:open={setupOpen} {locale} onconnected={connect} />
<WorkspaceBackupDialog
	bind:open={backupOpen}
	{locale}
	{place}
	onopenedintab={(tab) => void session.openTab(tab)}
	onprojectadded={() => void session.refresh()}
	onbackedup={(backup) => session.noteBackup(backup)}
/>
<WorkspaceLeaveQuestion bind:this={question} {session} />

<style>
	.controls {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-6);
		font-size: var(--text-fluid-sm);
		color: var(--color-body);
	}

	.controls:focus {
		outline: none;
	}

	section {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--spacing-3);
	}

	section > :global(*) {
		max-width: 100%;
	}

	section > :global(form),
	section > :global(ul),
	section > :global([role='alert']) {
		align-self: stretch;
	}

	h3,
	h4 {
		margin: 0;
		font-weight: 600;
		color: var(--color-fg);
	}

	h3 {
		font-size: var(--text-fluid-base);
	}

	h4 {
		font-size: var(--text-fluid-sm);
	}

	p,
	ul {
		margin: 0;
		padding: 0;
		overflow-wrap: anywhere;
	}

	.note {
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}

	li,
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
	}

	li {
		padding: var(--spacing-1) 0;
	}

	.folder {
		display: flex;
		flex: 1 1 12rem;
		flex-direction: column;
		overflow-wrap: anywhere;
	}
</style>
