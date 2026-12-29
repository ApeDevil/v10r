import { expect, it } from 'vitest';
import { byteText } from './byte-text.ts';

it('writes sizes with the right word in each language', () => {
	expect([0, 1, 11].map((bytes) => byteText(bytes, 'en'))).toEqual(['0 bytes', '1 byte', '11 bytes']);
	expect(byteText(11, 'de')).toBe('11 Byte');
	expect([1, 3, 11].map((bytes) => byteText(bytes, 'ru'))).toEqual(['1 байт', '3 байта', '11 байт']);
	expect(byteText(1_500_000, 'en')).toBe('1.5 MB');
});
