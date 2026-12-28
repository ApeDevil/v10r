<script lang="ts">
import { loadLocalSession } from '#lib/components/desk/local/load-local-session.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { WorkspaceStatusMenu } from '#lib/components/workspace/index.ts';
import type { DeskMode } from '#lib/desk/desk-mode.ts';
import { getLocale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

interface Props {
	mode: DeskMode;
	guest: boolean;
	onchoose: (mode: DeskMode) => void;
}

let { mode, guest, onchoose }: Props = $props();
</script>

{#snippet choice(offered: DeskMode, label: string)}
	<Button
		size="sm"
		variant={mode === offered ? 'secondary' : 'ghost'}
		aria-pressed={mode === offered}
		onclick={() => mode !== offered && onchoose(offered)}
	>
		{label}
	</Button>
{/snippet}

<div class="desk-bar">
	<div class="desk-modes" role="group" aria-label={m.showcase_desk_mode()}>
		{@render choice('account', guest ? m.showcase_desk_mode_demo() : m.showcase_desk_mode_account())}
		{@render choice('local', m.showcase_desk_mode_local())}
	</div>
	<WorkspaceStatusMenu
		loadSession={loadLocalSession}
		locale={getLocale()}
		preferred={{ mode, guest, onchoose }}
		onopendesk={mode === 'local' ? undefined : () => onchoose('local')}
	/>
</div>

<style>
	.desk-modes,
	.desk-bar {
		display: flex;
		gap: var(--spacing-1);
	}

	.desk-bar {
		flex-wrap: wrap;
		justify-content: space-between;
		padding: var(--spacing-1) var(--spacing-4);
		border-bottom: 1px solid var(--color-border);
	}
</style>
