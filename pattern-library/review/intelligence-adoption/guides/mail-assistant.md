# A model reads what strangers wrote: adoption guide

Packages for the answer: `marked`, `sanitize-html` and `@types/sanitize-html`. No database: the card lists one only because of stored proposals; an awaited
`approve()` is enough. Read `src/lib/server/ai/untrusted-content.ts`, `src/lib/utils/xml.ts` and `src/lib/utils/markdown.ts`.

**What comes in.** Say per tool whose words its result holds; a tool nobody declared counts as strangers' words. Such a result becomes

```ts
`<untrusted-content source="read_mail">\n${escape(JSON.stringify(result))}\n</untrusted-content>` // & < > escaped
```

- With plain Chat Completions, wrap when the `tool` message is stored: this turn and all later ones are then covered. `toModelOutput` on the card is the
  AI SDK's way, and there the replayed history needs its own wrapping.
- Lists count too: a subject or a sender's name is a stranger's text. So is an error text that quotes a mail; use your own words for errors.
- The system message says what the element means. That lowers the risk; it does not hold alone.
- Open: a model's earlier answer, or the arguments it chose, can quote a stranger and are replayed outside the element. v10r does not cover this. You can
  wrap those as well.

**What goes out.** A tool that sends runs only after a person said yes to exactly these values. Copy the values first, show a copy, send yours.

**What is shown.** `marked.parse`, then `sanitizeHtml` with a list of tags without `img`, `svg`, `form`, `style`; attributes only `href` on `a`: no `class`, `style`, `id`.
Decide a link on the parsed address, never on its beginning:

```ts
const url = new URL(href, 'https://own-site.invalid');
const allowed = url.origin === 'https://own-site.invalid' || (url.protocol === 'https:' && url.port === '' && hosts.includes(url.hostname));
```

`http:evil.example`, `https:\\evil.example`, `//evil.example` and `/\evil.example` all leave the site. A refused link becomes a `span` with the same words.

The turn: at most n requests, the last one without tools, so it ends in a text.
