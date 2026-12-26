import { inflateRawSync } from 'node:zlib';
import type { DirectoryListing } from '../../../../../pattern-library/excerpt.ts';

export interface CitedDirectory extends DirectoryListing {
	served: boolean;
}

export interface ExcerptSnapshot {
	/** `registryDigest(REGISTRY)` of the registry the snapshot was built from. */
	registryDigest: string;
	directories: Record<string, CitedDirectory>;
	/** Raw deflate in base64, one entry per file, so a request unpacks only the file it reads. */
	files: Record<string, string>;
}

export const unpackExcerpt = (packed: string): string => inflateRawSync(Buffer.from(packed, 'base64')).toString('utf8');
