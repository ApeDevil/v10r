const LOCAL_HEADER = 0x04034b50;
const DIRECTORY_ENTRY = 0x02014b50;
const DIRECTORY_END = 0x06054b50;
const LOCAL_HEADER_BYTES = 30;
const DIRECTORY_ENTRY_BYTES = 46;
const DIRECTORY_END_BYTES = 22;
const VERSION = 20;
const NAMES_ARE_UTF8 = 0x0800;
const ENCRYPTED = 0x0001;
const STORED = 0;
const MAX_NAME_BYTES = 1000;
/** From here on a ZIP needs its 64-bit form, which this neither writes nor reads. */
const MAX_FILES = 0xffff - 1;
const MAX_ZIP_BYTES = 0xffff_ffff - 1;

export type ZipProblem = 'not-a-zip' | 'damaged' | 'repacked' | 'too-large';

export class ZipProblemError extends Error {
	readonly problem: ZipProblem;

	constructor(problem: ZipProblem) {
		super(problem);
		this.problem = problem;
	}
}

function crcTable() {
	return Uint32Array.from({ length: 256 }, (_, byte) => {
		let value = byte;
		for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
		return value;
	});
}

let table: Uint32Array | undefined;

export function crc32(content: Uint8Array): number {
	table ??= crcTable();
	let crc = 0xffffffff;
	for (const byte of content) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
	return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(at: Date) {
	const year = Math.min(Math.max(at.getFullYear(), 1980), 2107);
	return {
		date: ((year - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate(),
		time: (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1),
	};
}

/** Writes little-endian fields one after the other: `[bytes, value]`. */
function record(fields: readonly (readonly [2 | 4, number])[]): Uint8Array<ArrayBuffer> {
	const view = new DataView(new ArrayBuffer(fields.reduce((bytes, [size]) => bytes + size, 0)));
	let at = 0;
	for (const [size, value] of fields) {
		if (size === 2) view.setUint16(at, value, true);
		else view.setUint32(at, value, true);
		at += size;
	}
	return new Uint8Array(view.buffer);
}

export interface StoredZipWriter {
	add(name: string, content: Uint8Array): void;
	finish(): Blob;
}

/**
 * A ZIP without compression, so opening one can never unpack to more than its own size, and one file in it can be read
 * without the rest. Finished files go into a `Blob`, which a browser may move out of memory.
 */
export function createStoredZip(at: Date): StoredZipWriter {
	const { date, time } = dosDateTime(at);
	const parts: Blob[] = [];
	const directory: Uint8Array<ArrayBuffer>[] = [];
	let files = 0;
	let offset = 0;
	let directoryBytes = 0;

	return {
		add(name, content) {
			const nameBytes = new TextEncoder().encode(name);
			const next = offset + LOCAL_HEADER_BYTES + nameBytes.length + content.length;
			directoryBytes += DIRECTORY_ENTRY_BYTES + nameBytes.length;
			if (files >= MAX_FILES || next + directoryBytes + DIRECTORY_END_BYTES > MAX_ZIP_BYTES)
				throw new ZipProblemError('too-large');
			const described = [
				[2, VERSION],
				[2, NAMES_ARE_UTF8],
				[2, STORED],
				[2, time],
				[2, date],
				[4, crc32(content)],
				[4, content.length],
				[4, content.length],
				[2, nameBytes.length],
				[2, 0],
			] as const;
			parts.push(new Blob([record([[4, LOCAL_HEADER], ...described]), nameBytes, content.slice()]));
			directory.push(
				record([[4, DIRECTORY_ENTRY], [2, VERSION], ...described, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]),
				nameBytes,
			);
			offset = next;
			files += 1;
		},
		finish: () =>
			new Blob(
				[
					...parts,
					...directory,
					record([
						[4, DIRECTORY_END],
						[2, 0],
						[2, 0],
						[2, files],
						[2, files],
						[4, directoryBytes],
						[4, offset],
						[2, 0],
					]),
				],
				{ type: 'application/zip' },
			),
	};
}

const viewOf = async (part: Blob) => new DataView(await part.arrayBuffer());

/**
 * The files of a ZIP by name, none of them read yet. It accepts only what cannot surprise: whole, uncompressed, not
 * encrypted, every name once, and no two files sharing bytes. Names are as found and may be unsafe.
 */
export async function readStoredZip(zip: Blob, maxFiles: number): Promise<Map<string, Blob>> {
	const fail = (problem: ZipProblem) => new ZipProblemError(problem);
	if (zip.size < DIRECTORY_END_BYTES) throw fail('not-a-zip');
	if ((await viewOf(zip.slice(0, 4))).getUint32(0, true) !== LOCAL_HEADER) throw fail('not-a-zip');
	const endAt = zip.size - DIRECTORY_END_BYTES;
	const end = await viewOf(zip.slice(endAt));
	if (end.getUint32(0, true) !== DIRECTORY_END) throw fail('damaged');
	const count = end.getUint16(10, true);
	const directoryBytes = end.getUint32(12, true);
	const directoryAt = end.getUint32(16, true);
	if (count > maxFiles) throw fail('too-large');
	const isWhole = end.getUint16(8, true) === count && directoryAt + directoryBytes === endAt;
	if (!isWhole || directoryBytes > count * (DIRECTORY_ENTRY_BYTES + MAX_NAME_BYTES)) throw fail('damaged');

	const directory = await viewOf(zip.slice(directoryAt, endAt));
	const names = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
	const found: { name: string; offset: number; size: number }[] = [];
	let at = 0;
	for (let entry = 0; entry < count; entry++) {
		if (at + DIRECTORY_ENTRY_BYTES > directoryBytes || directory.getUint32(at, true) !== DIRECTORY_ENTRY)
			throw fail('damaged');
		const nameBytes = directory.getUint16(at + 28, true);
		const nameAt = at + DIRECTORY_ENTRY_BYTES;
		const next = nameAt + nameBytes + directory.getUint16(at + 30, true) + directory.getUint16(at + 32, true);
		if (next > directoryBytes) throw fail('damaged');
		const size = directory.getUint32(at + 24, true);
		if (directory.getUint16(at + 8, true) & ENCRYPTED || directory.getUint16(at + 10, true) !== STORED)
			throw fail('repacked');
		if (directory.getUint32(at + 20, true) !== size) throw fail('damaged');
		try {
			const name = names.decode(new Uint8Array(directory.buffer, nameAt, nameBytes));
			found.push({ name, offset: directory.getUint32(at + 42, true), size });
		} catch {
			throw fail('damaged');
		}
		at = next;
	}
	if (at !== directoryBytes) throw fail('damaged');

	const files = new Map<string, Blob>();
	let free = 0;
	for (const { name, offset, size } of found.sort((a, b) => a.offset - b.offset)) {
		if (offset < free || offset + LOCAL_HEADER_BYTES > directoryAt || files.has(name)) throw fail('damaged');
		const header = await viewOf(zip.slice(offset, offset + LOCAL_HEADER_BYTES));
		if (header.getUint32(0, true) !== LOCAL_HEADER) throw fail('damaged');
		const start = offset + LOCAL_HEADER_BYTES + header.getUint16(26, true) + header.getUint16(28, true);
		free = start + size;
		if (free > directoryAt) throw fail('damaged');
		files.set(name, zip.slice(start, free));
	}
	return files;
}
