import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const here = import.meta.dirname;
const trial = join(here, '../application-delivery');
const plan = JSON.parse(readFileSync(join(here, 'plan.json'), 'utf8'));
const protocol = JSON.parse(readFileSync(join(trial, 'protocol.json'), 'utf8'));
if (!process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) throw new Error('Set PLAYWRIGHT_CHROMIUM_EXECUTABLE');
const [target] = process.argv.slice(2);
if (!target || existsSync(target)) throw new Error('Give a new folder outside the repository');
const folder = resolve(target);
const source = `${folder}-source`;
execFileSync('node', [join(trial, 'prepare.mjs'), source, plan.application, '1'], { stdio: 'inherit' });

const { runs: prepared, ...setup } = JSON.parse(readFileSync(join(source, 'operator/index.json'), 'utf8'));
const placeOf = (way) => join(source, prepared.find(({ arm }) => arm === way).run);
const ordinary = readFileSync(join(placeOf('docs'), 'BRIEF.md'), 'utf8');
const cards = plan.handedCards.map((id) =>
	readFileSync(join(source, 'operator/library/docs/pattern-library', `${id}.md`), 'utf8').trim(),
);
const HANDED = `- \`library/\`: a pattern library, tested patterns to take over and adapt. The cards that fit this application are printed
  at the end of this brief. Keep to their rules where they apply. They name documents and code; those paths are in \`library/\` too.`;

function briefFor(way, name, index) {
	const [firstPort] = ordinary.match(/\b22\d{3}\b/);
	const port = 22_000 + index * 10;
	const placed = ordinary
		.replaceAll(placeOf('docs'), join(folder, name))
		.replaceAll(String(Number(firstPort) + 9), String(port + 9))
		.replaceAll(firstPort, String(port));
	if (way === 'docs') return placed;
	const contents = 'contents in `index.md`.\n';
	if (placed.split(contents).length !== 2) throw new Error('The frozen brief has changed');
	const cardText = cards.map((card) => `\n<card>\n${card}\n</card>\n`).join('');
	return `${placed.replace(contents, () => `${contents}${HANDED}\n`).trimEnd()}\n\n## The cards\n${cardText}`;
}

const rank = (pair, way) => createHash('sha256').update(`${protocol.library}/handed/${pair}/${way}`).digest('hex');
const order = Array.from({ length: plan.pairs }, (_, index) => index + 1).flatMap((block) =>
	[...plan.ways].sort((a, b) => rank(block, a).localeCompare(rank(block, b))).map((arm) => ({ block, arm })),
);
mkdirSync(join(folder, 'operator'), { recursive: true });
const runs = order.map(({ block, arm }, index) => {
	const run = `run-${String(index + 1).padStart(2, '0')}`;
	const place = join(folder, run);
	cpSync(placeOf('docs'), place, { recursive: true, verbatimSymlinks: true });
	if (arm === 'handed') cpSync(join(placeOf('cards'), 'library'), join(place, 'library'), { recursive: true });
	writeFileSync(join(place, 'BRIEF.md'), briefFor(arm, run, index));
	return { run, app: plan.application, block, arm, message: protocol.message.replace('{{folder}}', place) };
});
writeFileSync(join(folder, 'operator/index.json'), `${JSON.stringify({ ...setup, runs }, null, '\t')}\n`);
rmSync(source, { recursive: true });
console.table(runs.map(({ run, block, arm }) => ({ run, block, arm })));
