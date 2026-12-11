/** A single property definition for PropsTable */
export interface PropDef {
	name: string;
	type: string;
	default?: string;
	required?: boolean;
	description: string;
}

/** Pre-highlighted code block data (from server-side Shiki) */
export interface HighlightedCode {
	/** Shiki-generated HTML with dual-theme CSS variables */
	html: string;
	language: string;
	filename?: string;
}

export interface ComponentDoc {
	name: string;
	description?: string;
	props?: PropDef[];
	source?: HighlightedCode;
	usage?: HighlightedCode;
	/** Markdown-formatted notes */
	notes?: string;
}
