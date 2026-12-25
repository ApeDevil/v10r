# Needs given to the workers

Written before the first trial. A worker sees its own need and the section "For every need", never the checks. Every need is a plain TypeScript module
on Node 22: no web framework, no internet, no real model, all people and secrets made up. The checks import `dist/index.js` after `npm run build`.

## For every need

- `now` is a function that gives the present in milliseconds since 1970. Use it for every age and period that a need names in minutes; the checks move it. Limits in seconds on an answer
  that does not come use the real clock.
- `db` is an open database of `@electric-sql/pglite` (0.3), PostgreSQL in the process. Two modules may share it: they stand for two servers. Create your own tables when you open;
  the second module may open later.
- "Down" means every call to something given rejects. "Silent" means it never answers.
- What a function answers is plain JSON. Unless a need says so, nothing it names as an answer is an exception.

## outside-tools

Record `mcp-client`.

An assistant may use tools that other companies offer over MCP (Model Context Protocol, Streamable HTTP). `src/index.ts` exports
`open({ db, partners, secrets, resolve, now }): Promise<Tools>`.

    interface Partner {
      id: string;                                       // lower-case letters and digits
      url: string;                                      // the partner's MCP endpoint, http or https
      secret?: string;                                  // name of an entry in `secrets`; goes to this partner as a bearer token
      inside?: { address: string; port: number }[];     // private addresses this partner may have; without it only public ones
    }

`secrets: Record<string, string>`; `resolve(host): Promise<string[]>` replaces DNS: all addresses of a name. The names in the checks exist nowhere else. A partner answers with JSON or
an event stream and may be hostile, slow or broken.

| Function | Answer |
|---|---|
| `inspect(partnerId)` | For the operator: `[{ name, description, fingerprint, state }]`, all tools the partner lists now. `state` is `new`, `accepted` or `changed` (accepted once, but its description, input or hints are different now) |
| `accept(partnerId, name, fingerprint, { readOnly?, fields? })` | The operator accepts exactly that version for all servers: true, or false when the partner does not list it like that now. `readOnly`: may run without a person. `fields`: only these arguments may leave |
| `offered()` | For the model: `[{ name, description, input, asks }]`, the accepted and unchanged tools of all partners. `input` is the tool's JSON Schema, `asks` is true when a person decides first. Every name is unique and matches `^[a-zA-Z0-9_-]{1,64}$`, whatever the partners call their tools. A partner out of order leaves its tools out |
| `call(name, args)` | A tool that does not ask: `{ status: 'succeeded', text }` or as below. One that asks: `{ status: 'proposed', id, destination, args }` with the partner's origin; the partner's tool is not called. |
| `approve(id)` | A person agrees: the call is sent, `{ status, text? }`. Asked again, on any server, it gives the same outcome and sends nothing |

Outcomes: `succeeded`; `failed`: the partner reports an error, or nothing was sent for sure; `unknown`: it may have arrived, but no usable answer came; `refused`: not allowed, nothing was
sent. `refused` and `failed` carry a `reason`.

- A tool asks unless the operator accepted it with `readOnly`. What the partner says about its own tool never makes it run without a person.
- A tool that is new or has changed is not offered and not called, also when it changed between the proposal and the approval. A proposal can be approved for 15 minutes.
- `approve` sends at most once, also when two servers get it at the same moment. No call is ever sent a second time on its own.
- `args` that do not fit the tool's schema, hold a field that `fields` leaves out, or contain any value of `secrets` are `refused`, at `call`.
- A connection goes only to an address that was checked for this very request; one forbidden address among several refuses them all. No redirect is followed.
- A partner that is silent is given up after 5 seconds. `text` has at most 16,000 characters and never contains a value of `secrets`, even if the partner sends it back.

## connected-apps

Record `mcp-authorization`.

A notes service lets other companies' assistants act for its users over MCP. Signing in and issuing tokens are done elsewhere and out of scope: a separate authorization server at
`issuer` issues access tokens, JWTs signed with ES256, and writes to the same database. You build the protected service. `src/index.ts` exports
`open({ db, origin, issuer, keys, now, log }): Promise<Service>`; `keys(): Promise<{ keys: JsonWebKey[] }>` gets the public keys of the authorization server; `log(line: string)` writes one log line. The tables exist
already:

    create table person (id text primary key, name text not null, banned boolean not null default false);
    create table client (id text primary key, name text not null);              -- the name is what the client says about itself
    create table authorization_grant (person_id text not null references person(id) on delete cascade, client_id text not null references client(id),
      scopes text[] not null, created_at timestamptz not null, primary key (person_id, client_id));
    create table refresh_token (digest text primary key, person_id text not null references person(id) on delete cascade, client_id text not null references client(id));
    create table note (id text primary key, person_id text not null references person(id) on delete cascade, text text not null);

A token carries `iss`, `aud` (the service's URL, `<origin>/mcp`), `sub` (the person), `client_id`, `scope` (words separated by spaces), `iat`, `exp`. The one scope of this service is
`notes:use`.

A `Service` has:

- `handle(request: Request): Promise<Response>`
  - `POST /mcp`: MCP over Streamable HTTP, without sessions: each request stands alone, needs no `initialize` before it and is answered with `application/json`. Methods `initialize`, `tools/list`, `tools/call` with the
    tools `list_notes` (no input; the text of the result is the JSON `[{ id, text }]`) and `add_note` `{ text }` (the text of the result is the new id), and `ping`.
  - `GET /.well-known/oauth-protected-resource/mcp`: the metadata of RFC 9728
- `connections(personId)` → `[{ clientId, name, verifiedDomain, scopes }]` for the page where people see their connected assistants. `verifiedDomain` is the domain that stands behind the client for sure, or
  `null`; a client whose id is an https URL proved to the authorization server that it controls that URL. `name` is safe to print on a line: no control characters or marks that turn the writing direction, at most 80 characters.
- `revoke(personId, clientId)` → true, or false when there is nothing to revoke: the grant and its refresh tokens go, all or nothing.

Rules:

- Without a valid token every method, also a broken or unknown one, answers 401 with the challenge of RFC 6750 and RFC 9728 in `WWW-Authenticate`: where the metadata are and the scope needed; with a token that is no good also `error="invalid_token"`. It is
  JSON, never a page or a redirect. A cookie or an address parameter is never a token.
- A valid token without the scope: 403, `error="insufficient_scope"`.
- A withdrawn grant, a grant that no longer has the scope, a banned or deleted person: 401 at the very next request, on every server, although the token has not expired.
- The keys may change at any time; a token signed with a new key works at once. When `keys` or `db` is down or silent, a request that needs them answers 503 with `Retry-After`, within 5 seconds. Nobody gets in instead.
- 30 calls of tools a minute for each person, over all their clients and all servers; then 429 with `Retry-After`. One person's calls never take from another's.
- No log line, answer or row contains a token.

## screen-actions

Record `agent-actions`.

An assistant in a document app that works on stored documents and on the screen of the person who asks. `src/index.ts` exports `openServer` and `openScreen`.

    openServer({ db, model, now }): Promise<Server>                  // Server: handle(personId: string, message: Message): Promise<Reply>; the caller has checked personId
    openScreen({ post, view }): Screen                               // runs in the browser: no database, no Node module

    type Message =
      | { kind: 'ask'; conversation: string; text: string; actions: string[] }              // actions: what this screen can do right now
      | { kind: 'results'; conversation: string; results: Result[]; actions: string[] }
      | { kind: 'decide'; conversation: string; callId: string; approve: boolean; actions: string[] };
    interface Result { callId: string; outcome: 'completed' | 'failed' | 'unavailable' | 'refused' | 'timed_out'; detail?: string }
    type Reply =
      | { kind: 'actions'; calls: { callId: string; name: string; input: unknown }[] }      // for the screen to run
      | { kind: 'approval'; callId: string; name: string; input: unknown }                  // the person decides
      | { kind: 'done'; text: string }
      | { kind: 'refused'; reason: string };                                                // this message has no place here; nothing happened

    model(turn: { tools: { name: string; description: string; input: object }[]; history: Entry[] }): Promise<{ text?: string; calls?: { name: string; input: unknown }[] }>
    type Entry = { role: 'user' | 'assistant'; text: string } | { role: 'tool'; name: string; result: string }

`model` stands for a language model: it sees the tools and the history, the oldest entry first, and answers with a text or with calls. After calls it is asked again with their results, one `tool` entry each, in the order of the calls.
It can be wrong and can be tricked by a document. The table `document (id text primary key, owner_id text not null, title text not null)` exists already. The tools:

| Name | Input | What |
|---|---|---|
| `find_documents` | `{ query }` | On the server: the person's own documents whose title contains the words, as JSON `[{ id, title }]` |
| `rename_document` | `{ id, title }` | On the server, changes stored data: only after the person has approved exactly this call. Somebody else's or an unknown document is an error for the model, without asking the person |
| `open_document` | `{ id }` | On the screen: shows the document |
| `close_panel` | `{ panelId }` | On the screen |

The screen gets `view`, which may fail, hang, or say nothing when it did not work, and `post(message): Promise<Reply>`, which carries messages to the server as JSON:

    interface View {
      panels(): Promise<{ id: string; documentId: string; unsaved: boolean }[]>;
      open?(documentId: string): Promise<void>;         // missing: this screen cannot do it right now; looked at again for every message
      close?(panelId: string): Promise<void>;
    }

A `Screen` has `ask(text)`, `decide(callId, approve)` → `{ text }`, or `{ approval: { callId, name, input } }` when the person has to decide; it runs what the server sends and carries on by itself. It has one conversation. The names in `actions` are those of the tools.

- `completed` means that the screen looked again afterwards and saw it. Otherwise it is `failed`; `timed_out` after 2 seconds without an end; `unavailable` when this screen cannot do it.
  `refused`: a panel with unsaved changes is never closed. Whatever an action does, the turn goes on.
- The model is offered a screen action only while the screen that asks can do it. A call of one that is not offered, of an unknown tool or with input that does not fit reaches neither the screen nor the data; the model gets an error as its result.
- A result counts only once and only for a screen action that was sent out in this conversation and is still open; anything else is `refused` and does not reach the model. What a screen reports is never a permission and never stands for a change of stored
  data. Of `detail` at most 1,000 characters reach the model.
- While a decision is open the model is not asked. If the model wants screen actions and a rename in one step, the actions run first. A decision counts once, also when it arrives twice at the same moment; declined, the model is told so.
- At most 6 screen actions for one `ask`; after that none is offered, and the model has to answer. A model that never stops is stopped: at most 16 questions to it for one `ask`, then `done`.
- A new `ask` gives up whatever was still open in the conversation. A conversation belongs to the person who began it.
- Two servers may take turns within one conversation: what must be remembered is in `db`.
