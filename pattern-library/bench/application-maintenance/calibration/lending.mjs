// biome-ignore-all lint/suspicious/noTemplateCurlyInString: these strings are source code to insert into the example applications
export const LENDING = {
	'asset-list': {
		'index.html': [
			[
				'\t\t<p id="empty">',
				`		<label for="show">Show</label>
		<select id="show">
			<option>All</option>
			<option>Lent</option>
			<option>Here</option>
		</select>
		<p id="none" hidden>No assets match</p>
		<p id="empty">`,
			],
		],
		'page.js': [
			['const byId = (id)', "const SHOW_KEY = 'show';\nconst byId = (id)"],
			['stored.filter(isAsset)', "stored.filter(isAsset).map((asset) => ({ lentTo: '', ...asset }))"],
			[
				'\treturn found;\n}',
				"\tif (values.lentTo.trim().length > 60) found.lentTo = 'At most 60 characters.';\n\treturn found;\n}",
			],
			[
				"\t\tnotes: document.createElement('textarea'),",
				"\t\tnotes: document.createElement('textarea'),\n\t\tlentTo: document.createElement('input'),",
			],
			['key[0].toUpperCase() + key.slice(1);', "key === 'lentTo' ? 'Lent to' : key[0].toUpperCase() + key.slice(1);"],
			['name: values.name.trim(), quantity', 'name: values.name.trim(), lentTo: values.lentTo.trim(), quantity'],
			[
				"\tbyId('empty').hidden = assets.length > 0;",
				`	const chosen = byId('show').value;
	const shown = assets.filter(({ lentTo }) => chosen === 'All' || (chosen === 'Lent') === (lentTo !== ''));
	byId('empty').hidden = assets.length > 0;
	byId('none').hidden = assets.length === 0 || shown.length > 0;`,
			],
			['...assets.map((asset) => {\n\t\t\tconst row', '...shown.map((asset) => {\n\t\t\tconst row'],
			['asset.acquired, asset.notes]', 'asset.acquired, asset.notes, asset.lentTo && `Lent to ${asset.lentTo}`]'],
			[
				"\t\t\t\tactionButton('Delete', () => remove(asset)),",
				"\t\t\t\tactionButton('Delete', () => remove(asset)),\n\t\t\t\t...(asset.lentTo ? [actionButton('Returned', () => takeBack(asset))] : []),",
			],
			[
				'function edit(asset) {',
				`function takeBack({ id }) {
	if (write((assets) => assets.map((entry) => (entry.id === id ? { ...entry, lentTo: '' } : entry)))) show();
}

function edit(asset) {`,
			],
			[
				"addEventListener('storage', show);\nshow();",
				`addEventListener('storage', show);
const remembered = localStorage.getItem(SHOW_KEY);
if (['All', 'Lent', 'Here'].includes(remembered)) byId('show').value = remembered;
byId('show').addEventListener('change', () => {
	localStorage.setItem(SHOW_KEY, byId('show').value);
	show();
});
show();`,
			],
		],
	},
	'asset-workspace': {
		'store.mjs': [
			['{ ...asset, version: 1 }', "{ ...asset, lentTo: '', version: 1 }"],
			['assets.set(asset.id, asset);', "assets.set(asset.id, { lentTo: '', ...asset });"],
			['searchAssets(person, text) {', 'searchAssets(person, text, lent) {'],
			[
				'\t\t.sort(byName)',
				"\t\t.filter(({ lentTo }) => lent === null || (lent === 'yes') === (lentTo !== ''))\n\t\t.sort(byName)",
			],
		],
		'server.mjs': [
			[
				'value.length <= 2000,',
				"value.length <= 2000,\n\tlentTo: (value) => typeof value === 'string' && value.trim().length <= 60,",
			],
			[
				"return 'name' in changes ? { ...changes, name: changes.name.trim() } : changes;",
				`return Object.fromEntries(
		Object.entries(changes).map(([field, value]) => [field, ['name', 'lentTo'].includes(field) ? value.trim() : value]),
	);`,
			],
			[
				"if (at === 'GET assets') return { assets: searchAssets(needPerson(request), searchParams.get('q') ?? '') };",
				`if (at === 'GET assets') {
		const person = needPerson(request);
		const lent = searchParams.get('lent');
		if (![null, 'yes', 'no'].includes(lent)) throw new Refusal(400, 'Give yes or no');
		return { assets: searchAssets(person, searchParams.get('q') ?? '', lent) };
	}`,
			],
		],
		'page.js': [
			[
				"\tconst list = element('ul'",
				"\tconst show = element('select', { id: 'show' }, ...['All', 'Lent', 'Here'].map((name) => new Option(name)));\n\tconst list = element('ul'",
			],
			[
				'encodeURIComponent(search.value)}`);',
				"encodeURIComponent(search.value)}${{ All: '', Lent: '&lent=yes', Here: '&lent=no' }[show.value]}`);",
			],
			['...body.assets.map(({ id, name }) =>', '...body.assets.map(({ id, name, lentTo }) =>'],
			['textContent: name })),', 'textContent: name }), lentTo && ` Lent to ${lentTo}`),'],
			[
				"\tsearch.addEventListener('input', load);",
				"\tsearch.addEventListener('input', load);\n\tshow.addEventListener('change', load);",
			],
			['\t\tsearch,\n', "\t\tsearch,\n\t\telement('label', { htmlFor: 'show', textContent: 'Show' }),\n\t\tshow,\n"],
			["\t\tnotes: element('textarea'),", "\t\tnotes: element('textarea'),\n\t\tlentTo: element('input'),"],
			[
				'\tlet base = asset;',
				`	const giveBack = button('Returned', () => {
		controls.lentTo.value = '';
		save();
	});
	let base = asset;`,
			],
			["return field === 'name' ?", "return ['name', 'lentTo'].includes(field) ?"],
			[
				'control.value = values[field];',
				'control.value = values[field];\n\t\tgiveBack.hidden = readOnly || !values.lentTo;',
			],
			['\t\t\tbase = answer.body;\n', '\t\t\tbase = answer.body;\n\t\t\tgiveBack.hidden = !base.lentTo;\n'],
			[
				'field[0].toUpperCase() + field.slice(1)',
				"field === 'lentTo' ? 'Lent to' : field[0].toUpperCase() + field.slice(1)",
			],
			['parts: [form, status, alert]', 'parts: [form, giveBack, status, alert]'],
		],
	},
};

export const FAULTS = {
	'asset-list': [
		{ check: 'lend-new', file: 'page.js', change: ['lentTo: values.lentTo.trim(), quantity', "lentTo: '', quantity"] },
		{
			check: 'lend-change',
			file: 'page.js',
			change: ['if (asset) control.value = asset[key];', "if (asset && key !== 'lentTo') control.value = asset[key];"],
		},
		{
			check: 'lend-length',
			file: 'page.js',
			change: ['values.lentTo.trim().length > 60', 'values.lentTo.trim().length > 61'],
		},
		{
			check: 'lend-length',
			file: 'page.js',
			change: ['values.lentTo.trim().length > 60', 'values.lentTo.length > 60'],
		},
		{ check: 'not-lent', file: 'page.js', change: ['asset.lentTo && `Lent', '`Lent'] },
		{ check: 'returned', file: 'page.js', change: ['entry.id === id ? { ...entry', 'entry.id ? { ...entry'] },
		{ check: 'show', file: 'page.js', change: ["(chosen === 'Lent') ===", "(chosen !== 'Lent') ==="] },
		{
			check: 'show-none',
			file: 'page.js',
			change: ["byId('none').hidden = assets.length === 0 || shown.length > 0;", ''],
		},
		{ check: 'show-kept', file: 'page.js', change: ['localStorage.setItem(SHOW_KEY, ', 'void ('] },
		{ check: 'old-list', file: 'page.js', change: ["({ lentTo: '', ...asset })", '(asset)'] },
		{ check: 'old-list', file: 'page.js', change: ["const KEY = 'assets';", "const KEY = 'assets-2';"] },
		{ check: 'lend-markup', file: 'page.js', change: ['text.textContent = [', 'text.innerHTML = ['] },
		{
			check: 'returned-refused',
			file: 'page.js',
			change: ["byId('problem').textContent = 'This browser did not store the change. It is not saved.';", ''],
		},
		{ check: 'lend-phone', file: 'index.html', change: ['overflow-wrap: anywhere;', ''] },
	],
	'asset-workspace': [
		{ check: 'lend', file: 'server.mjs', change: ["['name', 'lentTo'].includes(field)", "['name'].includes(field)"] },
		{ check: 'lend-refused', file: 'server.mjs', change: ['value.trim().length <= 60', 'value.trim().length <= 61'] },
		{
			check: 'lend-refused',
			file: 'server.mjs',
			change: ["lentTo: (value) => typeof value === 'string' && ", "lentTo: (value) => typeof value !== 'string' || "],
		},
		{
			check: 'not-lent',
			file: 'store.mjs',
			change: ["{ ...asset, lentTo: '', version: 1 }", '{ ...asset, version: 1 }'],
		},
		{
			check: 'lent-query',
			file: 'server.mjs',
			change: ["if (![null, 'yes', 'no'].includes(lent)) throw new Refusal(400, 'Give yes or no');", ''],
		},
		{
			check: 'lent-query',
			file: 'store.mjs',
			change: [
				'${name}\\n${notes}',
				'${name}\\n${notes}${[...assets.values()].find((asset) => asset.name === name).lentTo}',
			],
		},
		{ check: 'lend-page', file: 'page.js', change: ['lentTo && ` Lent to ${lentTo}`', "''"] },
		{
			check: 'returned',
			file: 'page.js',
			change: ['giveBack.hidden = readOnly || !values.lentTo;', 'giveBack.hidden = !values.lentTo;'],
		},
		{ check: 'returned', file: 'page.js', change: ['giveBack.hidden = readOnly || !values.lentTo;', ''] },
		{
			check: 'show',
			file: 'page.js',
			change: [
				"{ All: '', Lent: '&lent=yes', Here: '&lent=no' }[show.value]",
				"(show.value === 'All' ? '' : '&lent=yes')",
			],
		},
		{
			check: 'lend-conflict',
			file: 'page.js',
			change: ['offerChoice(answer.body.current);', 'base = answer.body.current;\n\t\t\tsave();'],
		},
		{
			check: 'old-data',
			file: 'store.mjs',
			change: ["assets.set(asset.id, { lentTo: '', ...asset });", 'assets.set(asset.id, asset);'],
		},
		{ check: 'old-data', file: 'store.mjs', change: ["'journal.jsonl'", "'journal-2.jsonl'"] },
		{
			check: 'returned-while-typing',
			file: 'page.js',
			change: [
				"\t\tcontrols.lentTo.value = '';\n\t\tsave();",
				"\t\tclearTimeout(timer);\n\t\tshow({ ...base, lentTo: '' });\n\t\tsave();",
			],
		},
		{
			check: 'lend-markup',
			file: 'page.js',
			change: ['lentTo && ` Lent to ${lentTo}`', "element('span', { innerHTML: `Lent to ${lentTo}` })"],
		},
		{ check: 'lend-phone', file: 'index.html', change: ['overflow-wrap: anywhere;', ''] },
	],
};
