<script lang="ts">
import { superForm } from 'sveltekit-superforms';
import { valibotClient } from 'sveltekit-superforms/adapters';
import { Alert, Card, FormField } from '#lib/components/composites/index.ts';
import { loadLocalSession } from '#lib/components/desk/local/load-local-session.ts';
import { Cluster, Stack } from '#lib/components/layout/index.ts';
import {
	Avatar,
	Button,
	FileInput,
	Input,
	Select,
	Slider,
	Spinner,
	Switch,
	ToggleGroup,
} from '#lib/components/primitives/index.ts';
import { WorkspaceStatusMenu } from '#lib/components/workspace/index.ts';
import { type DeskMode, preferDeskMode, preferredDeskMode } from '#lib/desk/desk-mode.ts';
import { getLocale, localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { userSettingsSchema } from '#lib/schemas/app/settings.ts';
import { getSidebar } from '#lib/state/sidebar.svelte.ts';
import { goto } from '$app/navigation';
import type { PageProps } from './$types';

let { data }: PageProps = $props();

// svelte-ignore state_referenced_locally
const {
	form,
	errors,
	enhance,
	submitting,
	delayed,
	tainted,
	message: formMessage,
} = superForm(data.form, {
	validators: valibotClient(userSettingsSchema),
	resetForm: false,
});

const sidebar = getSidebar();

let deskMode = $state<DeskMode>(preferredDeskMode());

function chooseDesk(mode: DeskMode) {
	preferDeskMode(mode);
	deskMode = preferredDeskMode();
}

function openLocalDesk() {
	chooseDesk('local');
	void goto(localizeHref('/showcases/desk'));
}

let sliderValue = $state<number[]>([$form.sidebarWidth]);

const widthLabels: Record<number, () => string> = {
	160: m.account_settings_appearance_sidebar_narrow,
	200: m.account_settings_appearance_sidebar_compact,
	240: m.account_settings_appearance_sidebar_default,
	280: m.account_settings_appearance_sidebar_comfortable,
	320: m.account_settings_appearance_sidebar_wide,
};

const currentWidthLabel = $derived(widthLabels[sliderValue[0]]?.() ?? `${sliderValue[0]}px`);

$effect(() => {
	const px = sliderValue[0];
	if (px !== $form.sidebarWidth) {
		$form.sidebarWidth = px;
		sidebar.setWidth(px);
	}
});

// svelte-ignore state_referenced_locally
let avatarUrl = $state(data.avatarUrl);
let avatarError = $state('');
let avatarUploading = $state(false);

let fileInput: HTMLInputElement | null = $state(null);

const themeItems = $derived([
	{ value: 'light', label: m.account_settings_appearance_theme_light() },
	{ value: 'system', label: m.account_settings_appearance_theme_system() },
	{ value: 'dark', label: m.account_settings_appearance_theme_dark() },
]);

const densityItems = $derived([
	{ value: 'compact', label: m.account_settings_appearance_density_compact() },
	{ value: 'comfortable', label: m.account_settings_appearance_density_comfortable() },
	{ value: 'spacious', label: m.account_settings_appearance_density_spacious() },
]);

const localeOptions = $derived([
	{ value: 'en', label: m.shell_language_en() },
	{ value: 'de', label: m.shell_language_de() },
	{ value: 'ru', label: m.shell_language_ru() },
]);

const timezoneOptions = $derived([
	{ value: 'UTC', label: 'UTC' },
	{ value: 'America/New_York', label: m.account_settings_locale_tz_eastern() },
	{ value: 'America/Chicago', label: m.account_settings_locale_tz_central() },
	{ value: 'America/Denver', label: m.account_settings_locale_tz_mountain() },
	{ value: 'America/Los_Angeles', label: m.account_settings_locale_tz_pacific() },
	{ value: 'Europe/London', label: 'London' },
	{ value: 'Europe/Berlin', label: 'Berlin' },
	{ value: 'Europe/Paris', label: 'Paris' },
	{ value: 'Asia/Tokyo', label: 'Tokyo' },
	{ value: 'Asia/Shanghai', label: 'Shanghai' },
	{ value: 'Australia/Sydney', label: 'Sydney' },
]);

const dateFormatOptions = $derived([
	{ value: 'relative', label: m.account_settings_locale_date_relative() },
	{ value: 'absolute', label: m.account_settings_locale_date_absolute() },
	{ value: 'iso', label: m.account_settings_locale_date_iso() },
]);

async function handleAvatarUpload() {
	const file = fileInput?.files?.[0];
	if (!file) return;

	avatarError = '';
	avatarUploading = true;

	try {
		const body = new FormData();
		body.append('avatar', file);

		const res = await fetch('?/uploadAvatar', { method: 'POST', body });
		const result = await res.json();

		if (result.type === 'failure') {
			avatarError = result.data?.avatarError ?? m.account_settings_avatar_upload_failed();
		} else {
			avatarUrl = result.data?.avatarUrl ?? avatarUrl;
		}
	} catch {
		avatarError = m.account_settings_avatar_upload_failed_retry();
	} finally {
		avatarUploading = false;
		if (fileInput) fileInput.value = '';
	}
}

async function handleAvatarRemove() {
	avatarError = '';
	avatarUploading = true;

	try {
		const res = await fetch('?/removeAvatar', { method: 'POST' });
		const result = await res.json();

		if (result.type !== 'failure') {
			avatarUrl = null;
		}
	} catch {
		avatarError = m.account_settings_avatar_remove_failed();
	} finally {
		avatarUploading = false;
	}
}
</script>
<Stack gap="6">
	{#if $formMessage}
		<Alert variant="success" title={m.account_settings_alert_saved()}>
			{#snippet children()}
				<p>{$formMessage}</p>
			{/snippet}
		</Alert>
	{/if}

	<Card>
		{#snippet header()}
			<h2 class="text-fluid-lg font-semibold">{m.account_settings_avatar_heading()}</h2>
		{/snippet}

		{#snippet children()}
			<Cluster gap="4" align="center">
				<Avatar src={avatarUrl} alt={m.account_settings_avatar_alt()} fallback={$form.displayName || '?'} size="lg" />
				<Stack gap="2">
					<Cluster gap="2">
						<FileInput
							bind:ref={fileInput}
							variant="outline"
							size="sm"
							icon=""
							label={m.account_settings_avatar_change()}
							accept="image/png,image/jpeg,image/gif,image/webp"
							loading={avatarUploading}
							onchange={handleAvatarUpload}
						/>
						{#if avatarUrl}
							<Button
								variant="ghost"
								size="sm"
								disabled={avatarUploading}
								onclick={handleAvatarRemove}
							>
								{m.account_settings_avatar_remove()}
							</Button>
						{/if}
					</Cluster>
					{#if avatarError}
						<p class="text-fluid-xs text-error" role="alert">{avatarError}</p>
					{/if}
				</Stack>
			</Cluster>
		{/snippet}
	</Card>

	<form method="POST" use:enhance>
		<Stack gap="6">
			<Card>
				{#snippet header()}
					<h2 class="text-fluid-lg font-semibold">{m.account_settings_profile_heading()}</h2>
				{/snippet}

				{#snippet children()}
					<div class="form-grid">
						<FormField label={m.account_settings_profile_display_name()} error={$errors.displayName?.[0]} required>
							{#snippet children({ fieldId, describedBy })}
								<Input
									id={fieldId}
									name="displayName"
									bind:value={$form.displayName}
									error={!!$errors.displayName}
									aria-describedby={describedBy}
								/>
							{/snippet}
						</FormField>
					</div>
				{/snippet}
			</Card>

			<Card>
				{#snippet header()}
					<h2 class="text-fluid-lg font-semibold">{m.account_settings_appearance_heading()}</h2>
				{/snippet}

				{#snippet children()}
					<Stack gap="4">
						<FormField label={m.account_settings_appearance_theme()}>
							{#snippet children(_)}
								<input type="hidden" name="theme" value={$form.theme} />
								<ToggleGroup items={themeItems} bind:value={$form.theme} />
							{/snippet}
						</FormField>

						<FormField label={m.account_settings_appearance_density()}>
							{#snippet children(_)}
								<input type="hidden" name="displayDensity" value={$form.displayDensity} />
								<ToggleGroup items={densityItems} bind:value={$form.displayDensity} />
							{/snippet}
						</FormField>

						<div class="space-y-2">
							<div class="flex items-center justify-between">
								<span class="text-fluid-sm font-medium text-fg">{m.account_settings_appearance_sidebar_width()}</span>
								<span class="text-fluid-xs text-muted">{currentWidthLabel}</span>
							</div>
							<input type="hidden" name="sidebarWidth" value={$form.sidebarWidth} />
							<Slider bind:value={sliderValue} min={160} max={320} step={40} />
						</div>
					</Stack>
				{/snippet}
			</Card>

			<Card>
				{#snippet header()}
					<h2 class="text-fluid-lg font-semibold">{m.account_settings_locale_heading()}</h2>
				{/snippet}

				{#snippet children()}
					<div class="form-grid">
						<FormField label={m.account_settings_locale_language()} error={$errors.locale?.[0]}>
							{#snippet children(_)}
								<input type="hidden" name="locale" value={$form.locale} />
								<Select options={localeOptions} bind:value={$form.locale} error={!!$errors.locale} />
							{/snippet}
						</FormField>

						<FormField label={m.account_settings_locale_timezone()} error={$errors.timezone?.[0]}>
							{#snippet children(_)}
								<input type="hidden" name="timezone" value={$form.timezone} />
								<Select options={timezoneOptions} bind:value={$form.timezone} error={!!$errors.timezone} />
							{/snippet}
						</FormField>

						<FormField label={m.account_settings_locale_date_format()} error={$errors.dateFormat?.[0]}>
							{#snippet children(_)}
								<input type="hidden" name="dateFormat" value={$form.dateFormat} />
								<Select options={dateFormatOptions} bind:value={$form.dateFormat} error={!!$errors.dateFormat} />
							{/snippet}
						</FormField>
					</div>
				{/snippet}
			</Card>

			<Card>
				{#snippet header()}
					<h2 class="text-fluid-lg font-semibold">{m.account_settings_a11y_heading()}</h2>
				{/snippet}

				{#snippet children()}
					<Stack gap="4">
						<FormField label={m.account_settings_a11y_reduce_motion()} description={m.account_settings_a11y_reduce_motion_description()}>
							{#snippet children(_)}
								<input type="hidden" name="reduceMotion" value={$form.reduceMotion ? 'on' : ''} />
								<Switch bind:checked={$form.reduceMotion} label={$form.reduceMotion ? m.account_settings_toggle_on() : m.account_settings_toggle_off()} />
							{/snippet}
						</FormField>
					</Stack>
				{/snippet}
			</Card>

			<Cluster justify="end">
				<Button type="submit" disabled={$submitting || !$tainted}>
					{#if $delayed}<Spinner size="sm" class="mr-2" />{/if}
					{$tainted ? m.account_settings_save() : m.account_settings_no_changes()}
				</Button>
			</Cluster>
		</Stack>
	</form>

	<Card>
		{#snippet header()}
			<h2 class="text-fluid-lg font-semibold">{m.workspace_controls_title()}</h2>
		{/snippet}

		{#snippet children()}
			<Stack gap="2">
				<p class="text-fluid-sm">{m.workspace_controls_account_text()}</p>
				<WorkspaceStatusMenu
					loadSession={loadLocalSession}
					locale={getLocale()}
					preferred={{ mode: deskMode, guest: false, onchoose: chooseDesk }}
					onopendesk={openLocalDesk}
				/>
			</Stack>
		{/snippet}
	</Card>
</Stack>



