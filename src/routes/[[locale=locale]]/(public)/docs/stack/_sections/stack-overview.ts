import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

export interface StackZone {
	name: string;
	capabilities: Array<{ icon: string; label: string; desc: string }>;
}

export interface StackOverview {
	title: string;
	subtitle: string;
	zones: StackZone[];
}

export function stackOverview(locale: Locale): StackOverview {
	const opts = { locale };
	return {
		title: m.docs_stack_overview_title({}, opts),
		subtitle: m.docs_stack_overview_subtitle({}, opts),
		zones: [
			{
				name: m.docs_stack_overview_zone_runtime({}, opts),
				capabilities: [
					{ icon: 'i-lucide-zap', label: m.docs_stack_overview_cap_runtime_label({}, opts), desc: 'Bun' },
					{
						icon: 'i-lucide-container',
						label: m.docs_stack_overview_cap_containers_label({}, opts),
						desc: 'Podman (rootless)',
					},
					{
						icon: 'i-lucide-rocket',
						label: m.docs_stack_overview_cap_deployment_label({}, opts),
						desc: 'Container / Serverless',
					},
				],
			},
			{
				name: m.docs_stack_overview_zone_structure({}, opts),
				capabilities: [
					{ icon: 'i-lucide-blocks', label: m.docs_stack_overview_cap_framework_label({}, opts), desc: 'SvelteKit 3' },
					{
						icon: 'i-lucide-sparkles',
						label: m.docs_stack_overview_cap_reactive_ui_label({}, opts),
						desc: 'Svelte 5 runes',
					},
					{ icon: 'i-lucide-check-check', label: m.docs_stack_overview_cap_lint_label({}, opts), desc: 'Biome' },
				],
			},
			{
				name: m.docs_stack_overview_zone_data({}, opts),
				capabilities: [
					{
						icon: 'i-lucide-database',
						label: m.docs_stack_overview_cap_relational_db_label({}, opts),
						desc: 'PostgreSQL via Neon',
					},
					{ icon: 'i-lucide-share-2', label: m.docs_stack_overview_cap_graph_db_label({}, opts), desc: 'Neo4j Aura' },
					{ icon: 'i-lucide-layers', label: m.docs_stack_overview_cap_orm_label({}, opts), desc: 'Drizzle' },
					{ icon: 'i-lucide-cloud', label: m.docs_stack_overview_cap_storage_label({}, opts), desc: 'Cloudflare R2' },
				],
			},
			{
				name: m.docs_stack_overview_zone_interface({}, opts),
				capabilities: [
					{ icon: 'i-lucide-paintbrush', label: m.docs_stack_overview_cap_atomic_css_label({}, opts), desc: 'UnoCSS' },
					{ icon: 'i-lucide-component', label: m.docs_stack_overview_cap_headless_ui_label({}, opts), desc: 'Bits UI' },
					{ icon: 'i-lucide-box', label: m.docs_stack_overview_cap_3d_label({}, opts), desc: 'Three.js + Threlte' },
				],
			},
			{
				name: m.docs_stack_overview_zone_behavior({}, opts),
				capabilities: [
					{ icon: 'i-lucide-shield', label: m.docs_stack_overview_cap_auth_label({}, opts), desc: 'Better Auth' },
					{
						icon: 'i-lucide-file-check',
						label: m.docs_stack_overview_cap_forms_label({}, opts),
						desc: 'Superforms + Valibot',
					},
					{ icon: 'i-lucide-languages', label: m.docs_stack_overview_cap_i18n_label({}, opts), desc: 'Paraglide' },
				],
			},
			{
				name: m.docs_stack_overview_zone_intelligence({}, opts),
				capabilities: [
					{ icon: 'i-lucide-brain', label: m.docs_stack_overview_cap_llm_label({}, opts), desc: 'Vercel AI SDK' },
					{
						icon: 'i-lucide-network',
						label: m.docs_stack_overview_cap_graph_rag_label({}, opts),
						desc: 'Recursive retrieval',
					},
				],
			},
		],
	};
}
