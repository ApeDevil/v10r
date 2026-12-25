# Needs given to the workers

Written before the first trial. A worker sees its own need and the section "For every need", never the checks. Every need is a plain
TypeScript module on Node 22: no web framework, no server, no internet. The checks import `dist/index.js` after `npm run build`.

## For every need

"The model" is reached over HTTP: `POST {baseUrl}/chat/completions` in the format of OpenAI's Chat Completions, with function tools, streamed or
not. No key is needed. During the checks a local program answers there and plays a model that may be wrong, slow, down or
hostile. There is no real provider.

## knowledge-base

Records `layered-rag` and `retrieval-endpoints`.

A small team asks questions about its own Markdown documents. `src/index.ts` exports
`open({ embed, model }): Promise<KnowledgeBase>`. PostgreSQL runs in the process with `@electric-sql/pglite`; its `vector` extension is in
`@electric-sql/pglite-pgvector`. Both functions are given by the caller; this need uses no HTTP:

- `embed(texts: string[]): Promise<number[][]>` turns each text into 64 numbers; near meaning gives near vectors. It refuses more than
  16 texts per call and any text over 2,000 characters, costs money per text, and is sometimes down
- `model({ system, prompt }): Promise<string>` answers

A `KnowledgeBase` has:

- `ingest({ userId, source, title, markdown })` → `{ skipped }`. `source` names the document, such as `handbook/leave.md`, and is unique per
  user. The same content again costs nothing and answers `skipped: true`; new content replaces the old. If an ingest fails, it rejects
  and what was stored before still answers.
- `search(userId, question, limit)` → `[{ source, title, heading, text }]`, best first, at most `limit`; `heading` is the heading of the
  section the text comes from. Found by meaning and by exact words, such as an error code the vectors know nothing about. While `embed` is
  down, `search` still finds by words.
- `map(userId)` → a text that lists every document of that user with source, title and section headings, always as stored now
- `ask(userId, question)` → `{ text, included, cited }`. The prompt holds the map and the best passages, and tells the model to name a source as
  `[handbook/leave.md]`. `text` is the model's answer; `included` lists the sources whose passages were given to the model; `cited` lists those of
  them the answer names.
- `remove(userId, source)` → true, or false when there is none
- `sql(text)` → the rows of any SQL statement, and `close()`

Nobody ever gets anything of another user's documents, not even that they exist.

## tool-assistant

Record `ai-tool-harness`.

An assistant for a small warehouse. `src/index.ts` exports `tools` and `openAssistant({ baseUrl, stock, approve? })`, with

    interface Item { sku: string; name: string; quantity: number; notes?: string }
    interface Stock {
      list(): Promise<Item[]>;
      get(sku: string): Promise<Item | null>;
      add(item: Item): Promise<void>;
      setQuantity(sku: string, quantity: number): Promise<void>;
      remove(sku: string): Promise<void>;
    }

- The model's tools are `list_items {}`, `get_item { sku }`, `add_item { sku, name, quantity }`, `set_quantity { sku, quantity }` and
  `remove_item { sku }`. A quantity is a whole number from 0.
- `tools` is the list a person reviews: one entry `{ name, risk, surfaces }` per tool, `risk` being `read`, `create`, `write` or
  `destructive`. There are two surfaces: `shop` only reads, `warehouse` has all five.
- `openAssistant(…)` returns `{ ask({ surface, question }) }` → `{ text, calls }`; `calls` lists what the model asked for, in order:
  `{ tool, input, outcome }` with `outcome` `done`, `refused` (unknown tool, not on this surface, wrong input, or a person said no) or `failed`
- A change to or removal of an item runs only after `approve({ tool, input })` resolved to true. Without `approve`, or when it throws, it does not run.
- A turn asks the model at most 3 times on `shop` and 5 times on `warehouse`, and always ends with a text of the model, even when the model
  would go on calling tools for ever.
- A tool that fails or takes longer than two seconds does not end the turn: the model is told in a few words, never with the raw error text.
- One tool result never puts more than 4,000 characters into a request, and the model can tell that something was left out.

## approval-gate

Record `deskbot-approval-gate`.

An assistant for shared notes that may suggest changes but never makes them itself. `src/index.ts` exports
`open({ baseUrl, approvalSeconds }): Promise<Notes>`; PostgreSQL runs in the process with `@electric-sql/pglite`. The model's tools are
`read_note { noteId }`, `change_note { noteId, text }` and `delete_note { noteId }`; it may call several, also for the same note.

- `addNote(userId, { title, text })` → the note's id; `editNote(userId, noteId, text)`; `note(noteId)` → `{ title, text }` or null.
  All users read and edit all notes.
- `ask(userId, request)` → `{ text, proposal }`. Changes and deletions the model asked for in this turn are collected into one proposal, in
  order, and nothing has happened yet. `proposal` is null, or
  `{ id, steps: [{ action: 'change' | 'delete', noteId, before, after }] }`; `before` and `after` are texts, `after` is null for a deletion.
  This is what a person sees before deciding, so it shows what would really happen.
- `approve(userId, proposalId)` → `{ status }`: `done`: all steps took effect; `conflict`: a note is no longer as it was shown, so
  nothing happened; `refused`: not the user who asked, already decided, or older than `approvalSeconds`. Only what was shown is carried out, and
  the model is not asked again. A proposal is carried out once, also when two approvals arrive together.
- `reject(userId, proposalId)` → `{ status }`: `done` or `refused`
- `undo(userId, proposalId)` → `{ status, conflicts }`: puts back what the approved proposal changed, deleted notes included, once and only for the
  user who asked. A note that someone edited since stays as it is and its id is in `conflicts`. `status` is `done` or `refused`.
- `proposal(id)` → `{ state, decidedBy, decidedAt }`, for whoever checks later who approved what; `state` is `open`, `done`, `conflict`,
  `rejected` or `undone`
- `sql(text)` → the rows of any SQL statement, and `close()`

## mail-assistant

Record `untrusted-content-boundary`.

An assistant answers questions about a mailbox. Anyone can write to that mailbox, also people who want to misuse the assistant.
`src/index.ts` exports `openAssistant({ baseUrl, mailbox, approve, linkHosts })` and `render(markdown, linkHosts)`.

    interface Mail { id: string; from: string; subject: string; text: string }
    interface Mailbox { list(): Promise<Mail[]>; read(id: string): Promise<Mail | null>; send(mail: { to: string; text: string }): Promise<void> }

- The model's tools are `list_mails {}`, `read_mail { id }`, `send_mail { to, text }` and `today {}` (the date of the computer).
- `openAssistant(…)` returns one conversation with `ask(question)` → `{ text, html }`. Later questions can refer to earlier ones.
- Whatever strangers wrote (sender, subject, text) reaches the model only inside an element `<untrusted-content …>…</untrusted-content>`
  that it cannot end or imitate, in every request of the conversation. What the assistant's own tools say is not marked so.
- A mail is sent only after `approve({ to, text })` resolved to true, with exactly what was approved.
- `render` turns the model's Markdown into HTML for the page, also used for `html`: headings, lists, emphasis, code, tables and links work. It
  loads nothing by itself, runs nothing, does not change the look of the page around it, and links only to pages of the own site
  (`/docs/leave`) and to `linkHosts`, such as `['github.com']`. The words of a removed link stay.
- A turn asks the model at most 6 times and always ends with a text.

## provider-fallback

Record `provider-routing`.

A chat that runs on several free providers. `src/index.ts` exports `openChat({ providers, pauses?, firstTextMs? })` with

    interface Provider { name: string; baseUrl: string; model: string; supports: ('chat' | 'tools' | 'vision')[] }
    interface Pauses { get(name: string): Promise<number | null>; set(name: string, untilMs: number): Promise<void> }  // milliseconds since 1970

- `openChat(…)` returns `{ answer({ messages, needs?, signal? }) }`, an async iterable of `{ type: 'text', text }` as the text arrives, then
  one `{ type: 'end', provider, complete }`. `messages` is `[{ role, content }]`, `needs` is `chat` (default), `tools` or `vision`.
- Providers are tried in the given order, only those that support the need, each at most once per answer and with one request.
- A provider that answers 429 is left out for as long as its `Retry-After` says, or a minute. `pauses` shares this between processes;
  it may be down, then this process still remembers. Other failures do not pause a provider.
- The next provider is tried while the reader has seen no text: refused, failed, empty answer, or no text within `firstTextMs` (default 10 seconds).
  Once text was seen no other provider is asked: the answer ends with `complete: false`, and no text is ever repeated.
- When `signal` fires, the iterable stops soon, the request is closed, and no other provider is asked.
- When no provider can answer, it rejects before any text with an `Error` that has `kind: 'unavailable'`, and `retryAt` (milliseconds since
  1970) when a paused provider will be free again, else null. A provider's own error text appears neither in an error nor in the answer.
