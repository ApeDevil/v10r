/** What a browser draws, by the ending of the file. HEIC is kept with the notes although only Safari draws it. */
const PICTURE_TYPES: Readonly<Record<string, string>> = {
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.gif': 'image/gif',
	'.webp': 'image/webp',
	'.avif': 'image/avif',
	'.svg': 'image/svg+xml',
	'.bmp': 'image/bmp',
	'.heic': 'image/heic',
};

export const PICTURE_ENDINGS = Object.keys(PICTURE_TYPES);

/** The ending of a picture as this site knows it, null for any other file. */
export const pictureEnding = (path: string): string | null =>
	PICTURE_ENDINGS.find((ending) => path.toLowerCase().endsWith(ending)) ?? null;

export const pictureType = (path: string): string => PICTURE_TYPES[pictureEnding(path) ?? ''] ?? '';
