import { unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { crc32, createStoredZip, readStoredZip, ZipProblemError } from './stored-zip.ts';

const utf8 = (text: string) => new TextEncoder().encode(text);
const zipOf = (files: Record<string, string>) => {
	const zip = createStoredZip(new Date(2026, 11, 27, 14, 5, 10));
	for (const [name, text] of Object.entries(files)) zip.add(name, utf8(text));
	return zip.finish();
};
const bytesOf = async (zip: Blob) => new Uint8Array(await zip.arrayBuffer());
const FILES = { 'a.md': 'first', 'empty.md': '', 'Grüße/日本.md': 'second' };

async function problemOf(zip: Blob, maxFiles = 10) {
	try {
		await readStoredZip(zip, maxFiles);
		return 'read';
	} catch (error) {
		if (error instanceof ZipProblemError) return error.problem;
		throw error;
	}
}

/** Offsets of a field in the directory entry of the first file, and in the record at the end. */
const inDirectory = (bytes: Uint8Array, field: number) =>
	new DataView(bytes.buffer).getUint32(bytes.length - 6, true) + field;
const inEnd = (bytes: Uint8Array, field: number) => bytes.length - 22 + field;

async function patched(at: (bytes: Uint8Array) => number, value: number, size: 2 | 4 = 2) {
	const bytes = await bytesOf(zipOf(FILES));
	const view = new DataView(bytes.buffer);
	if (size === 2) view.setUint16(at(bytes), value, true);
	else view.setUint32(at(bytes), value, true);
	return new Blob([bytes]);
}

it('has the checksum every ZIP program expects', () => {
	expect(crc32(utf8('123456789'))).toBe(0xcbf43926);
});

it('comes back file by file, and opens in another program', async () => {
	const zip = zipOf(FILES);
	const read = await readStoredZip(zip, 3);
	const texts = await Promise.all([...read].map(async ([name, content]) => [name, await content.text()]));
	expect(Object.fromEntries(texts)).toEqual(FILES);
	const elsewhere = unzipSync(await bytesOf(zip));
	expect(
		Object.fromEntries(Object.entries(elsewhere).map(([name, bytes]) => [name, new TextDecoder().decode(bytes)])),
	).toEqual(FILES);
});

describe('a ZIP that is not whole and plain is refused', () => {
	it('in its form', async () => {
		const whole = await bytesOf(zipOf(FILES));
		expect(await problemOf(new Blob(['']))).toBe('not-a-zip');
		expect(await problemOf(new Blob(['# a document that is no archive at all']))).toBe('not-a-zip');
		expect(await problemOf(new Blob([whole.slice(0, -1)]))).toBe('damaged');
		expect(await problemOf(new Blob([whole.slice(0, 60)]))).toBe('damaged');
		expect(await problemOf(new Blob([whole, 'more']))).toBe('damaged');
		expect(await problemOf(new Blob([whole]), 2)).toBe('too-large');
		expect(await problemOf(new Blob([whole]), 3)).toBe('read');
	});

	it('when compressed, so it cannot grow while it is opened', async () => {
		const bomb = zipSync({ 'a.md': new Uint8Array(1_000_000) }, { level: 9 });
		expect(bomb.length).toBeLessThan(3000);
		expect(await problemOf(new Blob([bomb.slice()]))).toBe('repacked');
	});

	it.each([
		['encryption', (bytes: Uint8Array) => inDirectory(bytes, 8), 0x0801, 2, 'repacked'],
		['another method', (bytes: Uint8Array) => inDirectory(bytes, 10), 8, 2, 'repacked'],
		['two different sizes', (bytes: Uint8Array) => inDirectory(bytes, 24), 9_999_999, 4, 'damaged'],
		['a file on top of another', (bytes: Uint8Array) => inDirectory(bytes, 42), 35 + 5, 4, 'damaged'],
		['an offset outside', (bytes: Uint8Array) => inDirectory(bytes, 42), 0xffff_0000, 4, 'damaged'],
		['a name longer than the directory', (bytes: Uint8Array) => inDirectory(bytes, 28), 60_000, 2, 'damaged'],
		['more files than it lists', (bytes: Uint8Array) => inEnd(bytes, 10), 4, 2, 'damaged'],
		['a directory outside', (bytes: Uint8Array) => inEnd(bytes, 16), 0xffff_0000, 4, 'damaged'],
	] as const)('with %s', async (_, at, value, size, problem) => {
		expect(await problemOf(await patched(at, value, size))).toBe(problem);
	});

	it('when a name appears twice', async () => {
		const zip = createStoredZip(new Date());
		zip.add('a.md', utf8('one'));
		zip.add('a.md', utf8('two'));
		expect(await problemOf(zip.finish())).toBe('damaged');
	});
});
