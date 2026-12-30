import { strFromU8, type UnzipFileFilter, unzipSync } from 'fflate';

/** `protected` also covers the formats before 2007, which the same container holds. */
export type OfficeFileProblem = 'protected' | 'damaged' | 'too-large';

export class OfficeFileError extends Error {
	readonly problem: OfficeFileProblem;
	constructor(problem: OfficeFileProblem) {
		super(problem);
		this.problem = problem;
	}
}

/** A small file can unpack to a huge one. */
export const MOST_UNPACKED_BYTES = 60_000_000;

const COMPOUND_FILE = [0xd0, 0xcf, 0x11, 0xe0];

/**
 * The XML parts for which `wants` holds, as text by name. Each is unpacked into no more room than the archive states, and
 * all of them state no more than `most`.
 */
export function unpackOfficeFile(
	content: Uint8Array,
	wants: (name: string) => boolean,
	most = MOST_UNPACKED_BYTES,
): ReadonlyMap<string, string> {
	if (COMPOUND_FILE.every((byte, at) => content[at] === byte)) throw new OfficeFileError('protected');
	let bytes = 0;
	const filter: UnzipFileFilter = ({ name, originalSize }) => {
		if (!wants(name)) return false;
		bytes += originalSize;
		if (bytes > most) throw new OfficeFileError('too-large');
		return true;
	};
	try {
		const parts = Object.entries(unzipSync(content, { filter }));
		return new Map(parts.map(([name, part]) => [name, strFromU8(part)]));
	} catch (error) {
		throw error instanceof OfficeFileError ? error : new OfficeFileError('damaged');
	}
}

export const relationsOf = (name: string) => name.replace(/([^/]+)$/, '_rels/$1.rels');
