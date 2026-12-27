const byId = (id) => document.getElementById(id);
const failure = (error) => ({ error: error.name, message: error.message });
const attempt = async (work) => {
	try {
		return { value: await work() };
	} catch (error) {
		return failure(error);
	}
};

const HANDLES = 'folder-access-probe';
const handleStore = () =>
	new Promise((resolve, reject) => {
		const open = indexedDB.open(HANDLES, 1);
		open.onupgradeneeded = () => open.result.createObjectStore('handles');
		open.onsuccess = () => resolve(open.result);
		open.onerror = () => reject(open.error);
	});
const settled = (request) =>
	new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});

const remember = async (handle) => {
	const store = await handleStore();
	await settled(store.transaction('handles', 'readwrite').objectStore('handles').put(handle, 'workspace'));
	store.close();
};
const recall = async () => {
	const store = await handleStore();
	const handle = await settled(store.transaction('handles').objectStore('handles').get('workspace'));
	store.close();
	return handle;
};

const permission = async (handle) => ({
	read: await handle.queryPermission({ mode: 'read' }),
	readwrite: await handle.queryPermission({ mode: 'readwrite' }),
});

const writeText = async (folder, name, text, options) => {
	const file = await folder.getFileHandle(name, { create: true });
	const stream = await file.createWritable(options);
	await stream.write(text);
	await stream.close();
};
const readText = async (folder, name) => (await (await folder.getFileHandle(name)).getFile()).text();

const surface = async () => ({
	userAgent: navigator.userAgent,
	secureContext: isSecureContext,
	showDirectoryPicker: typeof globalThis.showDirectoryPicker,
	showOpenFilePicker: typeof globalThis.showOpenFilePicker,
	showSaveFilePicker: typeof globalThis.showSaveFilePicker,
	requestPermission: typeof globalThis.FileSystemHandle?.prototype.requestPermission,
	createWritable: typeof globalThis.FileSystemFileHandle?.prototype.createWritable,
	move: typeof globalThis.FileSystemFileHandle?.prototype.move,
	fileSystemObserver: typeof globalThis.FileSystemObserver,
	originPrivateFileSystem: typeof navigator.storage?.getDirectory,
	folderInput: 'webkitdirectory' in HTMLInputElement.prototype,
	downloadAttribute: 'download' in HTMLAnchorElement.prototype,
	shareFiles: Boolean(navigator.canShare?.({ files: [new File(['a'], 'a.txt', { type: 'text/plain' })] })),
});

const browserHeldData = async () => ({
	localStorage: localStorage.length,
	sessionStorage: sessionStorage.length,
	cookies: document.cookie.length,
	databases: (await indexedDB.databases?.())?.length ?? 'unlisted',
	caches: (await globalThis.caches?.keys())?.length ?? 'unavailable',
	originPrivateFiles: await attempt(async () => {
		let entries = 0;
		for await (const _ of (await navigator.storage.getDirectory()).keys()) entries += 1;
		return entries;
	}),
	address: location.search + location.hash,
});

let openName = '';
let unsaved = false;
const show = (text) => {
	byId('state').textContent = text;
};
const openCopy = async (file, name) => {
	openName = name;
	byId('editor').value = await file.text();
	unsaved = false;
	show(`Opened a copy of ${name}. Changes stay in this tab until you download them.`);
};
byId('files').addEventListener('change', (event) => openCopy(event.target.files[0], event.target.files[0].name));
byId('folder').addEventListener('change', (event) => {
	const files = [...event.target.files];
	probe.chosen = files.map((file) => file.webkitRelativePath);
	const first = files.find((file) => file.name.endsWith('.md'));
	if (first) openCopy(first, first.name);
});
byId('editor').addEventListener('input', () => {
	unsaved = true;
	show(`Changes to ${openName} are only in this tab.`);
});
byId('save').addEventListener('click', () => {
	const link = document.createElement('a');
	link.href = URL.createObjectURL(new Blob([byId('editor').value], { type: 'text/plain' }));
	link.download = openName;
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
	show(`Download of ${openName} started. The browser does not report whether it finished; the original is unchanged.`);
});
addEventListener('beforeunload', (event) => {
	if (unsaved) event.preventDefault();
});

const probe = {
	attempt,
	browserHeldData,
	chosen: [],
	permission,
	readText,
	recall,
	remember,
	surface,
	writeText,
	outcome: null,
	action: null,
};
globalThis.probe = probe;

const pick = async (mode) => {
	const folder = await showDirectoryPicker({ mode });
	probe.folder = folder;
	return { name: folder.name, permission: await permission(folder) };
};
const request = async () => {
	probe.folder = await recall();
	const before = await permission(probe.folder);
	const answer = await probe.folder.requestPermission({ mode: 'readwrite' });
	return { before, answer, after: await permission(probe.folder) };
};
const actions = { 'pick-readwrite': () => pick('readwrite'), 'pick-read': () => pick('read'), request };

byId('act').addEventListener('click', async () => {
	probe.outcome = null;
	probe.outcome = await attempt(actions[probe.action]);
});
const onLoad = new URLSearchParams(location.search).get('on-load');
if (onLoad) probe.outcome = await attempt(actions[onLoad]);
probe.ready = true;
console.info('probe ready');
