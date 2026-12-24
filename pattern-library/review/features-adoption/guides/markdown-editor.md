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
let saveState = $state<'Saved' | 'Unsaved' | 'Saving'>('Saved');
async function save() {
	if (running) return running;
	const sent = text;
	saveState = 'Saving';
	running = send(sent)
		.then(() => { problem = ''; saveState = text === sent ? 'Saved' : 'Unsaved'; })
		.catch(() => { problem = 'Not saved. Your text is still here.'; saveState = 'Unsaved'; })
		.finally(() => { running = null; });
	return running;
}
```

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

**Added from the retest, not tried by a worker again**

- The renderer above gives footnotes their prefix twice, so their links lead nowhere. `rehypeSanitize` with `{ ...defaultSchema, clobber: [] }`
  repairs it. That is safe only as long as the author's HTML is dropped, as here; `remark-rehype` has already prefixed its own ids.
- Deep nesting (`> ` 2,000 times) throws a `RangeError`. Catch it, or one saved text makes the page fail on every visit.
- `save()` has to give back the saved revision, or `null` after a failure: publish needs it. The sample above only shows the states.
- Accept only `application/json` in the save call. SvelteKit's origin check covers form types.
- The `beforeNavigate` sample in point 6 is only its second half. Start the handler with `if (saveState === 'Saved') return;`, or a saved note asks too.
