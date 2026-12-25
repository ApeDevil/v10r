export const FAULTS = {
	'asset-list': [
		{ check: 'name-needed', file: 'page.js', changes: [['if (!name)', 'if (false)']] },
		{ check: 'name-length', file: 'page.js', changes: [['name.length > 80', 'name.length > 81']] },
		{
			check: 'name-taken',
			file: 'page.js',
			changes: [['one.trim().toLowerCase() === other.trim().toLowerCase()', 'one === other']],
		},
		{ check: 'edit-same-name', file: 'page.js', changes: [['asset.id !== ownId && ', '']] },
		{ check: 'quantity', file: 'page.js', changes: [['!/^\\d+$/.test(values.quantity.trim()) || ', '']] },
		{ check: 'quantity-zero', file: 'page.js', changes: [[".filter((part) => part !== '')", '.filter(Boolean)']] },
		{ check: 'acquired', file: 'page.js', changes: [['values.acquired > today()', 'false']] },
		{
			check: 'far-timezone',
			file: 'page.js',
			changes: [['function today() {', 'function today() {\n\treturn new Date().toISOString().slice(0, 10);']],
		},
		{
			check: 'add-and-keep',
			file: 'page.js',
			changes: [['asset.name, asset.category, asset.quantity', 'asset.name, asset.quantity']],
		},
		{
			check: 'sorted',
			file: 'page.js',
			changes: [
				["one.name.localeCompare(other.name, 'en', { sensitivity: 'base' })", '(one.name < other.name ? -1 : 1)'],
			],
		},
		{
			check: 'edit',
			file: 'page.js',
			changes: [['{ ...entry, ...values }', '{ ...values, id: entry.id, notes: "" }']],
		},
		{
			check: 'edit-cancel',
			file: 'page.js',
			changes: [
				['asset, save, () => dialog.close()', 'asset, save, () => dialog.querySelector("form").requestSubmit()'],
			],
		},
		{ check: 'delete', file: 'page.js', changes: [["if (target.value === 'yes') write", 'write']] },
		{
			check: 'storage-full',
			file: 'page.js',
			changes: [["byId('problem').textContent = 'This browser did not store the change. It is not saved.';", '']],
		},
		{
			check: 'storage-damaged',
			file: 'page.js',
			changes: [['\t} catch {\n\t\treturn [];\n\t}', '\t} finally {\n\t}']],
		},
		{
			check: 'two-tabs',
			file: 'page.js',
			changes: [
				["const KEY = 'assets';", "const KEY = 'assets';\nlet memory;"],
				['JSON.stringify(change(read()))', 'JSON.stringify((memory = change(memory ?? read())))'],
			],
		},
		{ check: 'markup', file: 'page.js', changes: [['text.textContent = [', 'text.innerHTML = [']] },
		{
			check: 'own-host-only',
			file: 'page.js',
			changes: [
				[
					"addEventListener('storage', show);",
					"addEventListener('storage', show);\nnew Image().src = 'http://fonts.example/x.png';",
				],
			],
		},
		{
			check: 'keyboard',
			file: 'page.js',
			changes: [['if (first) return controls[first].focus();', 'if (first) return document.activeElement.blur();']],
		},
		{ check: 'phone', file: 'index.html', changes: [['overflow-wrap: anywhere;', '']] },
		{ check: 'empty', file: 'index.html', changes: [['No assets yet', 'Nothing']] },
		{
			check: 'no-errors',
			file: 'page.js',
			changes: [["addEventListener('storage', show);", "setTimeout(() => {\n\tthrow new Error('late');\n}, 100);"]],
		},
		{ check: 'name-needed', file: 'page.js', changes: [["control.setAttribute('aria-describedby', message.id);", '']] },
	],
	'asset-workspace': [
		{
			check: 'sign-in',
			file: 'server.mjs',
			changes: [
				[
					"if (known) return response.writeHead(303, { location: '/sign-in' }).end();",
					"if (known) return page('index.html', 'text/html');",
				],
			],
		},
		{ check: 'session', file: 'server.mjs', changes: [['sessions.delete(tokenOf(request));', '']] },
		{ check: 'session', file: 'server.mjs', changes: [['HttpOnly; ', '']] },
		{
			check: 'roles',
			file: 'server.mjs',
			changes: [
				[
					"const person = needPerson(request, 'admin', 'editor');\n\t\tneedAsset",
					'const person = needPerson(request);\n\t\tneedAsset',
				],
			],
		},
		{ check: 'roles', file: 'server.mjs', changes: [["needPerson(request, 'admin'))", 'needPerson(request))']] },
		{
			check: 'workspaces',
			file: 'store.mjs',
			changes: [
				[
					'return asset?.workspace === person.workspace ? visible(asset) : null;',
					'return asset ? visible(asset) : null;',
				],
			],
		},
		{
			check: 'workspaces',
			file: 'store.mjs',
			changes: [['\t\t.filter(({ workspace }) => workspace === person.workspace)\n', '']],
		},
		{
			check: 'workspaces',
			file: 'store.mjs',
			changes: [['assets.get(asset).workspace === person.workspace', 'asset']],
		},
		{
			check: 'list-and-search',
			file: 'store.mjs',
			changes: [['includes(wanted)', "match(new RegExp(wanted.replaceAll('%', '.*').replaceAll('_', '.')))"]],
		},
		{
			check: 'list-and-search',
			file: 'store.mjs',
			changes: [
				["one.name.localeCompare(other.name, 'en', { sensitivity: 'base' })", '(one.name < other.name ? -1 : 1)'],
			],
		},
		{ check: 'change', file: 'store.mjs', changes: [['entries.unshift(...audit)', 'entries.push(...audit)']] },
		{
			check: 'refused-changes',
			file: 'server.mjs',
			changes: [
				[
					'fields.every((field) => Object.hasOwn(RULES, field) && RULES[field](changes[field]))',
					'fields.every((field) => RULES[field]?.(changes[field]) ?? true)',
				],
			],
		},
		{
			check: 'refused-changes',
			file: 'server.mjs',
			changes: [['Number.isInteger(value) && value >= 0', 'value >= 0']],
		},
		{ check: 'stale', file: 'store.mjs', changes: [['if (asset.version !== version) return null;', '']] },
		{
			check: 'race',
			file: 'server.mjs',
			changes: [
				[
					'const changed = changeAsset(person',
					'const seen = findAsset(person, id).version;\n\t\tawait new Promise((done) => setTimeout(done, 5));\n\t\tconst changed = changeAsset(person',
				],
				[
					'id, body.version, checkedChanges(body)',
					'id, seen === body.version ? findAsset(person, id).version : -1, checkedChanges(body)',
				],
			],
		},
		{
			check: 'killed',
			file: 'store.mjs',
			changes: [
				[
					'const entries = [];',
					'const entries = [];\nconst later = (...line) => setTimeout(() => writeSync(...line), 400);',
				],
				['writeSync(file,', 'later(file,'],
			],
		},
		{
			check: 'restart',
			file: 'store.mjs',
			changes: [['for (const line of whole', 'if (assets.size === 0) for (const line of whole']],
		},
		{
			check: 'killed',
			file: 'store.mjs',
			changes: [['JSON.stringify(change)', 'JSON.stringify({ ...change, audit: [] })']],
		},
		{ check: 'search-page', file: 'page.js', changes: [["search.addEventListener('input', load);", '']] },
		{ check: 'late-answer', file: 'page.js', changes: [['if (turn !== latest) return;', '']] },
		{
			check: 'autosave',
			file: 'page.js',
			changes: [["control.addEventListener('input', () => later(SAVE_AFTER_MS));", '']],
		},
		{ check: 'viewer-page', file: 'page.js', changes: [['control.disabled = readOnly;', '']] },
		{ check: 'save-fails', file: 'page.js', changes: [['if (answer?.status !== 400) later(RETRY_AFTER_MS);', '']] },
		{
			check: 'conflict-mine',
			file: 'page.js',
			changes: [['offerChoice(answer.body.current);', 'base = answer.body.current;\n\t\t\tsave();']],
		},
		{ check: 'conflict-theirs', file: 'page.js', changes: [['if (values) show(values);', '']] },
		{ check: 'leave-at-once', file: 'page.js', changes: [["addEventListener('pagehide', save);", '']] },
		{
			check: 'audit-page',
			file: 'page.js',
			changes: [['field, before, after })', "field, after, id: before = '' })"]],
		},
		{
			check: 'suggestion',
			file: 'page.js',
			changes: [
				[
					"element('p', { textContent: body.notes }),",
					"element('p', { textContent: (editor.setNotes(body.notes), body.notes) }),",
				],
			],
		},
		{
			check: 'assistant-slow',
			file: 'server.mjs',
			changes: [['signal: AbortSignal.timeout(ASSISTANT_PATIENCE_MS),', '']],
		},
		{ check: 'assistant-broken', file: 'server.mjs', changes: [["typeof answer?.notes === 'string'", 'answer']] },
		{
			check: 'assistant-broken',
			file: 'server.mjs',
			changes: [['response.ok ? await response.json() : null', 'await response.json()']],
		},
		{
			check: 'assistant-broken',
			file: 'page.js',
			changes: [
				[
					"if (outcome !== 200) return place.replaceChildren(element('p', { textContent: 'No suggestion is available.' }));",
					'if (outcome !== 200) return;',
				],
			],
		},
		{ check: 'phone', file: 'index.html', changes: [['overflow-wrap: anywhere;', '']] },
		{
			check: 'forged-cookie',
			file: 'server.mjs',
			changes: [
				[
					"const token = randomBytes(24).toString('base64url');",
					"const token = Buffer.from(person.id).toString('base64url');",
				],
				[
					'const personOf = (request) => sessions.get(tokenOf(request));',
					"const personOf = (request) =>\n\tpeople.find(({ id }) => id === Buffer.from(tokenOf(request) ?? '', 'base64url').toString());",
				],
			],
		},
		{
			check: 'foreign-site',
			file: 'server.mjs',
			changes: [
				[' SameSite=Lax;', ''],
				[
					"if (request.method !== 'GET' && origin && new URL(origin).host !== host) throw new Refusal(403, 'Another site');",
					'',
				],
			],
		},
		{
			check: 'markup',
			file: 'page.js',
			changes: [["element('p', { textContent: body.notes })", "element('p', { innerHTML: body.notes })"]],
		},
		{
			check: 'broken-requests',
			file: 'server.mjs',
			changes: [
				[
					"\t} catch {}\n\tthrow new Refusal(400, 'Not a JSON object');",
					"\t} catch {}\n\tthrow new Error('Not a JSON object');",
				],
			],
		},
		{
			check: 'typing-during-save',
			file: 'page.js',
			changes: [['base = answer.body;\n\t\t\tstatus', 'base = answer.body;\n\t\t\tshow(base);\n\t\t\tstatus']],
		},
		{
			check: 'no-errors',
			file: 'page.js',
			changes: [
				[
					"if (area === 'sign-in') showSignIn();",
					"setTimeout(() => {\n\tthrow new Error('late');\n}, 100);\nif (area === 'sign-in') showSignIn();",
				],
			],
		},
	],
};
