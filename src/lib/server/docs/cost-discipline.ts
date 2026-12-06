/**
 * The Cost-Efficient Design discipline as the `/ced` page shows it: the credo, the cost model and
 * the seven questions grouped by the credo's four steps.
 *
 * Read from the canonical page, `docs/foundation/cost-efficient-design.md`, never written a second
 * time: the page is the method, and this only lifts its parts out so they can be laid out. A page
 * whose structure no longer reads (no credo, not seven questions, a step without questions) throws,
 * so a public page that disagrees with its source fails the build instead of shipping.
 */
import { getRawMarkdown } from './manifest';

export const COST_DISCIPLINE_SOURCE = 'docs/foundation/cost-efficient-design.md';

/** One of the seven questions, in its place in the order. */
export interface CostQuestion {
	/** 1–7: an answer higher up removes the need for the ones below it. */
	position: number;
	/** The question's name: Elimination, Reuse, … */
	name: string;
	question: string;
	/** The canonical page's one or two sentences after the question. */
	answer: string;
}

/** A step of the credo (eliminate, minimize, bound, verify) and the questions it is made of. */
export interface CostStep {
	step: string;
	questions: CostQuestion[];
}

/** One growth class of cost complexity: how an operation's cost grows with demand. */
export interface CostGrowth {
	growth: string;
	meaning: string;
	example: string;
	/** The page calls this class a defect, not a cost. */
	defect: boolean;
}

export interface CostDiscipline {
	credo: string;
	/** The cost of an operation, as the canonical page writes it. */
	model: string;
	/** The growth classes, from no run-time work to amplified on failure. */
	growth: CostGrowth[];
	steps: CostStep[];
}

const QUESTION_COUNT = 7;

/** The text of one `## ` section, without its heading; '' when the heading is not there. */
function section(markdown: string, heading: string): string {
	const start = markdown.indexOf(`\n## ${heading}\n`);
	if (start < 0) return '';
	const body = markdown.slice(start + heading.length + 5);
	const end = body.search(/\n## /);
	return end < 0 ? body : body.slice(0, end);
}

/** Markdown inline code and emphasis read as plain text; whitespace collapsed. */
function plain(text: string): string {
	return text
		.replace(/`([^`]*)`/g, '$1')
		.replace(/\*\*([^*]*)\*\*/g, '$1')
		.replace(/\s+/g, ' ')
		.trim();
}

function credoOf(markdown: string): string {
	const quote = markdown
		.split('\n')
		.filter((line) => line.startsWith('>'))
		.map((line) => line.replace(/^>\s?/, ''))
		.join(' ');
	return plain(quote.match(/\*\*([^*]+)\*\*/)?.[1] ?? '');
}

function modelOf(markdown: string): string {
	return (
		section(markdown, 'The model')
			.match(/```\n([^`]+?)\n```/)?.[1]
			?.trim() ?? ''
	);
}

const COUNT_WORDS: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5 };

/** The growth table under the model; the closing "The last N are defects" marks its last N rows. */
function growthOf(markdown: string): CostGrowth[] {
	const body = section(markdown, 'The model');
	const table = body.slice(body.indexOf('| Growth |'));
	const rows = table
		.split('\n')
		.filter((line) => line.startsWith('|'))
		.slice(2)
		.map((line) =>
			line
				.slice(1, -1)
				.split('|')
				.map((cell) => plain(cell)),
		);
	const defects = COUNT_WORDS[body.match(/The last (\w+) are defects/)?.[1] ?? ''] ?? 0;
	return rows.map(([growth = '', meaning = '', example = ''], index) => ({
		growth,
		meaning,
		example,
		defect: index >= rows.length - defects,
	}));
}

function questionsOf(markdown: string): CostQuestion[] {
	const items = section(markdown, 'The seven questions, in order')
		.split(/\n(?=\d+\. )/)
		.filter((item) => /^\d+\. /.test(item.trim()));
	return items.map((item) => {
		const match = item.trim().match(/^(\d+)\. \*\*([^.]+)\. ([^*]+)\*\*\s*([\s\S]*)$/);
		if (!match)
			throw new Error(`${COST_DISCIPLINE_SOURCE}: a question no longer reads as "N. **Name. Question?** answer"`);
		return { position: Number(match[1]), name: match[2], question: plain(match[3]), answer: plain(match[4]) };
	});
}

/** "eliminate (1), minimize (2–4: …), bound (5–6: …), verify (7)" → each step's first and last question. */
function stepRangesOf(markdown: string): { step: string; first: number; last: number }[] {
	const sentence = markdown.match(/read in four steps: ([^\n]+(?:\n[^\n]+)*?)\.\n/)?.[1] ?? '';
	return [...sentence.matchAll(/(\w+) \((\d)(?:–(\d))?/g)].map(([, step, first, last]) => ({
		step,
		first: Number(first),
		last: Number(last ?? first),
	}));
}

/** The discipline read from the canonical page's markdown. Throws when the page no longer reads. */
export function readCostDiscipline(markdown: string): CostDiscipline {
	const credo = credoOf(markdown);
	const model = modelOf(markdown);
	const questions = questionsOf(markdown);
	const growth = growthOf(markdown);
	if (!credo) throw new Error(`${COST_DISCIPLINE_SOURCE}: the credo is missing`);
	if (!model) throw new Error(`${COST_DISCIPLINE_SOURCE}: the cost model is missing`);
	if (growth.length === 0 || growth.some((row) => !row.growth || !row.meaning) || !growth.some((row) => row.defect))
		throw new Error(`${COST_DISCIPLINE_SOURCE}: the growth classes no longer read`);
	if (questions.length !== QUESTION_COUNT || questions.some((question, index) => question.position !== index + 1))
		throw new Error(`${COST_DISCIPLINE_SOURCE}: expected the questions 1–${QUESTION_COUNT} in order`);

	const steps = stepRangesOf(markdown).map(({ step, first, last }) => ({
		step,
		questions: questions.filter((question) => question.position >= first && question.position <= last),
	}));
	const grouped = steps.flatMap((step) => step.questions.map((question) => question.position));
	if (steps.some((step) => step.questions.length === 0) || grouped.join() !== questions.map((q) => q.position).join())
		throw new Error(`${COST_DISCIPLINE_SOURCE}: the credo's steps no longer cover the seven questions once, in order`);

	return { credo, model, growth, steps };
}

/** The discipline as the canonical page states it now. */
export function costDiscipline(): CostDiscipline {
	const markdown = getRawMarkdown(COST_DISCIPLINE_SOURCE);
	if (markdown === null) throw new Error(`${COST_DISCIPLINE_SOURCE} is not in the docs bundle`);
	return readCostDiscipline(markdown);
}
