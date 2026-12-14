import { getRawMarkdown } from './manifest';
import { markdownSection, markdownTable, plainText } from './markdown-sections';

export const ASSURANCE_SOURCE = 'docs/foundation/software-assurance.md';
export const FORMAL_VERIFICATION_SOURCE = 'docs/blueprint/testing/formal-verification.md';

export interface AssuranceTerm {
	term: string;
	question: string;
	answeredBy: string;
	doesNotShow: string;
}

export type AssuranceQuestion = 'verification' | 'validation' | 'both';

export interface AssuranceEvidenceRow {
	evidence: string;
	question: AssuranceQuestion;
	/** A repository path or a command, as the doctrine writes it. */
	heldBy: string;
	covers: string;
	leavesOpen: string;
}

export interface InvariantEvidenceRow {
	evidence: string;
	says: string;
	leavesOpen: string;
}

export interface RiskFactor {
	factor: string;
	question: string;
	raisesWhen: string;
}

export interface RiskExample {
	change: string;
	reading: string;
	sufficient: string;
	residual: string;
}

export interface LadderRung {
	rung: string;
	adds: string;
	earnsWhen: string;
}

/** A numbered step whose lead sentence is bold in the source. */
export interface DoctrineStep {
	lead: string;
	detail: string;
}

export interface FormalPart {
	part: string;
	is: string;
	goesWrong: string;
}

export interface FormalAlternative {
	approach: string;
	preferWhen: string;
}

export interface AssuranceDoctrine {
	credo: string;
	intro: string[];
	terms: AssuranceTerm[];
	limits: string[];
	evidence: AssuranceEvidenceRow[];
	maturity: string[];
	invariant: { prose: string[]; evidence: InvariantEvidenceRow[]; verdict: string[] };
	risk: {
		credo: string;
		prose: string[];
		factors: RiskFactor[];
		examples: RiskExample[];
		ladder: LadderRung[];
		guide: DoctrineStep[];
		residual: string[];
		bypass: string[];
	};
	formal: {
		intro: string[];
		parts: FormalPart[];
		earns: string[];
		not: string[];
		alternatives: FormalAlternative[];
		steps: DoctrineStep[];
		lean: string[];
	};
}

function blocksOf(body: string): string[] {
	return body
		.split(/\n\s*\n/)
		.map((block) => block.trim())
		.filter(Boolean);
}

function isProse(block: string): boolean {
	return !/^(\||>|#|---|\d+\. |- )/.test(block);
}

function proseOf(blocks: string[]): string[] {
	return blocks.filter(isProse).map(plainText);
}

function quoteOf(body: string): string {
	const quote = blocksOf(body).find((block) => block.startsWith('>'));
	return quote ? plainText(quote.replace(/^>\s?/gm, ' ').replace(/\*\*/g, '')) : '';
}

function listOf(body: string, marker: RegExp): string[] {
	return body
		.split('\n')
		.reduce<string[]>((items, line) => {
			if (marker.test(line)) items.push(line.replace(marker, ''));
			else if (items.length > 0 && /^\s+\S/.test(line)) items[items.length - 1] += ` ${line.trim()}`;
			return items;
		}, [])
		.map(plainText);
}

function stepsOf(source: string, body: string): DoctrineStep[] {
	return listOf(body, /^\d+\. /).map((item) => {
		const lead = item.match(/^(.+?\.)\s+(.*)$/);
		if (!lead) throw new Error(`${source}: a step has no lead sentence: "${item}"`);
		return { lead: lead[1], detail: lead[2] };
	});
}

function cellsOf(source: string, body: string, heading: string, header: string, width: number): string[][] {
	const table = markdownTable(body, header);
	if (table.length === 0 || table.some((row) => row.length < width || row.slice(0, width).some((cell) => !cell)))
		throw new Error(`${source}: the table under "${heading}" no longer reads`);
	return table;
}

function codeOrText(cell: string): string {
	return cell.match(/^`([^`]+)`$/)?.[1] ?? plainText(cell);
}

function sectionOf(source: string, markdown: string, heading: string): string {
	const body = markdownSection(markdown, heading);
	if (!body.trim()) throw new Error(`${source}: the section "${heading}" is missing`);
	return body;
}

const QUESTIONS: readonly AssuranceQuestion[] = ['verification', 'validation', 'both'];

/** Both canonical pages read into the page's doctrine. Throws when either no longer reads. */
export function readAssuranceDoctrine(assurance: string, formal: string): AssuranceDoctrine {
	const a = (heading: string) => sectionOf(ASSURANCE_SOURCE, assurance, heading);
	const f = (heading: string) => sectionOf(FORMAL_VERIFICATION_SOURCE, formal, heading);
	const table = (body: string, heading: string, header: string, width: number) =>
		cellsOf(ASSURANCE_SOURCE, body, heading, header, width);
	const plain = (row: string[]) => row.map(plainText);

	const head = assurance.slice(0, assurance.indexOf('\n## '));
	const credo = quoteOf(head);
	if (!credo) throw new Error(`${ASSURANCE_SOURCE}: the credo is missing`);

	const invariantBlocks = blocksOf(a('Finite tests and a universal invariant'));
	const tableAt = invariantBlocks.findIndex((block) => block.startsWith('|'));
	if (tableAt < 0) throw new Error(`${ASSURANCE_SOURCE}: the invariant example has no evidence table`);

	const riskBody = a('Risk-Proportionate Assurance');
	const riskCredo = quoteOf(riskBody);
	if (!riskCredo) throw new Error(`${ASSURANCE_SOURCE}: the Risk-Proportionate Assurance credo is missing`);

	const doctrine: AssuranceDoctrine = {
		credo,
		intro: proseOf(blocksOf(head)),
		terms: table(a('Five words'), 'Five words', '| Term |', 4)
			.map(plain)
			.map(([term, question, answeredBy, doesNotShow]) => ({ term, question, answeredBy, doesNotShow })),
		limits: proseOf(blocksOf(a('What no evidence proves alone'))),
		evidence: table(a('Evidence in Velociraptor'), 'Evidence in Velociraptor', '| Evidence | Question |', 5).map(
			([evidence, question, heldBy, covers, leavesOpen]) => {
				const kind = plainText(question) as AssuranceQuestion;
				if (!QUESTIONS.includes(kind))
					throw new Error(`${ASSURANCE_SOURCE}: "${question}" is not verification, validation or both`);
				return {
					evidence: plainText(evidence),
					question: kind,
					heldBy: codeOrText(heldBy),
					covers: plainText(covers),
					leavesOpen: plainText(leavesOpen),
				};
			},
		),
		maturity: proseOf(blocksOf(a('Maturity is not proof'))),
		invariant: {
			prose: proseOf(invariantBlocks.slice(0, tableAt)),
			evidence: table(invariantBlocks[tableAt], 'Finite tests and a universal invariant', '| Evidence |', 3)
				.map(plain)
				.map(([evidence, says, leavesOpen]) => ({ evidence, says, leavesOpen })),
			verdict: proseOf(invariantBlocks.slice(tableAt + 1)),
		},
		risk: {
			credo: riskCredo,
			prose: proseOf(blocksOf(riskBody)),
			factors: table(a('Risk factors'), 'Risk factors', '| Factor |', 3)
				.map(plain)
				.map(([factor, question, raisesWhen]) => ({ factor, question, raisesWhen })),
			examples: table(a('Two changes'), 'Two changes', '| Change |', 4)
				.map(plain)
				.map(([change, reading, sufficient, residual]) => ({ change, reading, sufficient, residual })),
			ladder: table(a('Evidence ladder'), 'Evidence ladder', '| Rung |', 3)
				.map(plain)
				.map(([rung, adds, earnsWhen]) => ({ rung, adds, earnsWhen })),
			guide: stepsOf(ASSURANCE_SOURCE, a('Decision guide')),
			residual: proseOf(blocksOf(a('Residual risk and reassessment'))),
			bypass: proseOf(blocksOf(a('Not a bypass'))),
		},
		formal: {
			intro: proseOf(blocksOf(formal.slice(0, formal.indexOf('\n## ')))),
			parts: cellsOf(FORMAL_VERIFICATION_SOURCE, f('Five parts of a formal claim'), 'Five parts', '| Part |', 3)
				.map(plain)
				.map(([part, is, goesWrong]) => ({ part, is, goesWrong })),
			earns: listOf(f('When it earns its cost'), /^- /),
			not: listOf(f('When not'), /^- /),
			alternatives: cellsOf(FORMAL_VERIFICATION_SOURCE, f('Alternatives'), 'Alternatives', '| Approach |', 2)
				.map(plain)
				.map(([approach, preferWhen]) => ({ approach, preferWhen })),
			steps: stepsOf(FORMAL_VERIFICATION_SOURCE, f('Performing it')),
			lean: proseOf(blocksOf(f('Lean as one example'))),
		},
	};

	const required: [string, unknown[]][] = [
		['introduction', doctrine.intro],
		['limits', doctrine.limits],
		['maturity', doctrine.maturity],
		['invariant example', doctrine.invariant.prose],
		['invariant verdict', doctrine.invariant.verdict],
		['risk', doctrine.risk.prose],
		['decision guide', doctrine.risk.guide],
		['residual risk', doctrine.risk.residual],
		['not a bypass', doctrine.risk.bypass],
		['formal introduction', doctrine.formal.intro],
		['formal adoption', doctrine.formal.earns],
		['formal contraindications', doctrine.formal.not],
		['formal steps', doctrine.formal.steps],
		['Lean', doctrine.formal.lean],
	];
	for (const [name, list] of required)
		if (list.length === 0) throw new Error(`the assurance doctrine lost its ${name}`);
	return doctrine;
}

/** The doctrine as its canonical pages state it now. */
export function assuranceDoctrine(): AssuranceDoctrine {
	const assurance = getRawMarkdown(ASSURANCE_SOURCE);
	const formal = getRawMarkdown(FORMAL_VERIFICATION_SOURCE);
	if (assurance === null) throw new Error(`${ASSURANCE_SOURCE} is not in the docs bundle`);
	if (formal === null) throw new Error(`${FORMAL_VERIFICATION_SOURCE} is not in the docs bundle`);
	return readAssuranceDoctrine(assurance, formal);
}
