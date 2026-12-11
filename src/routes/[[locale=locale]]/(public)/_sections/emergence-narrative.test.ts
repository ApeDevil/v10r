import { describe, expect, it } from 'vitest';
import { locales } from '#lib/i18n/index.ts';
import { DISCIPLINE_HREFS } from './discipline-hrefs.ts';
import { EMERGENCE_CHAPTERS, EMERGENCE_VIEW, emergencePictures, plateBox } from './emergence-narrative.ts';
import { EMERGENCE_READING, emergenceStory } from './emergence-story.ts';

const pictures = emergencePictures();
const visible = (index: number) => pictures[index].nodes.filter((node) => node.opacity > 0).length;

describe('the landing spatial narrative', () => {
	it('draws one picture per chapter, the same in every build', () => {
		expect(pictures.map((picture) => picture.chapter)).toEqual([...EMERGENCE_CHAPTERS]);
		expect(emergencePictures()).toEqual(pictures);
	});

	it('keeps every node through every chapter, so the picture moves rather than swaps', () => {
		const ids = pictures[0].nodes.map((node) => node.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const picture of pictures) expect(picture.nodes.map((node) => node.id)).toEqual(ids);
	});

	it('draws edges only between nodes it shows, inside the picture', () => {
		for (const picture of pictures) {
			const shown = new Set(picture.nodes.filter((node) => node.opacity > 0).map((node) => node.id));
			for (const edge of picture.edges) {
				expect(shown.has(edge.from) && shown.has(edge.to)).toBe(true);
			}
			for (const node of picture.nodes) {
				expect(node.x).toBeGreaterThanOrEqual(0);
				expect(node.x).toBeLessThanOrEqual(EMERGENCE_VIEW.width);
				expect(node.y).toBeGreaterThanOrEqual(0);
				expect(node.y).toBeLessThanOrEqual(EMERGENCE_VIEW.height);
			}
		}
	});

	it('removes the duplicates and most links before the patterns recombine', () => {
		expect(visible(0)).toBeGreaterThan(visible(2));
		expect(pictures[2].edges.length).toBeLessThan(pictures[0].edges.length / 2);
		expect(pictures[2].limit).toBe(1);
	});

	it('ends in the gateway drawings, each node settled inside its discipline drawing', () => {
		const last = pictures.at(-1);
		expect(last?.plates).toBe(1);
		expect(last?.edges).toEqual([]);
		const frames = DISCIPLINE_HREFS.map(plateBox);
		for (const node of last?.nodes ?? []) {
			const inside = frames.some(
				(box) => node.x >= box.x && node.x <= box.x + box.width && node.y >= box.y && node.y <= box.y + box.height,
			);
			expect(inside, node.id).toBe(true);
		}
	});

	it.each(locales)('has every word in %s, and its reading covers every chapter', (locale) => {
		const story = emergenceStory(locale);
		for (const chapter of story.chapters) {
			expect(chapter.title.length).toBeGreaterThan(0);
			expect(chapter.body.length).toBeGreaterThan(80);
			expect(chapter.pictureLabel.length).toBeGreaterThan(0);
			expect(EMERGENCE_READING).toContain(`emergence-${chapter.id}-body`);
		}
		expect(story.after).toBe('home-disciplines-title');
	});
});
