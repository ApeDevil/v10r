# Markdown editor: adoption guide

The pattern is a behaviour, not a component to copy. `EditorPanel.svelte` needs the desk's dock, bus and menus and the blog API;
nothing in it is needed for an editor on its own page. Read `blank-project.md` first.

**Read these, take the behaviour**

| File | What it shows |
|---|---|
| `src/lib/components/desk/panels/editor/EditorPanel.svelte` | Save states, publish, the question on leaving. 90 % of it is desk and blog |
| `src/lib/components/desk/panels/preview/PreviewPanel.svelte` | The other half, not on the card: ask the server 300 ms after the last key, drop older answers |
| `src/lib/server/blog/pipeline.ts`, `sanitize-schema.ts` | The renderer. Leave out Shiki, directives, slugs, narration and R2 |

**Packages**: `unified`, `remark-parse`, `remark-gfm`, `remark-rehype`, `rehype-sanitize`, `rehype-stringify`.

**The renderer**, one for the preview and the published page:

```ts
const processor = unified().use(remarkParse).use(remarkGfm).use(remarkRehype).use(rehypeSanitize).use(rehypeStringify).freeze();
export const renderMarkdown = (markdown: string) => String(processor.processSync(markdown));
```

Without `allowDangerousHtml` the author's HTML never enters the tree. Keep the default sanitize schema: v10r's own schema switches the
protection of `id` attributes off, because its authors are trusted.

**Saving**, the part that is easy to get wrong:

```ts
let state = $state<'Saved' | 'Unsaved' | 'Saving'>('Saved');
async function save() {
	if (running) return running;
	const sent = text;
	state = 'Saving';
	running = send(sent)
		.then(() => { problem = ''; state = text === sent ? 'Saved' : 'Unsaved'; })
		.catch(() => { problem = 'Not saved. Your text is still here.'; state = 'Unsaved'; })
		.finally(() => { running = null; });
	return running;
}
```

(`state` is only a name here; do not use it for a prop.)

**Must hold**

1. A save adds a revision; no earlier one changes. Text typed during a save is not in it and stays unsaved.
2. A failed or refused save keeps the text, says so, and the next good one removes the message.
3. Publish asks first, then saves unsaved text, and publishes exactly the revision that save returned. A later draft stays private.
4. An emptied text empties the preview. v10r's preview keeps the old one.
5. Ctrl+S is your own `keydown` with `preventDefault()`; v10r's sits in the desk's shortcut component.
6. Leaving with unsaved text asks: `beforeNavigate(({ cancel, type }) => { if (type === 'leave' || !confirm('…')) cancel(); })`.
7. Limit the text. Parsing time grows with the square of some inputs: 8,000 characters of `*a_ ` took 0.6 s here, four times
   as many would take about ten. Authors you do not trust need a small limit or a renderer in a worker with a time limit.

**Ignore in `docs/blueprint/blog.md`**: slash commands, toolbar, CodeMirror and autosave are not built.
