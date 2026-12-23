/** Paraglide message functions are () => string. Storing the function reference lets
 *  consumers call `item.label()` at render time and pick up the current locale. */
export type LabelFn = () => string;

export interface NavChild {
	href: string;
	label: LabelFn;
	/**
	 * The direction this child belongs to. Consecutive children sharing a group
	 * render under one heading row in the flyout and the drawer accordion — rows
	 * stay rows, nothing nests, so a long list becomes scannable without a click.
	 */
	group?: LabelFn;
	/** Search terms a reader uses that the label does not carry (product names like "PowerPoint"). */
	keywords?: readonly string[];
}

export interface NavItem {
	href: string;
	label: LabelFn;
	/** UnoCSS icon class (e.g., 'i-lucide-home') */
	icon: string;
	/** Search terms a reader uses that the label does not carry. */
	keywords?: readonly string[];
	children?: NavChild[];
	/** The menu group the entry opens or continues: consecutive entries sharing it read as one group. */
	group: LabelFn;
}

/**
 * One tab of a section's own navigation (the account area, an admin section): identity is the
 * `href`, display is `label` and `icon`. Who may see the section is decided by its route guard,
 * never by this entry.
 */
export interface SectionTab {
	href: string;
	label: LabelFn;
	icon?: string;
	/** Active only on this exact path, not below it: an overview tab whose siblings live under its path. */
	exact?: boolean;
}

/** Whether `tab` is the current one for a de-localized `path`. */
export function sectionTabActive(path: string, tab: Pick<SectionTab, 'href' | 'exact'>): boolean {
	const trimmed = path.length > 1 ? path.replace(/\/$/, '') : path;
	return tab.exact ? trimmed === tab.href : trimmed === tab.href || trimmed.startsWith(`${tab.href}/`);
}
