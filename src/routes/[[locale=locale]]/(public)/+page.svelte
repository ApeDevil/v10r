<script lang="ts">
import { Divider, DropdownMenu, SplitButton } from '#lib/components/index.ts';
import { LogoHero } from '#lib/components/primitives/index.ts';
import { cookieMaxAge, cookieName, type Locale, locales, localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { attachReadAloud } from '#lib/read-aloud/attach.ts';
import { getStyle } from '#lib/state/style.svelte.ts';
import { getTheme } from '#lib/state/theme.svelte.ts';
import { setCookie } from '#lib/utils/cookies.ts';
import { goto } from '$app/navigation';
import { page } from '$app/state';
import './_sections/emergence-narrative.css';
import './_sections/discipline-plate.css';
import './_sections/home-gateways.css';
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
		checked: locale === currentLocale,
		onclick: () => switchLocale(locale),
	})),
);

const specimenName = 'Velociraptor';

let emergence = $state<HTMLElement>();

$effect(() => {
	const root = emergence?.querySelector<HTMLElement>('[data-emergence]');
	if (!root) return;
	const detach = attachReadAloud(root);
	if (matchMedia('(prefers-reduced-motion: reduce)').matches) return detach;
	let stop: (() => void) | undefined;
	let gone = false;
	const start = () => {
		observer.disconnect();
		removeEventListener('scroll', start);
		import('./_sections/emergence-motion.ts').then((module) => {
			if (!gone) stop = module.driveEmergence(root);
		});
	};
	const observer = new IntersectionObserver(
		([entry]) => {
			if (!entry.isIntersecting) return;
			if (scrollY > 0) start();
			else addEventListener('scroll', start, { once: true, passive: true });
		},
		{ rootMargin: '50% 0px' },
	);
	observer.observe(root);
	return () => {
		gone = true;
		observer.disconnect();
		removeEventListener('scroll', start);
		stop?.();
		detach();
	};
});
</script>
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
			<p class="summary">{m.home_hero_summary()}</p>

			<div class="entry-paths">
				<a class="entry-path entry-path-primary focus-ring" href={localizeHref('/showcases')}>
					<span class="entry-icon i-lucide-play" aria-hidden="true"></span>
					<span>{m.home_hero_path_showcases()}</span>
				</a>
				<a class="entry-path focus-ring" href="#home-disciplines-title">
					<span class="entry-icon i-lucide-compass" aria-hidden="true"></span>
					<span>{m.home_hero_path_method()}</span>
				</a>
				<a class="entry-tour focus-ring" href={localizeHref('/ontology#tour')}>{m.home_hero_path_tour()}</a>
			</div>
		</div>

		<div class="hero-experience">
			<div class="hero-raptor">
				<LogoHero />
			</div>
		</div>
	</div>
</section>

<div class="divider-wrap">
	<Divider motif="crosshair" width="content" />
</div>

<div bind:this={emergence}>{@html data.emergence}</div>

<div class="divider-wrap">
	<Divider motif="crosshair" width="content" />
</div>

{@html data.disciplines}

<div class="divider-wrap">
	<Divider motif="crosshair" width="content" />
</div>

{@html data.showcases}

<div class="divider-wrap">
	<Divider motif="crosshair" width="content" />
</div>

<InstancesSection readAloud={data.readAloud} connect={data.connect} />

<div class="divider-wrap">
	<Divider motif="crosshair" width="content" />
</div>

{@html data.taxonomy}


<div class="divider-wrap">
	<Divider motif="crosshair" width="content" />
</div>

<section class="identity-band">
	<div class="identity-cards">
		<div class="etymology-card">
			<span class="etymology-label">{m.home_hero_etymology_label()}</span>
			<div class="etymology-content">
				<pre class="etymology-diagram" aria-hidden="true">v  e l o c i r a p t o   r
| +--------------------+ |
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
</section>

<style>
	.classification {
		font-family: var(--font-heading, system-ui, sans-serif);
	}

	.etymology-label,
	.etymology-diagram,
	.license-label {
		font-family: var(--font-mono, ui-monospace, monospace);
	}

	.specimen-name {
		font-family: var(--font-heading, system-ui, sans-serif);
	}

	.tagline {
		font-family: var(--font-body, system-ui, sans-serif);
	}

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

	.hero-identity {
		display: flex;
		flex-direction: column;
		flex: 3;
		min-width: 0;
	}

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

	.specimen-name {
		font-size: clamp(2rem, 5.5vw, 6rem);
		font-weight: 700;
		text-transform: uppercase;
		line-height: 0.9;
		margin: 0;
		white-space: nowrap;
		color: var(--color-fg);
	}

	/* Hero entrance is CSS-only and starts at first paint. Hydration adopts these nodes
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
	.hero .hero-raptor {
		animation: hero-enter-from-left 280ms cubic-bezier(0.16, 1, 0.3, 1) 260ms both;
	}
	.hero .summary,
	.hero .entry-paths {
		animation: hero-enter-from-bottom 280ms cubic-bezier(0.16, 1, 0.3, 1) 300ms both;
	}

	@media (max-width: 1023px) {
		.hero .classification {
			animation: hero-enter-vertical 240ms cubic-bezier(0.16, 1, 0.3, 1) 120ms both;
		}
		.hero .tagline {
			animation: hero-enter-vertical 240ms cubic-bezier(0.16, 1, 0.3, 1) 280ms both;
		}
		.hero .hero-raptor {
			animation: hero-enter-vertical 280ms cubic-bezier(0.16, 1, 0.3, 1) 60ms both;
		}
		.hero .summary,
		.hero .entry-paths {
			animation: hero-enter-vertical 280ms cubic-bezier(0.16, 1, 0.3, 1) 360ms both;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.char,
		.hero .classification,
		.hero .tagline,
		.hero .hero-raptor,
		.hero .summary,
		.hero .entry-paths {
			animation: none;
		}
	}

	.tagline {
		font-size: var(--text-fluid-xl);
		color: var(--color-muted);
		margin: var(--spacing-4) 0 var(--spacing-5);
		font-weight: 400;
	}

	.summary {
		max-width: 34rem;
		margin: 0 0 var(--spacing-6);
		font-size: var(--text-fluid-base);
		line-height: 1.5;
		color: var(--color-fg);
	}

	.entry-paths {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-3);
	}

	.entry-path {
		display: inline-flex;
		align-items: center;
		gap: var(--spacing-3);
		min-height: 44px;
		padding: var(--spacing-3) var(--spacing-5);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		color: var(--color-fg);
		text-decoration: none;
		transition: border-color var(--duration-fast) ease-out, background-color var(--duration-fast) ease-out;
	}

	.entry-path:hover {
		border-color: var(--color-fg);
		background: var(--color-fg-alpha);
	}

	.entry-path-primary {
		border-color: var(--color-primary);
		background: var(--color-primary);
		color: var(--color-on-primary);
	}

	.entry-path-primary:hover {
		border-color: var(--color-primary-hover);
		background: var(--color-primary-hover);
	}

	.entry-tour {
		flex-basis: 100%;
		width: fit-content;
		padding-block: var(--spacing-3);
		color: var(--color-primary);
		text-underline-offset: 0.2em;
	}

	.entry-icon {
		width: 1.25rem;
		height: 1.25rem;
		flex-shrink: 0;
	}

	.identity-band {
		max-width: 80rem;
		margin: 0 auto;
		padding: 0 var(--spacing-fluid-3) var(--spacing-8);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: var(--spacing-7);
	}

	.identity-cards {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-6);
		align-items: stretch;
	}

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

	.hero-raptor {
		width: 100%;
		max-width: 280px;
	}

	@media (max-width: 1023px) {
		.hero {
			min-height: auto;
		}

		.hero-grid {
			gap: var(--spacing-5);
		}

		.hero-experience {
			order: -1;
		}

		.hero-raptor {
			max-width: min(200px, 28svh);
		}
	}

	.divider-wrap {
		padding: var(--spacing-8) var(--spacing-fluid-3);
		display: flex;
		justify-content: center;
	}

</style>
