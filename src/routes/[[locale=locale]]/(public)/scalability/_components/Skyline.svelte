<script lang="ts">
interface Profile {
	id: string;
	name: string;
	current: boolean;
	parts: number;
	standing: number;
}

let {
	profiles,
	words,
}: {
	profiles: Profile[];
	words: { aria: string; parts: string; standing: string; here: string };
} = $props();
</script>

<div class="skyline">
	<ol aria-label={words.aria}>
		{#each profiles as profile (profile.id)}
			<li data-current={profile.current ? 'true' : undefined}>
				<a href="#profile-{profile.id}">
					<span class="skyline-bar" aria-hidden="true" style="--parts: {profile.parts}; --standing: {profile.standing}"
						><i></i><i></i></span
					>
					<span class="skyline-name">{profile.name}</span>
					<span class="sr-only"
						>{profile.parts} {words.parts}, {profile.standing} {words.standing}</span
					>
				</a>
			</li>
		{/each}
	</ol>
	<p class="lead-note" aria-hidden="true">
		<i></i>{words.parts} <i data-key="standing"></i>{words.standing} <i data-key="here"></i>{words.here}
	</p>
</div>
