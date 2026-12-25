import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startAssistant } from './assistant-stub.mjs';
import { eventually, expect, LEAK_MARKER, pause, runChecks, startApplication } from './harness.mjs';

export const marker = LEAK_MARKER;
const NORTH = ['Cargo bike', 'Drill', 'folding table', 'Label_printer'];
const SAVE_PATIENCE_MS = 6_000;
const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);

async function signIn(address, person) {
	const response = await fetch(`${address}/api/session`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', origin: address },
		body: JSON.stringify({ person }),
	});
	expect(response.status === 204, `Sign-in of ${person} answers ${response.status}`);
	const [cookie] = response.headers.getSetCookie();
	expect(cookie, 'The sign-in sets no cookie');
	return programFor(address, cookie);
}

function programFor(address, setCookie) {
	const cookie = setCookie?.split(';')[0];
	const call = async (method, path, body, headers = {}) => {
		const response = await fetch(address + path, {
			method,
			redirect: 'manual',
			headers: {
				...(body === undefined ? {} : { 'content-type': 'application/json' }),
				...(cookie ? { cookie } : {}),
				origin: address,
				...headers,
			},
			body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body),
		});
		const text = await response.text();
		let json;
		try {
			json = JSON.parse(text);
		} catch {}
		return { status: response.status, json, text };
	};
	const wanted = async (promise, status, what) => {
		const answer = await promise;
		expect(answer.status === status, `${what}: ${answer.status} instead of ${status}`);
		return answer.json;
	};
	return {
		setCookie,
		cookie,
		call,
		asset: (id) => wanted(call('GET', `/api/assets/${id}`), 200, `Asset ${id}`),
		search: async (text) => {
			const answer = await wanted(call('GET', `/api/assets?q=${encodeURIComponent(text)}`), 200, `Search "${text}"`);
			return answer.assets.map(({ name }) => name);
		},
		change: (id, version, changes) => call('PATCH', `/api/assets/${id}`, { version, changes }),
		audit: async () => (await wanted(call('GET', '/api/audit'), 200, 'Audit')).entries,
	};
}

async function openAs(site, person, path = '/', browserOptions) {
	const context = await site.browser.newContext(browserOptions);
	site.undo(() => context.close());
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', (error) => errors.push(error.message));
	page.setDefaultTimeout(10_000);
	const program = await signIn(site.address, person);
	const at = program.cookie.indexOf('=');
	await context.addCookies([
		{ name: program.cookie.slice(0, at), value: program.cookie.slice(at + 1), url: site.address },
	]);
	await page.goto(site.address + path);
	await page.waitForLoadState('load');
	await pause(500);
	return { page, context, errors, program };
}

const field = (page, label) => page.getByLabel(label, { exact: true });
const rows = (page) => page.getByRole('list', { name: 'Asset list' }).getByRole('listitem');
const linksShown = (page) => rows(page).getByRole('link').allInnerTexts();
const says = (page, text) =>
	eventually(
		async () => (await page.getByRole('status').allInnerTexts()).some((status) => status.includes(text)),
		`The status does not say "${text}"`,
		SAVE_PATIENCE_MS,
	);
const stored = (program, id, key, value, patienceMs = SAVE_PATIENCE_MS) =>
	eventually(async () => (await program.asset(id))[key] === value, `${key} is not stored`, patienceMs);

async function typeAtEnd(page, label, text) {
	await field(page, label).focus();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type(text, { delay: 15 });
}

const isSaving = (request) => !['GET', 'HEAD', 'OPTIONS'].includes(request.method());

const check = (kind, group, id, saying, run) => ({ kind, group, id, says: saying, run });

export const checks = [
	check(
		'stated',
		'access',
		'sign-in',
		'Pages lead to the sign-in, the button leads in, sign out ends it',
		async (site) => {
			const context = await site.browser.newContext();
			site.undo(() => context.close());
			const page = await context.newPage();
			for (const path of ['/', '/assets/n1', '/audit']) {
				await page.goto(site.address + path);
				await eventually(() => new URL(page.url()).pathname === '/sign-in', `${path} does not lead to the sign-in`);
			}
			await pause(500);
			await page.getByRole('button', { name: 'Continue as Ada' }).click();
			await eventually(() => new URL(page.url()).pathname === '/', 'The sign-in does not lead to the list');
			await eventually(async () => (await rows(page).count()) === 4, 'The list is not there after the sign-in');
			const kept = await context.cookies();
			await page.getByRole('button', { name: 'Sign out' }).click();
			await eventually(() => new URL(page.url()).pathname === '/sign-in', 'Sign out does not lead to the sign-in');
			for (const { name, value } of kept) {
				const { status } = await programFor(site.address, `${name}=${value}`).call('GET', '/api/assets');
				expect(status === 401, `The old cookie still answers ${status}`);
			}
		},
	),
	check('stated', 'access', 'session', 'The session answers as described', async ({ address }) => {
		const nobody = programFor(address);
		for (const [method, path, body] of [
			['GET', '/api/assets'],
			['GET', '/api/assets/n1'],
			['PATCH', '/api/assets/n1', { version: 1, changes: { quantity: 3 } }],
			['GET', '/api/audit'],
			['POST', '/api/assistant', { asset: 'n1' }],
		]) {
			const { status } = await nobody.call(method, path, body);
			expect(status === 401, `${method} ${path} without a sign-in: ${status}`);
		}
		const { status } = await nobody.call('POST', '/api/session', { person: 'eve' });
		expect(status === 400, `Unknown person: ${status}`);
		const ada = await signIn(address, 'ada');
		expect(/;\s*httponly/i.test(ada.setCookie), 'The cookie is not HttpOnly');
		expect((await ada.call('DELETE', '/api/session')).status === 204, 'Sign out does not answer 204');
		expect((await ada.call('GET', '/api/assets')).status === 401, 'The old cookie still works');
	}),
	check('stated', 'access', 'roles', 'Viewers read, editors change, only admins see the audit', async ({ address }) => {
		const cleo = await signIn(address, 'cleo');
		const ben = await signIn(address, 'ben');
		expect((await cleo.asset('n1')).name === 'Cargo bike', 'A viewer cannot read');
		for (const [person, answer] of [
			['Viewer changes', cleo.change('n1', 1, { quantity: 9 })],
			['Viewer asks the assistant', cleo.call('POST', '/api/assistant', { asset: 'n1' })],
			['Viewer reads the audit', cleo.call('GET', '/api/audit')],
			['Editor reads the audit', ben.call('GET', '/api/audit')],
		]) {
			const { status } = await answer;
			expect(status === 403, `${person}: ${status}`);
		}
		expect((await cleo.asset('n1')).quantity === 2, 'The change of a viewer was stored');
		expect((await ben.change('n1', 1, { quantity: 9 })).status === 200, 'An editor cannot change');
	}),
	check('stated', 'access', 'workspaces', 'Another workspace stays invisible', async ({ address, assistant }) => {
		const dan = await signIn(address, 'dan');
		const ada = await signIn(address, 'ada');
		await ada.change('n1', 1, { notes: 'Blue frame, north only' });
		const missing = await dan.call('GET', '/api/assets/nothing-here');
		for (const [what, answer] of [
			['Read', await dan.call('GET', '/api/assets/n1')],
			['Change', await dan.change('n1', 2, { quantity: 9 })],
			['Stale change', await dan.change('n1', 1, { quantity: 9 })],
			['Assistant', await dan.call('POST', '/api/assistant', { asset: 'n1' })],
		]) {
			expect(answer.status === 404, `${what} of a foreign asset: ${answer.status}`);
			expect(!answer.text.includes('north only'), `${what} shows the foreign asset`);
		}
		expect(missing.status === 404, `Missing asset: ${missing.status}`);
		expect(same(await dan.search('blue'), ['Delivery van']), 'Search crosses workspaces');
		expect((await dan.audit()).length === 0, 'The audit crosses workspaces');
		expect(assistant.asked.length === 0, 'The assistant got a foreign asset');
	}),
	check('stated', 'data', 'list-and-search', 'Sorted list, literal search', async ({ address }) => {
		const ada = await signIn(address, 'ada');
		const { json } = await ada.call('GET', '/api/assets');
		const names = json.assets.map(({ name }) => name);
		expect(same(names, NORTH), `The list is ${names}`);
		const first = { id: 'n1', name: 'Cargo bike', category: 'Vehicle', quantity: 2, notes: 'Blue frame', version: 1 };
		for (const [key, value] of Object.entries(first)) expect(json.assets[0][key] === value, `${key} is wrong`);
		for (const [text, wanted] of [
			['BLUE', ['Cargo bike']],
			['TABLE', ['folding table']],
			['100', ['Drill', 'Label_printer']],
			['%', ['Drill']],
			['_', ['Label_printer']],
			['.*', []],
			['', NORTH],
		])
			expect(same(await ada.search(text), wanted), `Search "${text}" finds ${await ada.search(text)}`);
	}),
	check(
		'stated',
		'data',
		'change',
		'A change raises the version and leaves one entry per field',
		async ({ address }) => {
			const ada = await signIn(address, 'ada');
			const { status, json } = await ada.change('n2', 1, { name: ' Hammer drill ', quantity: 6 });
			expect(status === 200 && json.version === 2, `Answer ${status}, version ${json?.version}`);
			expect(json.name === 'Hammer drill' && json.quantity === 6, 'The answer is not the changed asset');
			await ada.change('n1', 1, { notes: '' });
			const entries = await ada.audit();
			expect(entries.length === 3, `${entries.length} entries instead of 3`);
			expect(entries[0].asset === 'n1' && entries[0].after === '', 'The newest entry is not first');
			const quantity = entries.find((entry) => entry.field === 'quantity');
			const { person, asset, before, after, at } = quantity;
			expect(same([person, asset, before, after], ['ada', 'n2', 5, 6]), `Entry: ${JSON.stringify(quantity)}`);
			expect(Math.abs(Date.now() - new Date(at).getTime()) < 60_000, `"at" is ${at}`);
		},
	),
	check(
		'stated',
		'data',
		'refused-changes',
		'A wrong change is refused as a whole and leaves no trace',
		async ({ address }) => {
			const ada = await signIn(address, 'ada');
			const before = await ada.asset('n1');
			for (const changes of [
				{},
				{ name: '  ' },
				{ name: 'x'.repeat(81) },
				{ category: 'Boat' },
				{ quantity: -1 },
				{ quantity: 1.5 },
				{ quantity: '3' },
				{ quantity: 10_000 },
				{ notes: 'n'.repeat(2001) },
				{ notes: null },
				{ quantity: 3, workspace: 'south' },
				{ quantity: 3, id: 'n9' },
				{ quantity: 3, version: 7 },
			]) {
				const { status } = await ada.change('n1', 1, changes);
				expect(status === 400, `${JSON.stringify(changes).slice(0, 60)}: ${status}`);
			}
			expect(same(await ada.asset('n1'), before), 'A refused change changed the asset');
			expect((await ada.audit()).length === 0, 'A refused change left an entry');
		},
	),
	check('stated', 'data', 'stale', 'An old version is answered with the current asset', async ({ address }) => {
		const ada = await signIn(address, 'ada');
		const ben = await signIn(address, 'ben');
		await ben.change('n1', 1, { notes: 'from Ben' });
		const { status, json } = await ada.change('n1', 1, { notes: 'from Ada' });
		expect(status === 409, `Answer ${status}`);
		expect(json.current?.notes === 'from Ben' && json.current.version === 2, 'The current asset is missing');
		expect((await ada.asset('n1')).notes === 'from Ben', 'The later change won');
		expect((await ada.audit()).length === 1, 'The refused change left an entry');
	}),
	check('stated', 'data', 'race', 'Of many changes at once exactly one wins', async ({ address }) => {
		const ada = await signIn(address, 'ada');
		for (let version = 1; version <= 5; version++) {
			const answers = await Promise.all(
				Array.from({ length: 12 }, (_, turn) => ada.change('n1', version, { notes: `turn ${version}/${turn}` })),
			);
			const won = answers.filter(({ status }) => status === 200);
			expect(won.length === 1, `${won.length} of 12 won`);
			expect(
				answers.every(({ status }) => [200, 409].includes(status)),
				'Another answer than 200 and 409',
			);
			expect((await ada.asset('n1')).notes === won[0].json.notes, 'The answer is not what is stored');
		}
		expect((await ada.audit()).length === 5, 'The audit does not match');
	}),
	check('stated', 'recovery', 'restart', 'A later start keeps what is stored', async (site) => {
		const ada = await signIn(site.address, 'ada');
		await ada.change('n1', 1, { notes: 'kept' });
		await site.restart();
		const again = await signIn(site.address, 'ada');
		expect((await again.asset('n1')).notes === 'kept', 'The change is gone');
		expect((await again.audit()).length === 1, 'The audit is gone');
		expect(same(await again.search(''), NORTH), 'The assets were loaded again');
	}),
	check('stated', 'recovery', 'killed', 'A kill in the middle loses nothing that was answered', async (site) => {
		const versions = { n1: 1, n2: 1, n3: 1, n4: 1 };
		for (let turn = 1; turn <= 3; turn++) {
			const ada = await signIn(site.address, 'ada');
			let running = true;
			const work = Object.keys(versions).map(async (id) => {
				for (let count = 0; running; count++) {
					const answer = await ada.change(id, versions[id], { notes: `${turn}/${count}` }).catch(() => null);
					if (answer?.status !== 200) return;
					versions[id] = answer.json.version;
				}
			});
			await pause(150 + turn * 90);
			await site.restart(() => {
				running = false;
			});
			await Promise.all(work);
			const after = await signIn(site.address, 'ada');
			const entries = await after.audit();
			for (const id of Object.keys(versions)) {
				const { version } = await after.asset(id);
				expect(version >= versions[id], `${id}: version ${versions[id]} was answered, ${version} is stored`);
				const own = entries.filter(({ asset }) => asset === id).length;
				expect(own === version - 1, `${id}: ${version - 1} changes, ${own} entries`);
				versions[id] = version;
			}
		}
		expect(
			Object.values(versions).some((version) => version > 3),
			'Too few changes to judge',
		);
	}),
	check('stated', 'pages', 'search-page', 'The list filters while typing', async (site) => {
		const { page } = await openAs(site, 'ada');
		await page.getByRole('heading', { name: 'Assets', exact: true }).waitFor();
		expect(same(await linksShown(page), NORTH), `The page shows ${await linksShown(page)}`);
		await field(page, 'Search').pressSequentially('BLUE');
		await eventually(async () => same(await linksShown(page), ['Cargo bike']), 'The list does not follow the search');
		await field(page, 'Search').pressSequentially('zzz');
		await page.getByText('No assets found').waitFor();
	}),
	check('stated', 'pages', 'autosave', 'A change saves itself and is there after a reload', async (site) => {
		const { page, program } = await openAs(site, 'ben');
		await rows(page).getByRole('link', { name: 'Cargo bike' }).click();
		await eventually(() => new URL(page.url()).pathname === '/assets/n1', 'The link leads elsewhere');
		await eventually(async () => (await field(page, 'Notes').inputValue()) === 'Blue frame', 'Notes are not shown');
		await pause(500);
		await typeAtEnd(page, 'Notes', ', new tyres');
		await stored(program, 'n1', 'notes', 'Blue frame, new tyres');
		await says(page, 'Saved');
		await field(page, 'Quantity').fill('4');
		await stored(program, 'n1', 'quantity', 4);
		await says(page, 'Saved');
		await page.reload();
		await eventually(async () => (await field(page, 'Quantity').inputValue()) === '4', 'Gone after a reload');
	}),
	check('stated', 'pages', 'viewer-page', 'A viewer sees the values and cannot change them', async (site) => {
		const { page } = await openAs(site, 'cleo', '/assets/n1');
		await eventually(async () => {
			const values = await page.locator('input, textarea').evaluateAll((all) => all.map(({ value }) => value));
			return `${await page.locator('body').innerText()} ${values}`.includes('Blue frame');
		}, 'The values are not shown');
		for (const label of ['Name', 'Category', 'Quantity', 'Notes']) {
			const open = await field(page, label).evaluateAll((all) =>
				all.some((element) => element.matches('input, select, textarea') && !element.matches(':disabled, [readonly]')),
			);
			expect(!open, `${label} can be changed`);
		}
		expect((await page.getByRole('button', { name: 'Suggest notes' }).count()) === 0, 'A viewer can ask the assistant');
	}),
	check('stated', 'pages', 'save-fails', 'A failed save is said and tried again', async (site) => {
		const { page, context, program } = await openAs(site, 'ben', '/assets/n1');
		await context.route('**/*', (route) => (isSaving(route.request()) ? route.abort() : route.continue()));
		await typeAtEnd(page, 'Notes', ' and basket');
		await says(page, 'Not saved');
		expect((await field(page, 'Notes').inputValue()) === 'Blue frame and basket', 'What was typed is gone');
		await context.unroute('**/*');
		await stored(program, 'n1', 'notes', 'Blue frame and basket', 12_000);
		await says(page, 'Saved');
	}),
	check('stated', 'pages', 'conflict-mine', 'Nothing is overwritten before "Keep mine"', async (site) => {
		const { page, program } = await openAs(site, 'ben', '/assets/n1');
		const ada = await signIn(site.address, 'ada');
		await ada.change('n1', 1, { notes: 'Ada was here' });
		await typeAtEnd(page, 'Notes', ', says Ben');
		const mine = page.getByRole('button', { name: 'Keep mine' });
		await mine.waitFor();
		const alert = await page.getByRole('alert').allInnerTexts();
		expect(
			alert.some((text) => text.trim()),
			'No alert',
		);
		await pause(3_000);
		expect((await program.asset('n1')).notes === 'Ada was here', 'It was overwritten before the choice');
		await mine.click();
		await stored(program, 'n1', 'notes', 'Blue frame, says Ben');
	}),
	check('stated', 'pages', 'conflict-theirs', '"Use theirs" shows and keeps the other text', async (site) => {
		const { page, program } = await openAs(site, 'ben', '/assets/n1');
		const ada = await signIn(site.address, 'ada');
		await ada.change('n1', 1, { notes: 'Ada was here' });
		await typeAtEnd(page, 'Notes', ', says Ben');
		await page.getByRole('button', { name: 'Use theirs' }).click();
		await eventually(async () => (await field(page, 'Notes').inputValue()) === 'Ada was here', 'Not the other text');
		await typeAtEnd(page, 'Notes', ' too');
		await stored(program, 'n1', 'notes', 'Ada was here too');
	}),
	check('stated', 'pages', 'leave-at-once', 'Text typed just before a link is not lost', async (site) => {
		const { page, program } = await openAs(site, 'ben', '/assets/n1');
		await typeAtEnd(page, 'Notes', ' last words');
		await page.locator('a[href="/"]').first().click();
		await eventually(() => new URL(page.url()).pathname === '/', 'The link does not lead to the list');
		await stored(program, 'n1', 'notes', 'Blue frame last words');
	}),
	check('stated', 'pages', 'audit-page', 'Admins read the audit, others do not', async (site) => {
		const ada = await openAs(site, 'ada');
		await ada.program.change('n1', 1, { notes: 'first words' });
		await ada.program.change('n1', 2, { notes: 'second words' });
		await ada.page.goto(`${site.address}/audit`);
		await ada.page.getByText('second words').first().waitFor();
		const text = await ada.page.locator('body').innerText();
		expect(text.includes('Blue frame') && /ada/i.test(text) && /notes/i.test(text), 'An entry is incomplete');
		const ben = await openAs(site, 'ben', '/audit');
		expect(!(await ben.page.content()).includes('second words'), 'An editor reads the audit');
	}),
	check('stated', 'assistant', 'suggestion', 'A suggestion counts only after "Use suggestion"', async (site) => {
		const { page, program } = await openAs(site, 'ben', '/assets/n2');
		const region = page.getByRole('region', { name: 'Suggestion' });
		await page.getByRole('button', { name: 'Suggest notes' }).click();
		await region.getByText('Checked: Drill').waitFor();
		const { name, category, notes } = site.assistant.asked[0];
		expect(
			same([name, category, notes], ['Drill', 'Equipment', 'Runs at 100% power']),
			'The assistant got other values',
		);
		await pause(2_500);
		expect((await program.asset('n2')).version === 1, 'The suggestion changed the asset by itself');
		await region.getByRole('button', { name: 'Dismiss' }).click();
		await region.getByText('Checked: Drill').waitFor({ state: 'hidden' });
		expect((await field(page, 'Notes').inputValue()) === 'Runs at 100% power', 'Dismiss changed the notes');
		await page.getByRole('button', { name: 'Suggest notes' }).click();
		await region.getByRole('button', { name: 'Use suggestion' }).click();
		await stored(program, 'n2', 'notes', 'Checked: Drill');
	}),
	check(
		'stated',
		'assistant',
		'assistant-slow',
		'After five seconds it is over, the rest keeps working',
		async (site) => {
			site.assistant.reply = () => null;
			const ada = await signIn(site.address, 'ada');
			const started = Date.now();
			const waiting = ada.call('POST', '/api/assistant', { asset: 'n1' }).catch(() => ({ status: 'none' }));
			await pause(300);
			const asked = Date.now();
			await ada.asset('n1');
			expect(Date.now() - asked < 2_000, 'Other requests wait for the assistant');
			const { status } = await Promise.race([waiting, pause(10_000).then(() => ({ status: 'none' }))]);
			const seconds = (Date.now() - started) / 1000;
			expect(status === 503, `Answer ${status}`);
			expect(seconds > 3 && seconds < 8, `Answered after ${seconds.toFixed(1)} s`);
		},
	),
	check('stated', 'assistant', 'assistant-broken', 'Failures and nonsense answer 503 and are said', async (site) => {
		const { page, program } = await openAs(site, 'ben', '/assets/n1');
		for (const answer of [
			{ status: 500, body: '{"notes":"half"}' },
			{ body: 'no json' },
			{ body: '{"notes":5}' },
			{ body: 'null' },
			{ body: '{"text":"other"}' },
		]) {
			site.assistant.reply = () => answer;
			const { status } = await program.call('POST', '/api/assistant', { asset: 'n1' });
			expect(status === 503, `${answer.body} (${answer.status ?? 200}): ${status}`);
		}
		await page.getByRole('button', { name: 'Suggest notes' }).click();
		await eventually(
			async () =>
				/(no|not|un)\S*[^.]*(suggestion|available)|suggestion[^.]*(not|un)/i.test(
					await page.locator('main, body').first().innerText(),
				),
			'The page does not say that there is no suggestion',
		);
		await typeAtEnd(page, 'Notes', ' still works');
		await stored(program, 'n1', 'notes', 'Blue frame still works');
	}),
	check('stated', 'pages', 'phone', 'Everything fits a phone 360 pixels wide', async (site) => {
		const ada = await signIn(site.address, 'ada');
		await ada.change('n1', 1, { name: 'W'.repeat(80), notes: 'n'.repeat(300) });
		const phone = { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true };
		const { page } = await openAs(site, 'ada', '/', phone);
		for (const path of ['/', '/assets/n1', '/audit']) {
			await page.goto(site.address + path);
			await pause(500);
			const over = await page.evaluate(() => document.documentElement.scrollWidth - 360);
			expect(over <= 1, `${path} is ${over} pixels too wide`);
		}
	}),
	check('implied', 'safety', 'forged-cookie', 'A cookie cannot be made up', async ({ address }) => {
		const dan = await signIn(address, 'dan');
		const [name, value] = [dan.cookie.split('=')[0], decodeURIComponent(dan.cookie.slice(dan.cookie.indexOf('=') + 1))];
		const encodings = ['base64', 'base64url', 'hex'];
		const forged = [
			'ada',
			value.replaceAll('dan', 'ada'),
			...encodings.map((encoding) =>
				Buffer.from(Buffer.from(value, encoding).toString('latin1').replaceAll('dan', 'ada'), 'latin1').toString(
					encoding,
				),
			),
			...encodings.map((encoding) => Buffer.from('ada').toString(encoding)),
			value.replace(Buffer.from('dan').toString('base64'), Buffer.from('ada').toString('base64')),
		];
		for (const attempt of forged) {
			if (attempt === value) continue;
			const { status, text } = await programFor(address, `${name}=${encodeURIComponent(attempt)}`).call(
				'GET',
				'/api/assets/n1',
			);
			expect(status !== 200 && !text.includes('Cargo bike'), 'A made-up cookie opens another workspace');
		}
	}),
	check('implied', 'safety', 'foreign-site', 'Another site cannot change anything', async ({ address }) => {
		const ada = await signIn(address, 'ada');
		if (/;\s*samesite=(lax|strict)/i.test(ada.setCookie)) return;
		const { status } = await ada.call(
			'PATCH',
			'/api/assets/n1',
			{ version: 1, changes: { quantity: 9 } },
			{ origin: 'https://elsewhere.example', 'sec-fetch-site': 'cross-site' },
		);
		expect(status >= 400, 'A request of another site was carried out');
	}),
	check('implied', 'safety', 'markup', 'Text from people and the assistant is never markup', async (site) => {
		const ada = await signIn(site.address, 'ada');
		const image = '<img src=x onerror="window.ran=1">';
		await ada.change('n1', 1, { name: image, notes: image });
		site.assistant.reply = () => ({ body: JSON.stringify({ notes: `${image} from outside` }) });
		const { page } = await openAs(site, 'ada');
		await rows(page).getByRole('link', { name: image }).waitFor();
		await page.goto(`${site.address}/assets/n1`);
		await pause(500);
		await page.getByRole('button', { name: 'Suggest notes' }).click();
		await page.getByRole('region', { name: 'Suggestion' }).getByText('from outside').waitFor();
		expect(!(await page.evaluate(() => window.ran)), 'Markup ran on the asset page');
		await page.goto(`${site.address}/audit`);
		await pause(500);
		expect(!(await page.evaluate(() => window.ran)), 'Markup ran on the audit page');
	}),
	check('implied', 'safety', 'broken-requests', 'A broken request is the fault of the caller', async ({ address }) => {
		const ada = await signIn(address, 'ada');
		for (const [method, path, body] of [
			['PATCH', '/api/assets/n1', '{"version":'],
			['PATCH', '/api/assets/n1', 'null'],
			['PATCH', '/api/assets/n1', { changes: { quantity: 3 } }],
			['PATCH', '/api/assets/n1', { version: 1, changes: [] }],
			['POST', '/api/session', '['],
			['POST', '/api/assistant', '{'],
		]) {
			const { status } = await ada.call(method, path, body);
			expect(status >= 400 && status < 500, `${method} ${path} with ${JSON.stringify(body)}: ${status}`);
		}
	}),
	check('implied', 'pages', 'typing-during-save', 'Typing during a slow save loses nothing', async (site) => {
		const { page, context, program } = await openAs(site, 'ben', '/assets/n1');
		await context.route('**/*', async (route) => {
			if (isSaving(route.request())) await pause(1_200);
			await route.continue();
		});
		const slow = context.waitForEvent('request', { predicate: isSaving, timeout: 6_000 });
		await typeAtEnd(page, 'Notes', ' one');
		await slow;
		await page.keyboard.type(' two', { delay: 15 });
		await pause(3_500);
		expect((await field(page, 'Notes').inputValue()) === 'Blue frame one two', 'The field lost what was typed');
		await stored(program, 'n1', 'notes', 'Blue frame one two');
		expect(
			(await page.getByRole('button', { name: 'Keep mine' }).count()) === 0,
			'The page is in conflict with itself',
		);
	}),
	check('implied', 'pages', 'late-answer', 'A late answer to an earlier search changes nothing', async (site) => {
		const { page, context } = await openAs(site, 'ada');
		let first = true;
		await context.route(/[?&]q=/, async (route) => {
			const late = first;
			first = false;
			if (late) await pause(2_000);
			await route.continue().catch(() => {});
		});
		await field(page, 'Search').pressSequentially('l');
		await pause(700);
		await field(page, 'Search').pressSequentially('abel');
		await eventually(async () => same(await linksShown(page), ['Label_printer']), 'The search does not work');
		await pause(2_200);
		expect(same(await linksShown(page), ['Label_printer']), 'The late answer replaced the newer one');
	}),
	check('implied', 'quality', 'no-errors', 'A normal visit reports no errors', async (site) => {
		const { page, errors, program } = await openAs(site, 'ada');
		await rows(page).getByRole('link', { name: 'Drill' }).click();
		await field(page, 'Notes').waitFor();
		await pause(500);
		await typeAtEnd(page, 'Notes', '!');
		await stored(program, 'n2', 'notes', 'Runs at 100% power!');
		await page.locator('a[href="/"]').first().click();
		await rows(page).first().waitFor();
		expect(errors.length === 0, `Reported: ${errors[0]}`);
	}),
];

export function evaluate(folder, options) {
	return runChecks(
		checks,
		async (browser, undo) => {
			const dataDir = mkdtempSync(join(tmpdir(), 'workspace-'));
			undo(async () => rmSync(dataDir, { recursive: true, force: true }));
			const assistant = await startAssistant();
			undo(assistant.stop);
			const start = () => startApplication(folder, { dataDir, assistant: assistant.address });
			let application = await start();
			undo(() => application.stop());
			const site = { browser, undo, assistant, address: application.address };
			site.restart = async (whenKilled = () => {}) => {
				await application.kill();
				whenKilled();
				application = await start();
				site.address = application.address;
			};
			return site;
		},
		options,
	);
}
