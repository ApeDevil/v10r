<script lang="ts">
import { Card } from '#lib/components/composites/index.ts';
import { Stack } from '#lib/components/layout/index.ts';
import { Button, Spinner } from '#lib/components/primitives/index.ts';
import { DataField } from '#lib/components/transparency/index.ts';
import { formatDate, localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { signInProviderName } from '#lib/sign-in-providers.ts';
import { type ConsentTier, getConsent } from '#lib/state/consent.svelte.ts';
import { page } from '$app/state';
import AccountDeletion from '../_components/AccountDeletion.svelte';

let { data } = $props();

const consent = getConsent();

// Welcome visit: data sections start collapsed behind the reveal gate.
// Returning visit: the user came here deliberately — show everything.
let revealed = $state(!data.welcome);

let heading: HTMLHeadingElement | undefined = $state();
$effect(() => {
	// SvelteKit does not move focus on navigation — land screen readers on the page heading
	heading?.focus();
});

type DataReport = Awaited<typeof data.report>;

function storedRows(report: DataReport) {
	const messaging =
		(report.notifications.data?.telegramLinked ?? false) || (report.notifications.data?.discordLinked ?? false);
	const counted = (label: string, value: number, why: string, href: string | null = null) => ({
		label,
		value,
		collected: value > 0,
		why,
		href: href && value > 0 ? localizeHref(href) : null,
	});
	const rows = [
		counted(m.account_data_field_ai(), report.ai.data?.conversationCount ?? 0, m.account_data_field_ai_why()),
		counted(m.account_data_field_desk(), report.desk.data?.fileCount ?? 0, m.account_data_field_desk_why()),
		counted(
			m.account_data_field_comments(),
			report.blogComments.data?.count ?? 0,
			m.account_data_field_comments_why(),
			'/blog',
		),
		counted(
			m.account_data_field_feedback(),
			report.feedback.data?.count ?? 0,
			m.account_data_field_feedback_why(),
			'/account/feedback',
		),
		counted(
			m.account_data_field_palettes(),
			report.palettes.data?.count ?? 0,
			m.account_data_field_palettes_why(),
			'/showcases/shell/style',
		),
		{
			label: m.account_data_field_messaging(),
			value: null,
			collected: messaging,
			why: m.account_data_field_messaging_why(),
			href: messaging ? localizeHref('/account/connections') : null,
		},
	];
	return rows.sort((a, b) => Number(b.collected) - Number(a.collected));
}

function providerWhy(provider: string): string {
	if (provider === 'discord') return m.account_data_oauth_discord_why();
	if (provider === 'telegram') return m.account_data_oauth_telegram_why();
	return m.account_data_oauth_why();
}

const activeTier = $derived(consent?.tier ?? data.consentTier);
const tiers: { id: ConsentTier; label: () => string }[] = [
	{ id: 'necessary', label: () => m.account_data_tier_necessary() },
	{ id: 'analytics', label: () => m.account_data_tier_analytics() },
];

function formatTimestamp(iso: string): string {
	return formatDate(new Date(iso), page.data.locale, { dateStyle: 'medium', timeStyle: 'short' });
}
</script>

<Stack gap="6">
	<div class="page-head">
		<div>
			<h2 class="text-fluid-lg font-semibold" tabindex="-1" bind:this={heading}>
				{data.welcome ? m.account_data_welcome_title() : m.account_data_title()}
			</h2>
			<p class="text-sm text-muted mt-1">
				{data.welcome ? m.account_data_welcome_body() : m.account_data_intro()}
			</p>
		</div>
	</div>

	{#if !revealed}
		<!-- Reveal gate: the data dump is opt-in, never a forced wall -->
		<Card>
			<div class="reveal-section">
				<p class="text-sm text-muted">{m.account_data_reveal_intro()}</p>
				<Button variant="outline" size="lg" onclick={() => (revealed = true)}>
					{m.account_data_reveal_button()}
				</Button>
			</div>
		</Card>
	{:else}
		{#await data.report}
			<Card>
				<div class="loading-row">
					<Spinner size="sm" />
					<span class="text-sm text-muted">{m.account_data_loading()}</span>
				</div>
			</Card>
		{:then report}
			<Card>
				{#snippet header()}
					<h3 class="text-fluid-base font-semibold">{m.account_data_heading_stored()}</h3>
				{/snippet}
				<p class="text-sm text-muted mb-4">{m.account_data_empty_intro()}</p>
				<div role="list">
					{#each storedRows(report) as row (row.label)}
						<DataField
							label={row.label}
							value={row.value}
							collected={row.collected}
							statusLabel={row.collected ? m.account_data_status_collected() : m.account_data_status_empty()}
							why={row.why}
							href={row.href}
							openLabel={m.account_overview_open()}
						/>
					{/each}
				</div>
			</Card>

			<Card>
				{#snippet header()}
					<h3 class="text-fluid-base font-semibold">{m.account_data_heading_identity()}</h3>
				{/snippet}
				{#if report.identity.available && report.identity.data}
					<div role="list">
						<DataField
							label={m.account_data_field_name()}
							value={report.identity.data.name}
							collected={true}
							statusLabel={m.account_data_status_collected()}
							why={m.account_data_identity_why()}
						/>
						<DataField
							label={m.account_data_field_email()}
							value={report.identity.data.email ?? m.account_no_address()}
							collected={report.identity.data.email !== null}
							statusLabel={report.identity.data.email === null ? m.account_data_status_empty() : m.account_data_status_collected()}
							why={report.identity.data.email === null ? '' : m.account_data_identity_why()}
						/>
						<DataField
							label={m.account_data_field_created()}
							value={formatTimestamp(report.identity.data.createdAt)}
							collected={true}
							statusLabel={m.account_data_status_collected()}
						/>
					</div>
				{:else}
					<p class="text-sm text-muted">{m.account_data_section_unavailable()}</p>
				{/if}
			</Card>

			<Card>
				{#snippet header()}
					<h3 class="text-fluid-base font-semibold">{m.account_data_heading_oauth()}</h3>
				{/snippet}
				{#if !report.oauthAccounts.data}
					<p class="text-sm text-muted">{m.account_data_section_unavailable()}</p>
				{:else if report.oauthAccounts.data.length === 0}
					<p class="text-sm text-muted">{m.account_data_oauth_none()}</p>
				{:else}
					<div role="list">
						{#each report.oauthAccounts.data as { provider, scope, linkedAt } (provider + linkedAt)}
							<DataField
								label={signInProviderName(provider)}
								value={scope}
								collected={true}
								statusLabel={m.account_data_status_collected()}
								why={providerWhy(provider)}
							/>
						{/each}
					</div>
				{/if}
			</Card>

			<Card>
				<p class="text-sm text-muted mb-4">{m.account_data_sessions_moved()}</p>
				<Button href={localizeHref('/account/security')} variant="outline" icon="i-lucide-shield-check">
					{m.nav_security()}
				</Button>
			</Card>
		{:catch}
			<Card>
				<p class="text-sm text-muted">{m.account_data_section_unavailable()}</p>
			</Card>
		{/await}

		<Card>
			{#snippet header()}
				<h3 class="text-fluid-base font-semibold">{m.account_data_heading_cookies()}</h3>
			{/snippet}
			<p class="text-sm text-muted mb-4">{m.account_data_cookies_note()}</p>
			<div role="list">
				{#each data.deviceCookies as cookie}
					<DataField
						label={cookie.name}
						value={cookie.value ?? m.account_data_cookie_value_hidden()}
						collected={true}
						statusLabel={m.account_data_status_collected()}
					/>
				{/each}
			</div>
		</Card>

		<Card>
			{#snippet header()}
				<h3 class="text-fluid-base font-semibold">{m.account_data_heading_live()}</h3>
			{/snippet}
			<p class="text-sm text-muted mb-4">{m.account_data_live_note()}</p>
			<div role="list">
				<DataField
					label={m.account_data_field_ip()}
					value={data.live.ip}
					collected={true}
					statusLabel={m.account_data_status_collected()}
					why={m.account_data_live_ip_why()}
				/>
				<DataField
					label={m.account_data_field_device()}
					value={data.live.userAgent}
					collected={true}
					statusLabel={m.account_data_status_collected()}
				/>
				<DataField
					label={m.account_data_field_language()}
					value={data.live.acceptLanguage}
					collected={true}
					statusLabel={m.account_data_status_collected()}
				/>
			</div>
			<p class="text-xs text-muted mt-3">{m.account_data_no_trail_note()}</p>
		</Card>

		<!-- Consent: a felt action with immediate visible state -->
		<Card>
			{#snippet header()}
				<h3 class="text-fluid-base font-semibold">{m.account_data_heading_consent()}</h3>
			{/snippet}
			<p class="text-sm text-muted mb-4">{m.account_data_consent_intro()}</p>
			<div class="tier-buttons" role="radiogroup" aria-label={m.account_data_heading_consent()}>
				{#each tiers as tier}
					<Button
						variant={activeTier === tier.id ? 'default' : 'outline'}
						role="radio"
						aria-checked={activeTier === tier.id}
						onclick={() => consent?.setTier(tier.id)}
					>
						{tier.label()}
					</Button>
				{/each}
			</div>
			{#if activeTier === 'necessary'}
				<p class="text-xs text-muted mt-3">{m.account_data_consent_necessary_note()}</p>
			{/if}
		</Card>

		<Card>
			{#snippet header()}
				<h3 class="text-fluid-base font-semibold">{m.account_data_heading_actions()}</h3>
			{/snippet}
			<p class="text-sm text-muted mb-4">{m.account_data_actions_intro()}</p>
			<div class="flex flex-wrap gap-3">
				<Button href="/api/account/data/export" variant="outline" icon="i-lucide-download" data-sveltekit-preload-data="false">
					{m.account_data_download()}
				</Button>
			</div>
		</Card>
	{/if}

	<AccountDeletion />
</Stack>

<style>
	.page-head {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: var(--spacing-4);
		flex-wrap: wrap;
	}

	.page-head h2:focus {
		outline: none;
	}

	.reveal-section {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--spacing-4);
	}

	.loading-row {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
	}

	.tier-buttons {
		display: flex;
		gap: var(--spacing-3);
		flex-wrap: wrap;
	}
</style>
