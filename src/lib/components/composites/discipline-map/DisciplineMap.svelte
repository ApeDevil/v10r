<script lang="ts">
import { localizeHref } from '#lib/i18n/index.ts';
import { type DisciplineHref, disciplines } from '#lib/nav/disciplines.ts';
import * as m from '#lib/paraglide/messages.js';
import { StationRow } from '../station-row/index.ts';

let { current }: { current: DisciplineHref } = $props();

const NUMERALS = ['I', 'II', 'III', 'IV', 'V'] as const;

const stations = disciplines.map(({ href, label, icon }, index) => ({
	href: localizeHref(href),
	label: label(),
	icon,
	numeral: NUMERALS[index],
}));
</script>

<StationRow {stations} current={localizeHref(current)} label={m.nav_disciplines()} />
