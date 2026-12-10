<script lang="ts">
import { Divider, DropdownMenu, SplitButton } from '#lib/components/index.ts';
import { LogoHero } from '#lib/components/primitives/index.ts';
import { cookieMaxAge, cookieName, type Locale, locales, localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { showcases } from '#lib/showcases/catalog/registry.ts';
import { getStyle } from '#lib/state/style.svelte.ts';
import { getTheme } from '#lib/state/theme.svelte.ts';
import { setCookie } from '#lib/utils/cookies.ts';
import { goto } from '$app/navigation';
import { page } from '$app/state';
import { fadeIn } from './_components/fadeIn';
import InstancesSection from './_sections/InstancesSection.svelte';

let { data } = $props();

const style = getStyle();
const theme = getTheme();

type ToggleMode = 'light' | 'dark';
const themeIcons: Record<ToggleMode, string> = { light: 'i-lucide-sun', dark: 'i-lucide-moon' };
const themeLabels: Record<ToggleMode, () => string> = {
	light: () => m.home_hero_theme_light(),
	dark: () => m.home_hero_theme_dark(),
};

const displayMode: ToggleMode = $derived(theme.resolvedMode === 'dark' ? 'dark' : 'light');

function cycleTheme() {
	theme.setMode(displayMode === 'light' ? 'dark' : 'light');
}

const currentLocale = $derived(page.data.locale ?? 'en');
const currentHref = $derived(page.url.pathname + page.url.search + page.url.hash);

function localeLabel(locale: string): string {
	switch (locale) {
		case 'en':
			return m.shell_language_en();
		case 'de':
			return m.shell_language_de();
		case 'ru':
			return m.shell_language_ru();
		default:
			return locale;
	}
}

async function switchLocale(locale: Locale) {
	if (locale === currentLocale) return;
	setCookie(cookieName, locale, { maxAge: cookieMaxAge });
	await goto(localizeHref(currentHref, { locale }), { refreshAll: true });
}

const localeItems = $derived(
	locales.map((locale) => ({
		label: localeLabel(locale),
		icon: locale === currentLocale ? 'i-lucide-check' : undefined,
		onclick: () => switchLocale(locale),
	})),
);

const specimenName = 'Velociraptor';

const zones: Array<{
	name: () => string;
	capabilities: Array<{ icon: string; label: () => string; desc: string }>;
}> = [
	{
		name: () => m.home_taxonomy_zone_runtime(),
		capabilities: [
			{ icon: 'i-lucide-zap', label: () => m.home_taxonomy_cap_runtime_label(), desc: 'Bun' },
			{ icon: 'i-lucide-container', label: () => m.home_taxonomy_cap_containers_label(), desc: 'Podman (rootless)' },
			{ icon: 'i-lucide-rocket', label: () => m.home_taxonomy_cap_deployment_label(), desc: 'Container / Serverless' },
		],
	},
	{
		name: () => m.home_taxonomy_zone_structure(),
		capabilities: [
			{ icon: 'i-lucide-blocks', label: () => m.home_taxonomy_cap_framework_label(), desc: 'SvelteKit 3' },
			{ icon: 'i-lucide-sparkles', label: () => m.home_taxonomy_cap_reactive_ui_label(), desc: 'Svelte 5 runes' },
			{ icon: 'i-lucide-check-check', label: () => m.home_taxonomy_cap_lint_label(), desc: 'Biome' },
		],
	},
	{
		name: () => m.home_taxonomy_zone_data(),
		capabilities: [
			{
				icon: 'i-lucide-database',
				label: () => m.home_taxonomy_cap_relational_db_label(),
				desc: 'PostgreSQL via Neon',
			},
			{ icon: 'i-lucide-share-2', label: () => m.home_taxonomy_cap_graph_db_label(), desc: 'Neo4j Aura' },
			{ icon: 'i-lucide-layers', label: () => m.home_taxonomy_cap_orm_label(), desc: 'Drizzle' },
			{ icon: 'i-lucide-cloud', label: () => m.home_taxonomy_cap_storage_label(), desc: 'Cloudflare R2' },
		],
	},
	{
		name: () => m.home_taxonomy_zone_interface(),
		capabilities: [
			{ icon: 'i-lucide-paintbrush', label: () => m.home_taxonomy_cap_atomic_css_label(), desc: 'UnoCSS' },
			{ icon: 'i-lucide-component', label: () => m.home_taxonomy_cap_headless_ui_label(), desc: 'Bits UI' },
			{ icon: 'i-lucide-box', label: () => m.home_taxonomy_cap_3d_label(), desc: 'Three.js + Threlte' },
		],
	},
	{
		name: () => m.home_taxonomy_zone_behavior(),
		capabilities: [
			{ icon: 'i-lucide-shield', label: () => m.home_taxonomy_cap_auth_label(), desc: 'Better Auth' },
			{ icon: 'i-lucide-file-check', label: () => m.home_taxonomy_cap_forms_label(), desc: 'Superforms + Valibot' },
			{ icon: 'i-lucide-languages', label: () => m.home_taxonomy_cap_i18n_label(), desc: 'Paraglide' },
		],
	},
	{
		name: () => m.home_taxonomy_zone_intelligence(),
		capabilities: [
			{ icon: 'i-lucide-brain', label: () => m.home_taxonomy_cap_llm_label(), desc: 'Vercel AI SDK' },
			{ icon: 'i-lucide-network', label: () => m.home_taxonomy_cap_graph_rag_label(), desc: 'Recursive retrieval' },
		],
	},
];
</script>
<!-- ACT I: Hero -->
<section class="hero">
	<div class="hero-grid">
		<div class="hero-identity">
			<p class="classification">{m.home_hero_classification()}</p>

			<h1 class="specimen-name">
				{#each specimenName as char, i}
					<span class="char" style="animation-delay: {i * 15}ms">{char}</span>
				{/each}
			</h1>

			<p class="tagline">{m.home_hero_tagline()}</p>

			<div class="etymology-card">
				<span class="etymology-label">{m.home_hero_etymology_label()}</span>
				<div class="etymology-content">
					<pre class="etymology-diagram" aria-hidden="true">v  e l o c i r a p t o   r
| +---- 10 letters ----+ |
v          10            r</pre>
					<span class="sr-only">{m.home_hero_etymology_sr()}</span>
					<p class="etymology-descriptor">{m.home_hero_etymology_descriptor()}</p>
				</div>
			</div>

			<a
				class="license-card focus-ring"
				href="https://gitlab.com/ApeDevil/v10r/-/blob/main/LICENSE"
				target="_blank"
				rel="noopener"
				aria-label={m.home_hero_license_aria()}
			>
				<span class="license-label">{m.home_hero_license_label()}</span>
				<p class="license-descriptor">{m.home_hero_license_descriptor()}</p>
			</a>
		</div>

		<div class="hero-experience">
			<div class="hero-raptor">
				<LogoHero />
			</div>

			<div class="roll-block">
				<p class="roll-label">{style.paletteName} · {style.typographyName}</p>
				<SplitButton
					class="hero-split"
					onclick={() => style.roll()}
					disabled={style.rolling}
					aria-label={m.home_hero_roll_aria()}
					companion={{
						icon: themeIcons[displayMode],
						label: m.home_hero_theme_aria({ label: themeLabels[displayMode]() }),
						onclick: cycleTheme,
					}}
				>
					<span class="roll-icon i-lucide-dices" aria-hidden="true"></span>
					<span>{style.rollCount === 0 ? m.home_hero_roll_first() : m.home_hero_roll_again()}</span>
				</SplitButton>
				<DropdownMenu items={localeItems} align="center">
					{#snippet trigger({ props })}
						<button
							{...props}
							class="lang-btn focus-ring"
							aria-label={m.shell_language_choose()}
						>
							<span class="roll-icon i-lucide-globe"></span>
							<span>{localeLabel(currentLocale)}</span>
							<span class="chevron-icon i-lucide-chevron-down"></span>
						</button>
					{/snippet}
				</DropdownMenu>
			</div>
		</div>
	</div>
</section>

<!-- ACT II: Capability Taxonomy -->
<div class="divider-wrap">
	<Divider motif="crosshair" width="content" />
</div>

<section class="taxonomy">
	<header class="taxonomy-header">
		<h2 class="taxonomy-title">{m.home_taxonomy_title()}</h2>
		<p class="taxonomy-subtitle">{m.home_taxonomy_subtitle()}</p>
	</header>

	<div class="taxonomy-grid">
		{#each zones as zone, i}
			<article class="zone-card" use:fadeIn={{ delay: i * 60, translate: 8 }}>
				<header class="zone-header">
					<h3 class="zone-name">
						{zone.name()}
					</h3>
				</header>
				<ul class="zone-capabilities">
					{#each zone.capabilities as cap}
						<li class="capability">
							<span class="capability-icon {cap.icon}"></span>
							<div>
								<span class="capability-label">{cap.label()}</span>
								<span class="capability-desc">{cap.desc}</span>
							</div>
						</li>
					{/each}
				</ul>
			</article>
		{/each}
	</div>
</section>

<!-- ACT III: Instances -->
<div class="divider-wrap">
	<Divider motif="crosshair" width="content" />
</div>

<InstancesSection readAloud={data.readAloud} />

<!-- ACT IV: Showcase Entry -->
<div class="divider-wrap">
	<Divider motif="crosshair" width="content" />
</div>

<section class="showcase-entry">
	<a href={localizeHref('/showcases')} class="cta-link focus-ring">
		<span class="cta-arrow">→</span>
		<span>{m.home_showcase_cta()}</span>
	</a>

	<nav class="chip-cloud-nav" aria-label={m.home_showcase_map_aria()}>
		<ul class="chip-cloud">
			{#each showcases as card}
				<li>
					<a href={localizeHref(card.href)} class="showcase-chip focus-ring">
						<span class="chip-icon {card.icon}" aria-hidden="true"></span>
						<span>{card.title()}</span>
					</a>
				</li>
			{/each}
		</ul>
	</nav>

	<div class="pattern-library-entry">
		<a href={localizeHref('/docs/pattern-library')} class="cta-link pattern-cta focus-ring">
			<span class="cta-arrow">→</span>
			<span>{m.home_showcase_patterns_cta()}</span>
		</a>
		<p class="pattern-library-desc">{m.home_showcase_patterns_desc()}</p>
	</div>
</section>

<style>
	.classification {
		font-family: var(--font-heading, system-ui, sans-serif);
	}

	.etymology-label,
	.etymology-diagram,
	.license-label,
	.taxonomy-title,
	.zone-name,
	.cta-link {
		font-family: var(--font-mono, ui-monospace, monospace);
	}

	.specimen-name {
		font-family: var(--font-heading, system-ui, sans-serif);
	}

	.tagline {
		font-family: var(--font-body, system-ui, sans-serif);
	}

	/* ACT I: HERO */
	.hero {
		min-height: 100svh;
		display: flex;
		align-items: center;
		padding: var(--spacing-fluid-4) var(--spacing-fluid-3);
	}

	.hero-grid {
		width: 100%;
		max-width: 80rem;
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: var(--spacing-8);
	}

	@media (min-width: 1024px) {
		.hero-grid {
			flex-direction: row;
			align-items: center;
			gap: var(--spacing-8);
		}
	}

	/* Block 1: Identity */
	.hero-identity {
		display: flex;
		flex-direction: column;
		flex: 3;
		min-width: 0;
	}

	/* Block 2: Experience */
	.hero-experience {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--spacing-6);
		flex: 2;
		min-width: 0;
	}

	.classification {
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
		text-transform: uppercase;
		letter-spacing: 0.15em;
		font-variant: small-caps;
		margin: 0 0 var(--spacing-4);
	}

	/* Specimen name */
	.specimen-name {
		font-size: clamp(2rem, 5.5vw, 6rem);
		font-weight: 700;
		text-transform: uppercase;
		line-height: 0.9;
		margin: 0;
		white-space: nowrap;
		color: var(--color-fg);
	}

	/* Hero entrance is CSS-only and starts at first paint. It used to wait for a
	   hydration-flipped class, which kept the hero (and so LCP) invisible until the
	   page's JS had loaded — and forever without JS. Hydration adopts these nodes
	   as-is, so the running animations are not restarted. `both` fill holds each
	   element at its `from` frame through its delay. */
	.char {
		display: inline-block;
		animation: char-snap 150ms ease-out both;
	}

	@keyframes char-snap {
		from {
			opacity: 0;
			filter: blur(8px);
			transform: translateY(0.15em);
		}
		to {
			opacity: 1;
			filter: blur(0);
			transform: translateY(0);
		}
	}

	/* Hero entrance choreography — four legs converging on the title. */
	@keyframes hero-enter-from-top {
		from { opacity: 0; transform: translateY(-16px); }
		to   { opacity: 1; transform: translateY(0); }
	}
	@keyframes hero-enter-from-bottom {
		from { opacity: 0; transform: translateY(16px); }
		to   { opacity: 1; transform: translateY(0); }
	}
	@keyframes hero-enter-from-left {
		from { opacity: 0; transform: translateX(-32px); }
		to   { opacity: 1; transform: translateX(0); }
	}
	@keyframes hero-enter-from-right {
		from { opacity: 0; transform: translateX(32px); }
		to   { opacity: 1; transform: translateX(0); }
	}
	@keyframes hero-enter-vertical {
		from { opacity: 0; transform: translateY(-12px); }
		to   { opacity: 1; transform: translateY(0); }
	}

	.hero .classification {
		animation: hero-enter-from-top 240ms cubic-bezier(0.16, 1, 0.3, 1) 200ms both;
	}
	.hero .tagline {
		animation: hero-enter-from-bottom 240ms cubic-bezier(0.16, 1, 0.3, 1) 240ms both;
	}
	.hero .hero-raptor,
	.hero .roll-block {
		animation: hero-enter-from-left 280ms cubic-bezier(0.16, 1, 0.3, 1) 260ms both;
	}
	.hero .etymology-card {
		animation: hero-enter-from-right 280ms cubic-bezier(0.16, 1, 0.3, 1) 280ms both;
	}
	.hero .license-card {
		animation: hero-enter-from-right 280ms cubic-bezier(0.16, 1, 0.3, 1) 340ms both;
	}

	@media (max-width: 1023px) {
		.hero .classification {
			animation: hero-enter-vertical 240ms cubic-bezier(0.16, 1, 0.3, 1) 120ms both;
		}
		.hero .tagline {
			animation: hero-enter-vertical 240ms cubic-bezier(0.16, 1, 0.3, 1) 280ms both;
		}
		.hero .hero-raptor,
		.hero .roll-block {
			animation: hero-enter-vertical 280ms cubic-bezier(0.16, 1, 0.3, 1) 360ms both;
		}
		.hero .etymology-card {
			animation: hero-enter-vertical 280ms cubic-bezier(0.16, 1, 0.3, 1) 440ms both;
		}
		.hero .license-card {
			animation: hero-enter-vertical 280ms cubic-bezier(0.16, 1, 0.3, 1) 520ms both;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.char,
		.hero .classification,
		.hero .tagline,
		.hero .hero-raptor,
		.hero .roll-block,
		.hero .etymology-card,
		.hero .license-card {
			animation: none;
		}
	}

	.tagline {
		font-size: var(--text-fluid-xl);
		color: var(--color-muted);
		margin: var(--spacing-4) 0 var(--spacing-7);
		font-weight: 400;
	}

	/* Roll block */
	.roll-block {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--spacing-3);
	}

	.roll-icon {
		width: 1.25rem;
		height: 1.25rem;
		flex-shrink: 0;
	}

	/* Split button: roll (primary) + theme toggle (aux), fused under one shared border. The
	   SplitButton composite is restyled to the hero's outlined monospace pill. */
	.roll-block :global(.split-button.hero-split) {
		min-height: 44px;
		border: 1px solid var(--color-primary);
		background: transparent;
		color: var(--color-fg);
		transition: border-color var(--duration-fast) ease-out;
	}

	.roll-block :global(.split-button.hero-split.split-button-disabled) {
		opacity: 0.5;
	}

	.roll-block :global(.split-button.hero-split .split-button-main),
	.roll-block :global(.split-button.hero-split .split-button-aux) {
		height: auto;
		gap: var(--spacing-3);
		padding: var(--spacing-3) var(--spacing-5);
		font-family: ui-monospace, 'Cascadia Code', 'Source Code Pro', Menlo, Consolas, monospace;
		font-size: var(--text-fluid-sm);
		font-weight: 400;
		transition: background-color var(--duration-fast) ease-out, color var(--duration-fast) ease-out;
	}

	.roll-block :global(.split-button.hero-split .split-button-aux) {
		width: auto;
		color: var(--color-muted);
		padding-inline: var(--spacing-4);
	}

	.roll-block :global(.split-button.hero-split .split-button-aux > span) {
		width: 1.25rem;
		height: 1.25rem;
	}

	.roll-block :global(.split-button.hero-split .split-button-main:hover:not(:disabled)),
	.roll-block :global(.split-button.hero-split .split-button-aux:hover:not(:disabled)) {
		background: var(--color-fg-alpha);
		color: var(--color-fg);
	}

	.roll-block :global(.split-button.hero-split .split-button-main:disabled) {
		cursor: not-allowed;
	}

	.roll-block :global(.split-button.hero-split .split-button-divider) {
		background: var(--color-primary);
		opacity: 0.5;
		flex-shrink: 0;
	}

	/* Language dropdown trigger: outlined to match split-btn aux side */
	.lang-btn {
		display: inline-flex;
		align-items: center;
		gap: var(--spacing-3);
		min-height: 44px;
		padding: var(--spacing-3) var(--spacing-5);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		font-family: ui-monospace, 'Cascadia Code', 'Source Code Pro', Menlo, Consolas, monospace;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
		background: transparent;
		cursor: pointer;
		transition: border-color var(--duration-fast) ease-out, background-color var(--duration-fast) ease-out, color var(--duration-fast) ease-out;
	}

	.lang-btn:hover,
	.lang-btn[data-state='open'] {
		border-color: var(--color-fg);
		color: var(--color-fg);
		background: var(--color-fg-alpha);
	}

	.chevron-icon {
		width: 1rem;
		height: 1rem;
		flex-shrink: 0;
		transition: transform var(--duration-fast) ease-out;
	}

	.lang-btn[data-state='open'] .chevron-icon {
		transform: rotate(180deg);
	}

	.roll-label {
		font-family: ui-monospace, 'Cascadia Code', 'Source Code Pro', Menlo, Consolas, monospace;
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
		letter-spacing: 0.1em;
		margin: 0;
	}

	/* Etymology + license cards share the notched-fieldset frame */
	.etymology-card,
	.license-card {
		position: relative;
		border: 1px solid var(--color-fg);
		padding: var(--spacing-6) var(--spacing-5);
		max-width: 24rem;
	}

	.etymology-label,
	.license-label {
		position: absolute;
		top: -0.6em;
		left: var(--spacing-4);
		background: var(--color-bg);
		padding: 0 var(--spacing-2);
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
		letter-spacing: 0.2em;
		text-transform: uppercase;
	}

	.etymology-content {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
	}

	.etymology-diagram {
		/* Font stack comes from the shared mono rule above. Keep the diagram
		   ASCII-only: no loaded JetBrains Mono subset covers the U+2500 box
		   -drawing block, so those glyphs fall back to a system font whose
		   advance width differs and the column grid drifts apart. */
		font-size: clamp(0.5rem, 2.5vw, 0.875rem);
		color: var(--color-muted);
		margin: 0;
		white-space: pre;
		line-height: 1.4;
		max-width: 100%;
		overflow-x: auto;
	}

	.etymology-descriptor,
	.license-descriptor {
		font-family: var(--font-body, system-ui, sans-serif);
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
		margin: 0;
		letter-spacing: 0.05em;
	}

	.license-card {
		display: block;
		margin-top: var(--spacing-6);
		text-decoration: none;
		color: inherit;
	}

	.license-label,
	.license-descriptor {
		transition: color 120ms ease;
	}

	.license-card:hover .license-label,
	.license-card:hover .license-descriptor {
		color: var(--color-fg);
	}

	/* Raptor */
	.hero-raptor {
		width: 100%;
		max-width: 280px;
	}

	.divider-wrap {
		padding: var(--spacing-8) var(--spacing-fluid-3);
		display: flex;
		justify-content: center;
	}

	/* ACT II: TAXONOMY */
	.taxonomy {
		padding: var(--spacing-5) var(--spacing-fluid-3) var(--spacing-8);
		max-width: 80rem;
		margin: 0 auto;
	}

	.taxonomy-header {
		text-align: center;
		margin-bottom: var(--spacing-7);
	}

	.taxonomy-title {
		font-size: var(--text-fluid-base);
		letter-spacing: 0.2em;
		color: var(--color-fg);
		margin: 0 0 var(--spacing-2);
	}

	.taxonomy-subtitle {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
		margin: 0;
	}

	.taxonomy-grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: var(--spacing-6);
	}

	@media (min-width: 640px) {
		.taxonomy-grid {
			grid-template-columns: repeat(2, 1fr);
		}
	}

	@media (min-width: 1024px) {
		.taxonomy-grid {
			grid-template-columns: repeat(3, 1fr);
		}
	}

	/* Zone cards */
	.zone-card {
		border: 1px solid var(--color-border);
		padding: var(--spacing-5);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
		transition: border-color var(--duration-fast) ease-out;
	}

	.zone-card:hover {
		border-color: var(--color-primary);
	}

	.zone-header {
		border-bottom: 1px solid var(--color-border);
		padding-bottom: var(--spacing-3);
	}

	.zone-name {
		font-size: var(--text-fluid-xs);
		letter-spacing: 0.15em;
		color: var(--color-fg);
		margin: 0;
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
	}

	.zone-capabilities {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
	}

	.capability {
		display: flex;
		align-items: flex-start;
		gap: var(--spacing-3);
	}

	.capability-icon {
		width: 1.25rem;
		height: 1.25rem;
		flex-shrink: 0;
		color: var(--color-fg);
		margin-top: 2px;
	}

	.capability-label {
		font-weight: 600;
		color: var(--color-fg);
	}

	.capability-desc {
		color: var(--color-muted);
		margin-left: var(--spacing-2);
	}

	/* ACT IV: SHOWCASE ENTRY */
	.showcase-entry {
		padding: var(--spacing-7) var(--spacing-fluid-3) var(--spacing-8);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--spacing-7);
	}

	.cta-link {
		font-size: var(--text-fluid-2xl);
		color: var(--color-primary);
		text-decoration: none;
		display: inline-flex;
		align-items: center;
		gap: var(--spacing-3);
		position: relative;
		letter-spacing: 0.05em;
	}

	.cta-link::after {
		content: '';
		position: absolute;
		bottom: -2px;
		left: 0;
		width: 0;
		height: 1px;
		background: currentColor;
		transition: width var(--duration-normal) ease-out;
	}

	.cta-link:hover::after {
		width: 100%;
	}

	.cta-arrow {
		display: inline-block;
		transition: transform var(--duration-normal) ease-out;
	}

	.cta-link:hover .cta-arrow {
		transform: translateX(4px);
	}

	@media (prefers-reduced-motion: reduce) {
		.cta-link::after {
			transition: none;
		}
		.cta-arrow {
			transition: none;
		}
	}

	/* Chip cloud — every showcase, one hop from the finale. Chip anatomy mirrors
	   the hero's .split-btn/.lang-btn pill vocabulary so the page bookends. */
	.chip-cloud-nav {
		width: 100%;
		display: flex;
		justify-content: center;
	}

	.chip-cloud {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--spacing-4);
		max-width: 64rem;
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.showcase-chip {
		display: inline-flex;
		align-items: center;
		gap: var(--spacing-3);
		min-height: 44px;
		padding: var(--spacing-3) var(--spacing-5);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		font-size: var(--text-fluid-sm);
		color: var(--color-fg);
		text-decoration: none;
		white-space: normal;
		max-width: 16rem;
		overflow-wrap: break-word;
		hyphens: auto;
		transition: border-color var(--duration-fast) ease-out, background-color var(--duration-fast) ease-out;
	}

	.showcase-chip:hover,
	.showcase-chip:focus-visible {
		border-color: var(--color-primary);
		background: var(--color-fg-alpha);
	}

	.chip-icon {
		width: 1.25rem;
		height: 1.25rem;
		flex-shrink: 0;
	}

	/* Pattern library — the catalog behind the demos, one step below the cloud. */
	.pattern-library-entry {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--spacing-3);
		text-align: center;
	}

	.pattern-cta {
		font-size: var(--text-fluid-xl);
	}

	.pattern-library-desc {
		margin: 0;
		max-width: 34rem;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

</style>
