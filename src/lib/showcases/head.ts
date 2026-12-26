import type { ShowcaseDocLink } from './catalog/registry.ts';

export interface ShowcaseTabRow {
	ariaLabel: string;
	tabs: { label: string; href: string; exact?: boolean }[];
}

export interface ShowcaseHead {
	title: string;
	breadcrumbs: { label: string; href?: string }[];
	see: string;
	use: string;
	first: string;
	docs: ShowcaseDocLink[];
	pattern: { id: string; title: string } | null;
	tabRows: ShowcaseTabRow[];
}
