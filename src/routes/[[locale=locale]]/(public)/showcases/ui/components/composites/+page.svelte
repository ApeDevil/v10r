<script lang="ts">
import { SectionList } from '#lib/components/composites/index.ts';
import * as m from '#lib/paraglide/messages.js';
import ContentSection from '../_sections/ContentSection.svelte';
import FeedbackSection from '../_sections/FeedbackSection.svelte';
import GalleryCardSection from '../_sections/GalleryCardSection.svelte';
import NavigationSection from '../_sections/NavigationSection.svelte';

const sections = $derived([
	{ id: 'comp-feedback', label: m.showcase_ui_composites_section_feedback() },
	{ id: 'comp-content', label: m.showcase_ui_composites_section_content() },
	{ id: 'comp-navigation', label: m.showcase_ui_composites_section_navigation() },
	{ id: 'comp-gallery-card', label: 'Gallery Card' },
]);
</script>
<SectionList {sections} />

<main class="content">
	<FeedbackSection />
	<ContentSection />
	<NavigationSection />
	<GalleryCardSection />
</main>
