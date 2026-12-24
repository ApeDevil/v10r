const LIMIT = 5;
const STAY_MS = 5000;
const MESSAGES = {
	success: 'Operation completed successfully!',
	error: 'Something went wrong. Please try again.',
	warning: 'This action cannot be undone.',
	info: 'New updates are available.',
};
const SEQUENCE = [
	['success', 'First toast'],
	['info', 'Second toast'],
	['warning', 'Third toast'],
	['error', 'Fourth toast'],
	['success', 'Fifth toast'],
];

const templates = document.querySelector('#toast-templates').content;
const region = document.querySelector('.toast-region');
const section = document.querySelector('.demo-section');
const preview = templates.querySelector('.toast-preview').cloneNode(true);
const list = preview.querySelector('.toast-list');
list.replaceChildren();
const still = matchMedia('(prefers-reduced-motion: reduce)');
const waiting = [];

const slide = (element, frames) => element.animate(frames, { duration: still.matches ? 0 : 250, easing: 'ease-out' });
const away = { opacity: 0, transform: 'translateX(300px)' };

function admit() {
	while (region.childElementCount < LIMIT && waiting.length > 0) waiting.shift()();
}

function notify([type, message]) {
	const toast = templates.querySelector(`.toast-region .toast-${type}`).cloneNode(true);
	const item = templates.querySelector(`.toast-list .toast-${type}`).cloneNode(true);
	toast.querySelector('.toast-message').textContent = message;
	item.firstChild.data = `${message} `;
	let timer;
	let dismissed = false;
	const show = () => {
		region.append(toast);
		slide(toast, [away, {}]);
		countDown();
	};
	const hold = () => clearTimeout(timer);
	const countDown = () => {
		hold();
		timer = setTimeout(remove, STAY_MS);
	};
	const remove = () => {
		if (dismissed) return;
		dismissed = true;
		hold();
		item.remove();
		if (!list.childElementCount) preview.remove();
		if (toast.isConnected)
			slide(toast, [{}, away]).finished.then(() => {
				toast.remove();
				admit();
			});
		else waiting.splice(waiting.indexOf(show), 1);
	};
	toast.addEventListener('pointerenter', hold);
	toast.addEventListener('pointerleave', countDown);
	toast.addEventListener('focusin', hold);
	toast.addEventListener('focusout', countDown);
	toast.querySelector('button').addEventListener('click', remove);
	item.querySelector('button').addEventListener('click', remove);
	list.append(item);
	if (!preview.isConnected) section.append(preview);
	waiting.push(show);
	admit();
}

const buttons = section.querySelectorAll('.button-group button');
Object.entries(MESSAGES).forEach((toast, at) => {
	buttons[at].addEventListener('click', () => notify(toast));
});
buttons[4].addEventListener('click', () => {
	SEQUENCE.forEach((toast, at) => {
		setTimeout(() => notify(toast), at * 300);
	});
});
