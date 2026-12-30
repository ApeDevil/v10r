<script lang="ts">
import { Button } from '#lib/components/primitives/button/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getToast } from '#lib/state/toast.svelte.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import { usedTribeFetch } from '../tribe-fetch.ts';

interface Props {
	seed: TribeSeed;
	isFollowing: boolean;
	canFollow?: boolean;
	seedTitle?: string;
	onchanged?: () => Promise<void>;
}

let { seed, isFollowing, canFollow = true, seedTitle, onchanged }: Props = $props();
const tribeFetch = usedTribeFetch();

const toast = getToast();
let following = $derived(isFollowing);
let isSaving = $state(false);

const label = $derived(following ? m.tribe_follow_stop() : m.tribe_follow_start());
const name = $derived.by(() => {
	if (!seedTitle) return undefined;
	return following ? m.tribe_follow_stop_named({ title: seedTitle }) : m.tribe_follow_start_named({ title: seedTitle });
});

async function save(wanted: boolean): Promise<boolean> {
	try {
		const answer = await tribeFetch('/api/tribe/follow', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ seed, isFollowing: wanted }),
		});
		return answer.ok;
	} catch {
		return false;
	}
}

async function toggle() {
	if (isSaving) return;
	isSaving = true;
	const wanted = !following;
	if (await save(wanted)) {
		following = wanted;
		await onchanged?.();
	} else {
		toast.error(m.tribe_follow_failed());
	}
	isSaving = false;
}
</script>

<Button
	variant="outline"
	size="sm"
	icon={following ? 'i-lucide-bell-off' : 'i-lucide-bell'}
	aria-label={name}
	aria-busy={isSaving}
	disabled={!following && !canFollow}
	onclick={toggle}
>
	{label}
</Button>
