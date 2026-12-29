import { describe, expect, it } from 'vitest';
import { proseLanguage } from './prose-language.ts';

describe('proseLanguage', () => {
	it.each([
		['en', 'Static delivery means the page is built once, as a file, so a visit runs no server code.'],
		['de', 'Die Seite wird einmal als Datei gebaut, deshalb führt ein Besuch keinen Servercode aus.'],
		['ru', 'Страница собирается один раз как файл, поэтому посещение не запускает код на сервере.'],
	])('recognises %s', (language, text) => {
		expect(proseLanguage(text)).toBe(language);
	});

	it('keeps the language of a sentence full of English names', () => {
		expect(proseLanguage('Das Pattern Static Delivery ist der Default für jede Public Page, auch im Edge Cache.')).toBe(
			'de',
		);
		expect(
			proseLanguage('Паттерн Static Delivery описан в документации и включён по умолчанию для Public Pages.'),
		).toBe('ru');
	});

	it.each([
		['too little to tell', 'Installation'],
		['nothing', ''],
		['names only', 'SvelteKit Drizzle Neon Vercel Upstash'],
		['another Latin language', 'La page est construite une seule fois, donc une visite ne lance aucun code serveur.'],
		['another Cyrillic language', 'Сторінка збирається один раз як файл, і відвідування її не запускає код.'],
		['as much of one as of the other', 'The page is built. Die Seite ist gebaut.'],
	])('leaves %s undecided', (_, text) => {
		expect(proseLanguage(text)).toBeUndefined();
	});
});
