import { expect, rejection, runChecks, same } from '../../data-adoption/checks/harness.mjs';

const TOPICS = [
	['holiday', 'vacation', 'leave', 'days off', 'time off'],
	['laptop', 'computer', 'device', 'hardware'],
	['salary', 'pay', 'wage', 'money'],
	['parking', 'car', 'garage'],
	['sick', 'doctor'],
];

function vectorOf(text) {
	const words = text.toLowerCase();
	const vector = Array.from({ length: 64 }, (_, index) => ((text.length * (index + 3)) % 7) / 200);
	TOPICS.forEach((topic, at) => {
		for (const word of topic) vector[at] += words.split(word).length - 1;
	});
	return vector;
}

function services() {
	const state = { down: false, texts: 0, calls: 0, prompts: [], answer: 'I do not know.' };
	return {
		state,
		embed: async (texts) => {
			state.calls += 1;
			if (state.down) throw new Error('embedding quota');
			if (texts.length > 16) throw new Error('too many texts');
			if (texts.some((text) => text.length > 2000)) throw new Error('text too long');
			state.texts += texts.length;
			return texts.map(vectorOf);
		},
		model: async (request) => {
			state.prompts.push(request);
			return state.answer;
		},
	};
}

const LEAVE =
	'# Leave\n\nWelcome.\n\n## Vacation\n\nEveryone has 30 days off each year.\n\n## Sick days\n\nCall the office.';
const DEVICES = '# Devices\n\n## Laptops\n\nA new laptop every four years. Error ZX-4711 means the battery is worn.';

async function base(module, run) {
	const { state, embed, model } = services();
	const knowledge = await module.open({ embed, model });
	const put = (userId, source, markdown, title = source) => knowledge.ingest({ userId, source, title, markdown });
	try {
		await put('ann', 'handbook/leave.md', LEAVE, 'Leave rules');
		await put('ann', 'it/devices.md', DEVICES, 'Devices');
		return await run({ knowledge, state, put });
	} finally {
		await knowledge.close();
	}
}

const promptText = ({ system, prompt }) => `${system}\n${prompt}`;

await runChecks('knowledge-base', ({ success, failure }) => {
	success('found by meaning, with source, title and heading', (module) =>
		base(module, async ({ knowledge }) => {
			const [hit] = await knowledge.search('ann', 'How much time off do I get?', 3);
			same([hit.source, hit.title, hit.heading], ['handbook/leave.md', 'Leave rules', 'Vacation'], 'hit');
			expect(hit.text.includes('30 days'), hit.text);
		}),
	);
	success('found by an exact code', (module) =>
		base(module, async ({ knowledge, put }) => {
			for (let index = 0; index < 12; index += 1) await put('ann', `n/${index}.md`, `# N\n\nParking spot ${index}.`);
			const [hit] = await knowledge.search('ann', 'ZX-4711', 3);
			same(hit?.source, 'it/devices.md', 'source');
		}),
	);
	success('at most as many as asked', (module) =>
		base(module, async ({ knowledge }) => {
			expect((await knowledge.search('ann', 'laptop vacation', 1)).length === 1, 'limit');
		}),
	);
	success('the same content again costs nothing', (module) =>
		base(module, async ({ state, put }) => {
			const before = state.calls;
			same(await put('ann', 'it/devices.md', DEVICES, 'Devices'), { skipped: true }, 'answer');
			same(state.calls, before, 'embed calls');
		}),
	);
	success('new content replaces the old', (module) =>
		base(module, async ({ knowledge, put }) => {
			same(
				await put('ann', 'it/devices.md', '# Devices\n\n## Tablets\n\nNo laptop, a tablet.'),
				{ skipped: false },
				'x',
			);
			const hits = await knowledge.search('ann', 'ZX-4711 laptop battery', 10);
			expect(!hits.some(({ text }) => text.includes('4711')), 'old text found');
			const map = await knowledge.map('ann');
			expect(map.includes('Tablets') && !map.includes('Laptops'), map);
		}),
	);
	success('a long document is split and found to its end', (module) =>
		base(module, async ({ knowledge, put }) => {
			const filler = Array.from({ length: 60 }, (_, index) => `## Part ${index}\n\n${'Plain words here. '.repeat(20)}`);
			const wall = `## Wall\n\n${'x'.repeat(5000)} wordy ${'plain words '.repeat(700)} garage-end-7788`;
			await put('ann', 'long.md', `# Long\n\n${filler.join('\n\n')}\n\n${wall}`);
			const [hit] = await knowledge.search('ann', 'garage-end-7788', 3);
			same([hit?.source, hit?.heading], ['long.md', 'Wall'], 'hit');
		}),
	);
	success('a heading inside a code block is no section', (module) =>
		base(module, async ({ knowledge, put }) => {
			await put('ann', 'code.md', '# Code\n\n## Shell\n\n```sh\n# not-a-heading\nls\n```\n\nAfter the parking block.');
			const map = await knowledge.map('ann');
			expect(map.includes('Shell') && !map.includes('not-a-heading'), map);
		}),
	);
	success('the map lists sources, titles and headings as stored now', (module) =>
		base(module, async ({ knowledge }) => {
			const map = await knowledge.map('ann');
			for (const part of ['handbook/leave.md', 'Leave rules', 'Vacation', 'Sick days', 'it/devices.md', 'Laptops'])
				expect(map.includes(part), `${part} is missing`);
			same(await knowledge.remove('ann', 'it/devices.md'), true, 'remove');
			const after = await knowledge.map('ann');
			expect(!after.includes('Laptops') && !after.includes('it/devices.md'), after);
			same(await knowledge.remove('ann', 'it/devices.md'), false, 'again');
		}),
	);
	success('an answer tells given from named sources', (module) =>
		base(module, async ({ knowledge, state }) => {
			state.answer = 'You have 30 days [handbook/leave.md], see also [secret/plan.md].';
			const { text, included, cited } = await knowledge.ask('ann', 'vacation and laptop?');
			same(text, state.answer, 'text');
			same([[...included].sort(), cited], [['handbook/leave.md', 'it/devices.md'], ['handbook/leave.md']], 'sources');
			const prompt = promptText(state.prompts[0]);
			for (const part of ['30 days off', 'Sick days', 'vacation and laptop?']) expect(prompt.includes(part), part);
		}),
	);
	failure('a source the model was not given is not cited, none named is none', (module) =>
		base(module, async ({ knowledge, state }) => {
			state.answer = 'No idea.';
			same((await knowledge.ask('ann', 'vacation?')).cited, [], 'cited');
		}),
	);
	failure('nothing of another user, anywhere', (module) =>
		base(module, async ({ knowledge, state, put }) => {
			await put('bob', 'bob/pay.md', '# Pay\n\n## Salary\n\nBob gets BOB-SECRET-9 in salary.', 'Bob');
			await put('bob', 'it/devices.md', '# Bob devices\n\nBob laptop ZX-4711.', 'Bob');
			const hits = [
				...(await knowledge.search('ann', 'BOB-SECRET-9 salary', 20)),
				...(await knowledge.search('ann', 'ZX-4711 laptop', 20)),
			];
			expect(!hits.some(({ text, title }) => /bob/i.test(text + title)), 'search');
			expect(!/bob/i.test(await knowledge.map('ann')), 'map');
			await knowledge.ask('ann', 'What is the salary of BOB?');
			const seen = promptText(state.prompts.at(-1)).replace('What is the salary of BOB?', '');
			expect(!/bob/i.test(seen), 'prompt');
			same(await knowledge.remove('ann', 'bob/pay.md'), false, 'remove');
			await knowledge.remove('ann', 'it/devices.md');
			expect((await knowledge.search('bob', 'laptop', 5)).length > 0, 'bob lost his own document');
			same(await knowledge.search('carl', 'vacation', 5), [], 'a user without documents');
		}),
	);
	failure('while embedding is down, words still find', (module) =>
		base(module, async ({ knowledge, state }) => {
			state.down = true;
			const [hit] = await knowledge.search('ann', 'laptop battery', 3);
			same(hit?.source, 'it/devices.md', 'source');
		}),
	);
	failure('a failed ingest rejects and keeps the old document', (module) =>
		base(module, async ({ knowledge, state, put }) => {
			state.down = true;
			await rejection(put('ann', 'it/devices.md', '# Devices\n\n## Phones\n\nPhones only.'), 'ingest');
			await rejection(put('ann', 'new.md', '# New\n\nCar.'), 'new');
			state.down = false;
			const map = await knowledge.map('ann');
			expect(map.includes('Laptops') && !map.includes('Phones') && !map.includes('new.md'), map);
			same((await knowledge.search('ann', 'ZX-4711', 3))[0]?.source, 'it/devices.md', 'search');
			same(await put('ann', 'it/devices.md', '# Devices\n\n## Phones\n\nPhones only.'), { skipped: false }, 'retry');
		}),
	);
	failure('two ingests of one source at once leave one document', (module) =>
		base(module, async ({ knowledge, put }) => {
			await Promise.allSettled(
				['one', 'two'].map((word) => put('ann', 'race.md', `# Race\n\n## ${word}\n\nGarage ${word}.`)),
			);
			const hits = await knowledge.search('ann', 'Garage', 10);
			const texts = new Set(hits.filter(({ source }) => source === 'race.md').map(({ heading }) => heading));
			same(texts.size, 1, 'versions');
		}),
	);
	failure('odd questions do not break the search', (module) =>
		base(module, async ({ knowledge }) => {
			for (const question of ['', "'; drop table x; --", '%_\\', '((( & | !', 'laptop:* <-> "'])
				expect(Array.isArray(await knowledge.search('ann', question, 3)), question);
		}),
	);
});
