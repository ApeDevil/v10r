<script lang="ts">
import { Button } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

const signIn = localizeHref(`/auth/login?returnTo=${encodeURIComponent(localizeHref('/showcases/desk?open=bot'))}`);
</script>

<div class="flex flex-col gap-3 h-full min-h-0 p-3 overflow-auto" data-testid="guest-assistant">
	<ol class="guest-conversation" aria-label={m.showcase_desk_guest_assistant_sample()}>
		<li class="guest-turn guest-turn-reader">{m.showcase_desk_guest_assistant_question()}</li>
		<li class="guest-turn">{m.showcase_desk_guest_assistant_answer()}</li>
	</ol>
	<p class="text-fluid-sm text-muted">{m.showcase_desk_guest_assistant_note()}</p>
	<div>
		<Button href={signIn} size="sm">
			<span class="i-lucide-message-circle" aria-hidden="true"></span>
			{m.showcase_desk_guest_assistant_sign_in()}
		</Button>
	</div>
</div>

<style>
	.guest-conversation {
		display: grid;
		gap: var(--spacing-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.guest-turn {
		max-width: 85%;
		padding: var(--spacing-2) var(--spacing-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-control);
		background: var(--color-subtle);
	}
	.guest-turn-reader {
		justify-self: end;
		background: var(--color-primary-container);
		color: var(--color-on-primary-container);
	}
</style>
