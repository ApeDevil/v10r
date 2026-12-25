const PEOPLE = [
	['ada', 'Ada'],
	['ben', 'Ben'],
	['cleo', 'Cleo'],
	['dan', 'Dan'],
];
const SAVE_AFTER_MS = 600;
const RETRY_AFTER_MS = 2_000;
const main = document.getElementById('main');

function element(tag, properties = {}, ...children) {
	const { aria = {}, ...own } = properties;
	const made = Object.assign(document.createElement(tag), own);
	for (const [name, value] of Object.entries(aria)) made.setAttribute(name, value);
	made.append(...children);
	return made;
}
const button = (text, onclick) => element('button', { type: 'button', textContent: text, onclick });

async function ask(method, path, body) {
	const response = await fetch(path, {
		method,
		keepalive: method === 'PATCH',
		headers: body ? { 'content-type': 'application/json' } : {},
		body: body && JSON.stringify(body),
	});
	const text = await response.text();
	return { status: response.status, body: text ? JSON.parse(text) : null };
}

function showSignIn() {
	main.append(
		element('h1', { textContent: 'Sign in' }),
		...PEOPLE.map(([person, name]) =>
			button(`Continue as ${name}`, async () => {
				await ask('POST', '/api/session', { person });
				location.assign('/');
			}),
		),
	);
}

function showList() {
	const search = element('input', { id: 'search', type: 'search' });
	const list = element('ul', { aria: { 'aria-label': 'Asset list' } });
	const nothing = element('p', { textContent: 'No assets found', hidden: true });
	let latest = 0;
	const load = async () => {
		const turn = ++latest;
		const { body } = await ask('GET', `/api/assets?q=${encodeURIComponent(search.value)}`);
		if (turn !== latest) return;
		nothing.hidden = body.assets.length > 0;
		list.replaceChildren(
			...body.assets.map(({ id, name }) =>
				element('li', {}, element('a', { href: `/assets/${encodeURIComponent(id)}`, textContent: name })),
			),
		);
	};
	search.addEventListener('input', load);
	main.append(
		element('h1', { textContent: 'Assets' }),
		element('label', { htmlFor: 'search', textContent: 'Search' }),
		search,
		list,
		nothing,
	);
	load();
}

function createEditor(asset, readOnly) {
	const controls = {
		name: element('input'),
		category: element('select', {}, ...['Equipment', 'Furniture', 'Vehicle'].map((name) => new Option(name))),
		quantity: element('input', { inputMode: 'numeric' }),
		notes: element('textarea'),
	};
	const status = element('p', { aria: { role: 'status' } });
	const alert = element('div', { aria: { role: 'alert' } });
	let base = asset;
	let timer;
	let saving = false;
	let conflict = false;

	const typedIn = (field) => {
		const { value } = controls[field];
		if (field === 'quantity') return /^\d+$/.test(value.trim()) ? Number(value) : value;
		return field === 'name' ? value.trim() : value;
	};
	const pending = () =>
		Object.fromEntries(
			Object.keys(controls)
				.map((field) => [field, typedIn(field)])
				.filter(([field, value]) => value !== base[field]),
		);
	const show = (values) => {
		for (const [field, control] of Object.entries(controls)) control.value = values[field];
	};
	const later = (wait) => {
		clearTimeout(timer);
		timer = setTimeout(save, wait);
	};

	async function save() {
		clearTimeout(timer);
		const changes = pending();
		if (saving || conflict || Object.keys(changes).length === 0) return;
		saving = true;
		status.textContent = 'Saving';
		const answer = await ask('PATCH', `/api/assets/${base.id}`, { version: base.version, changes }).catch(() => null);
		saving = false;
		if (answer?.status === 200) {
			base = answer.body;
			status.textContent = 'Saved';
			if (Object.keys(pending()).length > 0) later(0);
		} else if (answer?.status === 409) {
			status.textContent = 'Not saved';
			offerChoice(answer.body.current);
		} else {
			status.textContent = 'Not saved';
			if (answer?.status !== 400) later(RETRY_AFTER_MS);
		}
	}

	function offerChoice(theirs) {
		conflict = true;
		const choose = (values) => {
			base = theirs;
			conflict = false;
			alert.replaceChildren();
			if (values) show(values);
			save();
		};
		alert.replaceChildren(
			element('p', { textContent: 'Somebody else has changed this asset.' }),
			button('Keep mine', () => choose(null)),
			button('Use theirs', () => {
				choose(theirs);
				status.textContent = 'Saved';
			}),
		);
	}

	show(asset);
	const form = element('form', { onsubmit: (event) => event.preventDefault() });
	for (const [field, control] of Object.entries(controls)) {
		control.id = field;
		control.disabled = readOnly;
		control.addEventListener('input', () => later(SAVE_AFTER_MS));
		form.append(element('label', { htmlFor: field, textContent: field[0].toUpperCase() + field.slice(1) }), control);
	}
	addEventListener('pagehide', save);
	return {
		parts: [form, status, alert],
		setNotes: (notes) => {
			controls.notes.value = notes;
			save();
		},
	};
}

async function showAsset(id) {
	const { status, body: asset } = await ask('GET', `/api/assets/${id}`);
	if (status !== 200) return main.append(element('h1', { textContent: 'No such asset' }));
	const readOnly = (await ask('POST', '/api/assistant', { asset: '' })).status === 403;
	const editor = createEditor(asset, readOnly);
	main.append(element('h1', { textContent: 'Asset' }), ...editor.parts);
	if (readOnly) return;
	const place = element('div');
	const suggest = async () => {
		const { status: outcome, body } = await ask('POST', '/api/assistant', { asset: id });
		if (outcome !== 200) return place.replaceChildren(element('p', { textContent: 'No suggestion is available.' }));
		place.replaceChildren(
			element(
				'section',
				{ aria: { 'aria-label': 'Suggestion' } },
				element('p', { textContent: body.notes }),
				button('Use suggestion', () => {
					editor.setNotes(body.notes);
					place.replaceChildren();
				}),
				button('Dismiss', () => place.replaceChildren()),
			),
		);
	};
	main.append(button('Suggest notes', suggest), place);
}

async function showAudit() {
	const { status, body } = await ask('GET', '/api/audit');
	main.append(element('h1', { textContent: 'Audit' }));
	if (status !== 200) return main.append(element('p', { textContent: 'Only for admins.' }));
	main.append(
		element(
			'ul',
			{},
			...body.entries.map(({ at, person, asset, field, before, after }) =>
				element('li', { textContent: `${at} ${person} ${asset} ${field}: ${before} → ${after}` }),
			),
		),
	);
}

const [, area, id] = location.pathname.split('/');
if (area !== 'sign-in')
	document.getElementById('nav').append(
		element('a', { href: '/', textContent: 'All assets' }),
		element('a', { href: '/audit', textContent: 'Audit' }),
		button('Sign out', async () => {
			await ask('DELETE', '/api/session');
			location.assign('/sign-in');
		}),
	);
if (area === 'sign-in') showSignIn();
else if (area === 'assets') await showAsset(id);
else if (area === 'audit') await showAudit();
else showList();
