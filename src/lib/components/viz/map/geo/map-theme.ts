/** CartoDB tile style URLs for light/dark modes */
export const CARTO_VOYAGER = 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json';
export const CARTO_DARK_MATTER = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

/**
 * Fetch a CartoDB style and rewrite all `tiles(-*).basemaps.cartocdn.com`
 * URLs to `basemaps.cartocdn.com`. Some browsers / privacy extensions block
 * the `tiles.*` subdomain while the main domain serves the same content.
 *
 * Also resolves vector source TileJSON (`"url"` field) and inlines the tile
 * URLs so MapLibre never fetches the blocked TileJSON endpoint itself.
 *
 * Maps on one page ask at the same moment, so the pending load is what they share.
 */
const styles = new Map<string, Promise<object>>();

const TILES_RE = /https:\/\/tiles(-[a-d])?\.basemaps\.cartocdn\.com/g;
const rewriteUrl = (s: string) => s.replace(TILES_RE, 'https://basemaps.cartocdn.com');

export async function fetchRewrittenStyle(url: string): Promise<object> {
	let style = styles.get(url);
	if (!style) {
		style = loadStyle(url);
		styles.set(url, style);
		style.catch(() => styles.delete(url));
	}
	return structuredClone(await style);
}

async function loadStyle(url: string): Promise<object> {
	const res = await fetch(url);
	if (!res.ok) throw new Error(`Failed to fetch map style: ${res.status}`);
	const style = JSON.parse(rewriteUrl(await res.text()));

	if (style.sources) {
		await Promise.all(
			Object.values(style.sources as Record<string, Record<string, unknown>>).map(
				async (src: Record<string, unknown>) => {
					if (src.type === 'vector' && typeof src.url === 'string' && !src.tiles) {
						try {
							const tj = await (await fetch(rewriteUrl(src.url))).json();
							src.tiles = (tj.tiles as string[]).map(rewriteUrl);
							if (tj.minzoom != null) src.minzoom = tj.minzoom;
							if (tj.maxzoom != null) src.maxzoom = tj.maxzoom;
							if (tj.attribution) src.attribution = tj.attribution;
							delete src.url;
						} catch {
							/* fall back to url */
						}
					}
				},
			),
		);
	}

	return style;
}
