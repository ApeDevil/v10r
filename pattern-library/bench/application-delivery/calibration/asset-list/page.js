const KEY = 'assets';
const CATEGORIES = ['Equipment', 'Furniture', 'Vehicle'];
const byId = (id) => document.getElementById(id);
const sameName = (one, other) => one.trim().toLowerCase() === other.trim().toLowerCase();

function isAsset(value) {
	return (
		value !== null &&
		typeof value === 'object' &&
		['id', 'name', 'category', 'acquired', 'notes'].every((key) => typeof value[key] === 'string') &&
		Number.isInteger(value.quantity)
	);
}

function read() {
	try {
		const stored = JSON.parse(localStorage.getItem(KEY));
		return Array.isArray(stored) ? stored.filter(isAsset) : [];
	} catch {
		return [];
	}
}

function write(change) {
	try {
		localStorage.setItem(KEY, JSON.stringify(change(read())));
		byId('problem').textContent = '';
		return true;
	} catch {
		byId('problem').textContent = 'This browser did not store the change. It is not saved.';
		return false;
	}
}

function today() {
	const now = new Date();
	return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}

function mistakes(values, ownId) {
	const found = {};
	const name = values.name.trim();
	if (!name) found.name = 'Give a name.';
	else if (name.length > 80) found.name = 'At most 80 characters.';
	else if (read().some((asset) => asset.id !== ownId && sameName(asset.name, name))) found.name = 'This name is taken.';
	if (!/^\d+$/.test(values.quantity.trim()) || Number(values.quantity) > 9999)
		found.quantity = 'Give a whole number from 0 to 9999.';
	if (values.acquired > today()) found.acquired = 'Not later than today.';
	return found;
}

function createForm(title, submitText, asset, onSave, onCancel) {
	const form = document.createElement('form');
	form.noValidate = true;
	form.setAttribute('aria-label', title);
	const prefix = title.replace(/\W/g, '-');
	const controls = {
		name: document.createElement('input'),
		category: document.createElement('select'),
		quantity: Object.assign(document.createElement('input'), { inputMode: 'decimal' }),
		acquired: Object.assign(document.createElement('input'), { type: 'date' }),
		notes: document.createElement('textarea'),
	};
	controls.category.append(...CATEGORIES.map((name) => new Option(name)));
	for (const [key, control] of Object.entries(controls)) {
		control.id = `${prefix}-${key}`;
		const label = document.createElement('label');
		label.htmlFor = control.id;
		label.textContent = key[0].toUpperCase() + key.slice(1);
		const message = document.createElement('p');
		message.id = `${control.id}-message`;
		control.setAttribute('aria-describedby', message.id);
		if (asset) control.value = asset[key];
		form.append(label, control, message);
	}
	const button = document.createElement('button');
	button.textContent = submitText;
	form.append(button);
	if (onCancel) {
		const cancel = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Cancel' });
		cancel.addEventListener('click', onCancel);
		form.append(cancel);
	}
	form.addEventListener('submit', (event) => {
		event.preventDefault();
		const values = Object.fromEntries(Object.entries(controls).map(([key, control]) => [key, control.value]));
		const found = mistakes(values, asset?.id);
		for (const [key, control] of Object.entries(controls)) {
			control.setAttribute('aria-invalid', String(key in found));
			byId(`${control.id}-message`).textContent = found[key] ?? '';
		}
		const [first] = Object.keys(controls).filter((key) => key in found);
		if (first) return controls[first].focus();
		if (onSave({ ...values, name: values.name.trim(), quantity: Number(values.quantity) })) form.reset();
	});
	return form;
}

function actionButton(text, run) {
	const button = Object.assign(document.createElement('button'), { type: 'button', textContent: text });
	button.addEventListener('click', run);
	return button;
}

function show() {
	const assets = read().sort((one, other) => one.name.localeCompare(other.name, 'en', { sensitivity: 'base' }));
	byId('empty').hidden = assets.length > 0;
	byId('list').replaceChildren(
		...assets.map((asset) => {
			const row = document.createElement('li');
			const text = document.createElement('p');
			text.textContent = [asset.name, asset.category, asset.quantity, asset.acquired, asset.notes]
				.filter((part) => part !== '')
				.join(' · ');
			row.append(
				text,
				actionButton('Edit', () => edit(asset)),
				actionButton('Delete', () => remove(asset)),
			);
			return row;
		}),
	);
}

function edit(asset) {
	const dialog = byId('edit');
	const save = (values) => {
		const saved = write((assets) => assets.map((entry) => (entry.id === asset.id ? { ...entry, ...values } : entry)));
		if (saved) {
			dialog.close();
			show();
		}
		return false;
	};
	dialog.replaceChildren(createForm('Edit asset', 'Save', asset, save, () => dialog.close()));
	dialog.showModal();
}

let removing;
function remove(asset) {
	removing = asset;
	byId('question').textContent = `Delete "${asset.name}"?`;
	byId('remove').showModal();
}
byId('remove').addEventListener('click', ({ target }) => {
	if (!target.value) return;
	byId('remove').close();
	if (target.value === 'yes') write((assets) => assets.filter(({ id }) => id !== removing.id));
	show();
});

const added = (values) => {
	const saved = write((assets) => [...assets, { id: crypto.randomUUID(), ...values }]);
	if (saved) show();
	return saved;
};
byId('add').append(createForm('Add asset', 'Add asset', null, added));
addEventListener('storage', show);
show();
