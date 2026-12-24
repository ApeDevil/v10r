<script lang="ts">
import { onDestroy, untrack } from 'svelte';
import { apiFetch } from '#lib/api.ts';
import type { MenuBarMenu } from '#lib/components/composites/menu-bar/types.ts';
import { fileIdOfPanel } from '#lib/components/desk/file-panel.ts';
import {
	findLeafWithPanel,
	getDeskBus,
	getDockContext,
	getPanelMenus,
	registerPanelContext,
	updatePanelContext,
} from '#lib/components/desk/index.ts';
import PanelEmptyState from '#lib/components/desk/PanelEmptyState.svelte';
import { readApiData } from '#lib/components/desk/read-api-data.ts';
import { Button, Spinner } from '#lib/components/primitives/index.ts';
import { isLocale, localizeHref } from '#lib/i18n/index.ts';
import type { PostStatus } from '#lib/types/db-enums.ts';
import { beforeNavigate } from '$app/navigation';
import MarkdownSource from './MarkdownSource.svelte';
import MetadataDrawer from './MetadataDrawer.svelte';
import PublishConfirmStrip from './PublishConfirmStrip.svelte';
import type { SaveState } from './types';

type EditorBuffer = Record<'title' | 'summary' | 'markdown' | 'locale', string>;

interface Props {
	panelId: string;
}

interface LoadedPost {
	post: { id: string; slug: string; status: PostStatus };
	latestRevision: {
		id: string;
		title: string;
		summary: string | null;
		markdown: string;
		locale: string;
		createdAt: string;
	} | null;
	tags: typeof tags;
	domain: typeof domain;
}

let { panelId }: Props = $props();

const bus = getDeskBus();
const dock = getDockContext();
const panelMenus = getPanelMenus();

// The post this editor instance shows ("editor-pst_abc123" or a suffixed second instance).
const documentId = $derived(panelId.startsWith('editor-') ? (fileIdOfPanel(panelId) ?? '') : '');

// Re-publish content when this editor tab becomes active (so preview follows)
const isActiveTab = $derived.by(() => {
	const leaf = findLeafWithPanel(dock.root, panelId);
	return leaf ? leaf.activeTab === panelId : false;
});

// Tracks only the tab becoming active (and the post loading): publishContent reads the
// draft, and tracking those reads would publish on every keystroke, past contentTimer's debounce.
$effect(() => {
	if (isActiveTab && postId) {
		untrack(publishContent);
	}
});

let loading = $state(false);
let error = $state('');
let postId = $state('');
let slug = $state('');
let status = $state<PostStatus>('draft');
let title = $state('');
let summary = $state('');
let markdown = $state('');
let locale = $state('en');
let tags = $state<
	{ id: string; slug: string; name: string; icon: string | null; color: number | null; glyph: string | null }[]
>([]);
let availableTags = $state<
	{ id: string; slug: string; name: string; icon: string | null; color: number | null; glyph: string | null }[]
>([]);
let domain = $state<{ id: string; slug: string; name: string; icon: string | null; color: number | null } | null>(null);
let availableDomains = $state<{ id: string; slug: string; name: string; icon: string | null; color: number | null }[]>(
	[],
);

let saveState = $state<SaveState>('saved');
let lastSavedAt = $state<Date | null>(null);
let showMetadata = $state(false);
let confirmingPublish = $state(false);
let confirmTimer: ReturnType<typeof setTimeout>;

$effect(() => {
	if (!postId) return;
	if (saveState === 'saved') dock.unsavedBuffers.delete(panelId);
	else dock.unsavedBuffers.set(panelId, { title, summary, markdown, locale });
});

$effect(() => {
	const indicator = saveState === 'saved' ? undefined : saveState === 'saving' ? 'saving' : 'unsaved';
	dock.updatePanel(panelId, { indicator });
});

let contentTimer: ReturnType<typeof setTimeout>;

$effect(() => {
	if (documentId) loadDocument(documentId);
});

async function loadDocument(id: string) {
	loading = true;
	error = '';
	try {
		const res = await apiFetch(`/api/blog/posts/${id}`);
		const data = await readApiData<LoadedPost>(res, 'Failed to load post');

		postId = data.post.id;
		slug = data.post.slug;
		status = data.post.status;

		if (data.latestRevision) {
			title = data.latestRevision.title;
			summary = data.latestRevision.summary ?? '';
			markdown = data.latestRevision.markdown;
			locale = data.latestRevision.locale;
			lastSavedAt = new Date(data.latestRevision.createdAt);
		} else {
			title = '';
			summary = '';
			markdown = '';
			lastSavedAt = null;
		}

		tags = data.tags ?? [];
		domain = data.domain ?? null;
		const buffer = dock.unsavedBuffers.get(panelId);
		if (buffer) ({ title, summary, markdown, locale } = buffer as EditorBuffer);
		saveState = buffer ? 'unsaved' : 'saved';

		bus.publish('editor:document', { documentId: postId, type: 'blog-post' });
		publishContent();

		fetchAvailableTags();
		fetchAvailableDomains();
	} catch (e) {
		error = e instanceof Error ? e.message : 'Failed to load';
	} finally {
		loading = false;
	}
}

async function fetchAvailableTags() {
	try {
		const res = await apiFetch('/api/blog/tags');
		if (res.ok) {
			const { data } = await res.json();
			availableTags = data.items;
		}
	} catch {
		// Non-critical
	}
}

async function fetchAvailableDomains() {
	try {
		const res = await apiFetch('/api/blog/domains');
		if (res.ok) {
			const { data } = await res.json();
			availableDomains = data.items;
		}
	} catch {
		// Non-critical
	}
}

async function handleDomainChange(domainId: string | null) {
	const prev = domain;
	domain = domainId ? (availableDomains.find((d) => d.id === domainId) ?? null) : null;
	try {
		const res = await apiFetch(`/api/blog/posts/${postId}/domain`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ domainId }),
		});
		if (!res.ok) throw new Error('Failed to save domain');
	} catch (e) {
		domain = prev;
		error = e instanceof Error ? e.message : 'Failed to save domain';
	}
}

function publishContent() {
	if (!isActiveTab) return;
	bus.publish('editor:content', {
		content: markdown,
		type: 'blog-post',
		metadata: { title, summary, slug, postId },
	});
}

function handleContentChange(value: string) {
	markdown = value;
	saveState = 'unsaved';

	schedulePublish();
}

/** Debounced publish to DeskBus for preview. */
function schedulePublish() {
	clearTimeout(contentTimer);
	contentTimer = setTimeout(publishContent, 300);
}

async function save() {
	if (!postId || saveState === 'saving') return;
	if (!title.trim()) {
		title = 'Untitled';
	}

	saveState = 'saving';
	try {
		const res = await apiFetch(`/api/blog/posts/${postId}/revisions`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ title, summary, markdown, locale }),
		});

		await readApiData(res, 'Failed to save');
		lastSavedAt = new Date();
		// Text typed while the request ran is not in it and stays unsaved.
		if (saveState === 'saving') saveState = 'saved';
	} catch (e) {
		saveState = 'unsaved';
		error = e instanceof Error ? e.message : 'Save failed';
	}
}

async function publish() {
	if (saveState === 'unsaved') {
		await save();
		// save() mutates saveState via $state — re-check after await
		if ((saveState as SaveState) !== 'saved') return;
	}

	try {
		const res = await apiFetch(`/api/blog/posts/${postId}/publish`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ locale }),
		});

		await readApiData(res, 'Failed to publish');
		status = 'published';
	} catch (e) {
		error = e instanceof Error ? e.message : 'Publish failed';
	}
}

function handleTagToggle(tagId: string) {
	const existing = tags.find((t) => t.id === tagId);
	if (existing) {
		tags = tags.filter((t) => t.id !== tagId);
	} else {
		const tag = availableTags.find((t) => t.id === tagId);
		if (tag) tags = [...tags, tag];
	}
	saveTagsDebounced();
}

let tagTimer: ReturnType<typeof setTimeout>;
function saveTagsDebounced() {
	const previousTags = [...tags];
	clearTimeout(tagTimer);
	tagTimer = setTimeout(async () => {
		try {
			const res = await apiFetch(`/api/blog/posts/${postId}/tags`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ tagIds: tags.map((t) => t.id) }),
			});
			if (!res.ok) throw new Error('Failed to save tags');
		} catch (e) {
			tags = previousTags;
			error = e instanceof Error ? e.message : 'Failed to save tags';
		}
	}, 500);
}

function startPublishConfirm() {
	confirmingPublish = true;
	clearTimeout(confirmTimer);
	confirmTimer = setTimeout(() => {
		confirmingPublish = false;
	}, 10000);
}

function handlePublishConfirm() {
	clearTimeout(confirmTimer);
	confirmingPublish = false;
	publish();
}

function cancelPublishConfirm() {
	clearTimeout(confirmTimer);
	confirmingPublish = false;
}

const unsubInsert = bus.subscribe('files:insert-image', (payload) => {
	if (!postId || !isActiveTab) return;
	const md = `![${payload.altText}](${payload.downloadUrl})`;
	markdown = markdown ? `${markdown}\n${md}\n` : `${md}\n`;
	saveState = 'unsaved';
	schedulePublish();
});

function openInNewTab(path: string) {
	window.open(isLocale(locale) ? localizeHref(path, { locale }) : localizeHref(path), '_blank', 'noopener');
}

const editorMenus = $derived<MenuBarMenu[]>([
	{
		label: 'File',
		items: [
			...(saveState !== 'saved' ? [{ label: 'Save', icon: 'i-lucide-save', shortcut: 'Ctrl+S', onSelect: save }] : []),
			...(postId
				? [
						{ type: 'separator' as const },
						{
							label: 'Export as Markdown',
							icon: 'i-lucide-download',
							shortcut: 'Ctrl+Shift+X',
							onSelect: async () => {
								if (!postId) return;
								try {
									const res = await apiFetch(`/api/blog/posts/${postId}/export`);
									if (!res.ok) throw new Error('Export failed');
									const blob = await res.blob();
									const url = URL.createObjectURL(blob);
									const a = document.createElement('a');
									a.href = url;
									a.download = `${slug}.md`;
									a.click();
									URL.revokeObjectURL(url);
								} catch (e) {
									error = e instanceof Error ? e.message : 'Export failed';
								}
							},
						},
					]
				: []),
		],
	},
	...(postId
		? [
				{
					label: 'Post',
					items: [
						{
							label: 'Metadata...',
							icon: 'i-lucide-settings',
							shortcut: 'Ctrl+,',
							onSelect: () => {
								showMetadata = !showMetadata;
							},
						},
						{ type: 'separator' as const },
						...(status !== 'published'
							? [{ label: 'Publish...', icon: 'i-lucide-globe', onSelect: startPublishConfirm }]
							: [{ label: 'Update...', icon: 'i-lucide-globe', onSelect: startPublishConfirm }]),
						// The step after publishing is seeing the page; before it, the draft's
						// server-rendered preview. A new tab — the desk stays where it is.
						...(status === 'published'
							? [
									{
										label: 'Open Published Page',
										icon: 'i-lucide-external-link',
										onSelect: () => openInNewTab(`/blog/${slug}`),
									},
								]
							: [
									{
										label: 'Open Draft Preview',
										icon: 'i-lucide-external-link',
										onSelect: () => openInNewTab(`/admin/content/posts/preview/${slug}/${locale}`),
									},
								]),
					],
				} satisfies MenuBarMenu,
			]
		: []),
]);

// svelte-ignore state_referenced_locally
$effect(() => {
	return panelMenus.register(panelId, { menuBar: editorMenus });
});

let contextTimer2: ReturnType<typeof setTimeout>;

function serializeEditorContext(): string {
	if (!postId) return 'Editor: no document open';
	const parts = [`# ${title || '(untitled)'}`, `slug: ${slug}`, `status: ${status}`];
	if (summary) parts.push(`summary: ${summary}`);
	if (markdown) parts.push('', markdown);
	return parts.join('\n');
}

/** Push the editor's current state to the registry — the debounce's target and the Send-time flush. */
function pushEditorContext() {
	clearTimeout(contextTimer2);
	const content = serializeEditorContext();
	updatePanelContext(panelId, {
		label: title || slug || 'Editor',
		content,
		tokenEstimate: Math.ceil(content.length / 4),
		contentType: 'code',
		dirty: saveState === 'unsaved',
	});
}

// svelte-ignore state_referenced_locally
$effect(() => {
	const content = untrack(serializeEditorContext);
	const cleanup = registerPanelContext({
		panelId,
		panelType: 'editor',
		label: untrack(() => title || slug || 'Editor'),
		content,
		tokenEstimate: Math.ceil(content.length / 4),
		updatedAt: Date.now(),
		contentType: 'code',
		refresh: pushEditorContext,
	});
	return () => {
		clearTimeout(contextTimer2);
		cleanup();
	};
});

$effect(() => {
	// Track reactive deps
	void markdown;
	void title;
	void summary;
	void postId;
	void saveState;
	clearTimeout(contextTimer2);
	contextTimer2 = setTimeout(pushEditorContext, 800);
});

beforeNavigate(({ cancel, type, shallow }) => {
	if (saveState === 'saved' || shallow) return;
	if (type === 'leave' || !confirm('Leave without saving this post?')) cancel();
});

onDestroy(() => {
	clearTimeout(contentTimer);
	clearTimeout(contextTimer2);
	clearTimeout(tagTimer);
	clearTimeout(confirmTimer);
	unsubInsert();
});
</script>

<div class="editor-panel">
	{#if loading}
		<div class="editor-center">
			<Spinner size="md" />
			<p class="loading-text">Loading document...</p>
		</div>
	{:else if !documentId}
		<PanelEmptyState
			icon="i-lucide-pen-line"
			title="No document open"
			description="Select a markdown file from Explorer"
		>
			<Button size="sm" variant="outline" class="gap-1.5" onclick={() => dock.ensurePanelType('explorer', 'Explorer', 'i-lucide-folder-tree')}>
				<span class="i-lucide-folder-tree"></span>
				Browse files
			</Button>
		</PanelEmptyState>
	{:else}
		{#if confirmingPublish}
			<PublishConfirmStrip
				postStatus={status}
				onconfirm={handlePublishConfirm}
				oncancel={cancelPublishConfirm}
			/>
		{/if}

		{#if error}
			<div class="editor-error" role="alert">
				<span>{error}</span>
				<button class="dismiss-btn" aria-label="Dismiss error" onclick={() => { error = ''; }}>
					<span class="i-lucide-x"></span>
				</button>
			</div>
		{/if}

		<MarkdownSource
			bind:value={markdown}
			oninput={handleContentChange}
		/>

		<MetadataDrawer
			bind:open={showMetadata}
			{title}
			{slug}
			{summary}
			{status}
			{domain}
			{availableDomains}
			{tags}
			{locale}
			{availableTags}
			ontitlechange={(v) => { title = v; saveState = 'unsaved'; schedulePublish(); }}
			onslugchange={(v) => { slug = v; schedulePublish(); }}
			onsummarychange={(v) => { summary = v; saveState = 'unsaved'; schedulePublish(); }}
			onlocalechange={(v) => { locale = v; }}
			ondomainchange={handleDomainChange}
			ontagstoggle={handleTagToggle}
		/>
	{/if}
</div>

<style>
	.editor-panel {
		display: flex;
		flex-direction: column;
		height: 100%;
		background: var(--desk-panel-bg, var(--color-bg));
	}

	.editor-center {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 12px;
	}

	.loading-text {
		font-size: 13px;
		color: var(--color-muted);
	}

	.editor-error {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 6px 12px;
		font-size: 12px;
		color: var(--color-error);
		background: var(--color-error-bg);
		border-bottom: 1px solid var(--color-border);
	}

	.dismiss-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 20px;
		height: 20px;
		border: none;
		background: transparent;
		color: var(--color-error);
		cursor: pointer;
		border-radius: var(--radius-sm);
	}

	.dismiss-btn:hover {
		background: color-mix(in srgb, var(--color-error) 10%, transparent);
	}

	@media (max-width: 767px) {
		/* 16px floor — below that iOS Safari auto-zooms on focus */
		.editor-panel :global(.source-textarea) {
			font-size: 16px;
			padding: 16px 10px;
		}

		.editor-error {
			flex-wrap: wrap;
		}

		.dismiss-btn {
			width: 44px;
			height: 44px;
		}

		.editor-panel :global(.publish-strip) {
			flex-wrap: wrap;
		}

		.editor-panel :global(.publish-strip button) {
			min-height: 44px;
		}
	}
</style>
