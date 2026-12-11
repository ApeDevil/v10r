export type FontCategory = 'sans-serif' | 'serif' | 'monospace' | 'display';

export interface FontFamily {
	/** Exact name Google Fonts expects (e.g., "Inter", "Playfair Display") */
	family: string;
	category: FontCategory;
	weights: number[];
	variable: boolean;
	fallback: string;
	/** Short description — why this font is in the catalog */
	note: string;
}

export type FontLoadState = 'idle' | 'loading' | 'loaded' | 'error';

export interface FontPairing {
	name: string;
	heading: string;
	body: string;
	description: string;
}
