<script lang="ts">
import { localizeHref } from '#lib/i18n/index.ts';
import { type DisciplineHref, disciplines } from '#lib/nav/disciplines.ts';
import * as m from '#lib/paraglide/messages.js';
import { StationRow } from '../station-row/index.ts';

let { current }: { current: DisciplineHref } = $props();

const stations = disciplines.map(({ href, label, icon }) => ({ href: localizeHref(href), label: label(), icon }));
</script>

<StationRow {stations} current={localizeHref(current)} label={m.nav_disciplines()} />
