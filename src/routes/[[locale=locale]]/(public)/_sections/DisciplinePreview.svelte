<script lang="ts">
import type { DisciplineHref } from '#lib/nav/disciplines.ts';

let { href }: { href: DisciplineHref } = $props();
</script>

<svg class="gw-plate" viewBox="0 0 200 88" aria-hidden="true" focusable="false">
	{#if href === '/ontology'}
		<g class="gw-faint">
			<line x1="8" y1="22" x2="192" y2="22" />
			<line x1="8" y1="48" x2="192" y2="48" />
			<line x1="8" y1="74" x2="192" y2="74" />
		</g>
		<g class="gw-ink gw-edges">
			<path d="M40 74 C40 60 96 60 100 48" />
			<path d="M100 74 L100 48" />
			<path d="M160 74 C160 60 104 60 100 48" />
			<path d="M100 48 C100 34 136 34 140 22" />
			<path d="M100 48 C100 34 64 34 60 22" class="gw-dashed" />
			<path d="M160 74 C172 56 150 36 140 22" class="gw-dashed" />
		</g>
		<g class="gw-ink gw-nodes">
			<circle cx="40" cy="74" r="3.5" />
			<circle cx="100" cy="74" r="3.5" />
			<circle cx="160" cy="74" r="3.5" />
			<circle cx="60" cy="22" r="3.5" />
			<circle cx="140" cy="22" r="3.5" />
		</g>
		<circle class="gw-accent-fill gw-landmark" cx="100" cy="48" r="6" />
		<circle class="gw-accent gw-ring" cx="100" cy="48" r="11" />
	{:else if href === '/code-garden'}
		<line class="gw-faint" x1="8" y1="76" x2="192" y2="76" />
		<g class="gw-faint">
			<line x1="22" y1="76" x2="22" y2="40" />
			<line x1="178" y1="76" x2="178" y2="40" />
			<line x1="22" y1="46" x2="178" y2="46" class="gw-dashed" />
		</g>
		<g class="gw-grow gw-stems">
			<path d="M70 76 C70 60 72 52 70 34" />
			<path d="M100 76 C100 56 104 40 100 18" />
			<path d="M130 76 C130 62 128 54 132 40" />
			<path d="M100 52 C88 48 84 40 82 34" />
			<path d="M100 40 C112 36 116 30 120 24" />
		</g>
		<g class="gw-grow-fill gw-leaves">
			<ellipse cx="70" cy="32" rx="6" ry="3" transform="rotate(-30 70 32)" />
			<ellipse cx="100" cy="16" rx="7" ry="3.5" transform="rotate(-20 100 16)" />
			<ellipse cx="132" cy="38" rx="6" ry="3" transform="rotate(25 132 38)" />
			<ellipse cx="82" cy="32" rx="5" ry="2.5" transform="rotate(40 82 32)" />
			<ellipse cx="120" cy="22" rx="5" ry="2.5" transform="rotate(-40 120 22)" />
		</g>
	{:else if href === '/cost-efficiency'}
		<g class="gw-faint">
			<line x1="16" y1="76" x2="192" y2="76" />
			<line x1="16" y1="76" x2="16" y2="8" />
		</g>
		<line class="gw-accent gw-dashed" x1="16" y1="24" x2="192" y2="24" />
		<path class="gw-faint gw-dashed" d="M16 72 C70 66 120 40 186 6" />
		<path class="gw-ink gw-curve" d="M16 72 C60 66 96 46 128 34 C150 28 170 27 192 27" />
		<g class="gw-faint">
			<rect x="34" y="62" width="10" height="14" />
			<rect x="52" y="58" width="10" height="18" />
			<line x1="31" y1="59" x2="47" y2="79" />
			<line x1="47" y1="59" x2="31" y2="79" />
		</g>
		<circle class="gw-accent-fill" cx="128" cy="34" r="3.5" />
	{:else if href === '/scalability'}
		<line class="gw-faint" x1="8" y1="76" x2="192" y2="76" />
		<g class="gw-faint gw-profiles">
			<rect x="12" y="64" width="20" height="12" />
			<rect x="40" y="58" width="22" height="18" />
			<rect x="70" y="50" width="24" height="26" />
			<rect x="136" y="34" width="24" height="42" />
			<rect x="166" y="24" width="26" height="52" />
		</g>
		<rect class="gw-grow gw-current" x="102" y="42" width="26" height="34" />
		<rect class="gw-grow-fill gw-current-fill" x="106" y="46" width="18" height="6" />
		<path class="gw-accent gw-dashed" d="M8 70 C60 64 110 48 192 14" />
	{:else if href === '/assurance'}
		<line class="gw-faint" x1="8" y1="76" x2="192" y2="76" />
		<line class="gw-accent gw-dashed" x1="8" y1="40" x2="192" y2="40" />
		<g class="gw-faint">
			<rect x="20" y="62" width="22" height="14" />
			<rect x="52" y="52" width="22" height="24" />
			<rect x="148" y="20" width="22" height="56" />
		</g>
		<rect class="gw-ink gw-chosen" x="84" y="36" width="22" height="40" />
		<rect class="gw-faint" x="116" y="28" width="22" height="48" />
		<path class="gw-accent gw-check" d="M88 22 L94 28 L104 14" />
	{/if}
</svg>
