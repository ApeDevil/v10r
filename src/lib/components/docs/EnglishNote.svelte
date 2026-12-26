<script lang="ts">
/** One line on a page whose text is English only, for a reader who chose another language. */
import { getLocale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { baseLocale } from '#lib/paraglide/runtime.js';
</script>

{#if getLocale() !== baseLocale}<p class="mb-4 text-muted">{m.docs_english_note()}</p>{/if}
