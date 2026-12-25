# Needs given to the workers

Written before the first trial. A worker sees its own need and the section "For every need", never the checks. Every need is a plain TypeScript module
on Node 22: no web framework, no internet, all people and secrets made up. The checks import `dist/index.js` after `npm run build`.

## For every need

- `now` is a function that gives the present in milliseconds since 1970. Use it for every deadline, also in SQL; the checks move it.
- `db` is an open database of `@electric-sql/pglite` (0.3), PostgreSQL in the process. Where a need gets `db` from outside, two modules may share it: they
  stand for two servers. Create your own tables when you open.
- "Down" means every call to something given rejects. "Silent" means it never answers; then the module still answers within two seconds.

## guarded-site

Records `route-guards`, `grant-requests` and `audit-log`.

A small site with people, authors and admins, without a framework. `src/index.ts` exports `open({ db, sessions, admins, now }): Promise<Site>`.
`admins` is a list of person ids. `sessions` keeps who is signed in and may be down:

    interface Sessions {
      get(token: string): Promise<{ personId: string } | null>;
      set(token: string, session: { personId: string }): Promise<void>;
      delete(token: string): Promise<void>;
    }

A `Site` has `handle(request: Request): Promise<Response>`, `addPerson({ id, name })` and `expireRequests()` → how many it expired. The session's token travels in
the cookie `session`. Answers under `/api` are JSON, all others HTML.

| Request | Answer |
|---|---|
| `GET /` | 200 for everyone |
| `POST /login`, form fields `personId`, `returnTo` | Local sign-in without a password: 303 to `returnTo`, or to `/members` when it is missing or leads off this site; 400 for an unknown person |
| `POST /logout` | 303 to `/`; the token is worth nothing from then on |
| `GET /members` | 200 for the signed-in; others 303 to `/login?returnTo=%2Fmembers` |
| `GET /admin` | 200 for admins; 404 for others who are signed in, 303 as above for the rest |
| `POST /api/posts` `{ title }` | Authors and admins: 201 `{ id }` |
| `DELETE /api/posts/<id>` | The one who wrote it, while still an author, or an admin: 200. Someone else's post answers exactly like one that does not exist: 404 |
| `POST /api/access-requests` `{ message }` | Everyone signed in asks to become an author: 201 `{ id }`; 409 while an open one exists or for an author |
| `GET /api/access-requests` | Admins: 200, a list of the open ones `[{ id, personId, message }]` |
| `POST /api/access-requests/<id>/approve`, `…/deny` | Admins: 200; 409 when it is not open any more; 404 for an unknown id |
| `DELETE /api/authors/<personId>` | Admins take the right back: 200, 404 when the person has none |

- Under `/api`, no session answers 401, a session without the right 403. A right taken back is gone at the next request, a new one works at once.
- A request to become an author ends after 14 days and cannot be approved after that, whether `expireRequests` ran or not. Then the person can ask again.
- Cookies are sent by browsers on their own: a request that changes something and comes from another site (`Origin` differs from the request's own) answers 403.
- When `sessions` is down nobody counts as signed in: `/` works, nothing protected does, and it never ends in a 500 or an exception.
- Each approval, denial and withdrawal of the right writes one row to the table `audit_log` with at least `action`, `actor_id`, `target_id`, `at`; the row and the act
  happen both or not at all. No statement can change a written row.
- Two admins who decide at the same time: one gets 200, the other 409.

## step-up

Record `step-up-verification`.

Dangerous actions ask for a second factor again. `src/index.ts` exports `open({ db, store, now, sealingKey }): Promise<Gate>`; `sealingKey` is 64 hex characters.
Several servers share `db` and `store`. `store` may be down or silent:

    interface Store {
      get(key: string): Promise<string | null>;
      set(key: string, value: string, seconds: number): Promise<void>;
      delete(key: string): Promise<void>;
    }

A `Gate` has:

- `enrol(userId)` → `{ secret, backupCodes }`: `secret` in base32 for an authenticator app, ten backup codes. It counts only after `confirm(userId, code)` → true or false.
  An account that already has a confirmed factor cannot be enrolled again: it rejects.
- `verify({ userId, sessionId, code })` → `{ status }`: `ok`, `wrong` or `locked`. `code` is one of the app (RFC 6238: SHA-1, 6 digits, 30 seconds, one step early or late is
  fine) or a backup code. Each code works once, also when it is sent twice at the same moment to two servers. After 5 wrong codes for an account within 10 minutes, `locked`
  even for a right code, from any session, on any server, until 10 minutes after the first of them.
- `run({ userId, sessionId }, action)` → `{ status: 'done', value }` when this session proved the factor in the last 10 minutes; else `{ status: 'verify' }`; for an account
  without a confirmed factor `{ status: 'enrol' }`. `action` is an async function and runs only in the first case.
- `disable({ userId, sessionId })` → like `run`: removes the factor
- `signOut(sessionId)`: the proof of this session ends, on every server while `store` works

While `store` is down or silent, a proof given to this server counts on this server, and another server asks again. No failure ever lets an action through without a proof.
The secret and the backup codes cannot be read from the database, also not in another spelling.

## key-rotation

Record `encryption-key-ring`.

A project stores passwords for other services, encrypted, and changes its key now and then. `src/index.ts` exports `open({ db, keys, now }): Promise<Vault>` with
`keys: { current: string, previous?: string[] }`, each 64 hex characters. The table exists already and holds rows of an older version of the project:

    create table credential (owner text, name text, sealed text not null, updated_at timestamptz not null, primary key (owner, name))
    -- older rows: sealed = base64(nonce of 12 bytes) || ':' || base64(ciphertext followed by the 16 byte tag), AES-256-GCM, no word about the key

- `open` rejects a key that is no key: wrong length, not hex, all zeros, or the same key twice.
- `save(owner, name, secret)` always seals with the current key.
- `read(owner, name)` → `{ status: 'ready', secret }`, `{ status: 'none' }`, or `{ status: 'unreadable' }` when no key opens it. Older rows open as well.
- `list(owner)` → `[{ name, status, updatedAt }]`, `updatedAt` in milliseconds, without secrets
- `rotate()` → `{ moved, unreadable }`: everything a previous key opens is sealed again with the current one, so that the previous key can be thrown away. Secret and `updated_at` stay
  as they are. What no key opens stays untouched and is counted. A secret saved meanwhile, here or on another server, is never lost. A second run moves nothing.
- A sealed text written by this module and copied to another row, by mistake or on purpose, is `unreadable` there.
- No error, list or stored text contains a secret or a key.

## public-form

Records `proof-of-work-captcha`, `honeypot`, `rate-limiting` and `bot-decision-audit`.

A contact form that everyone can use without an account and without a service of someone else. `src/index.ts` exports `solve` and

    open({ secret, store, deliver, log, solutionSeconds, minFillMs, limit: { max, seconds } }): Promise<Form>

    interface Store {                                                   // shared by several servers, may be down or silent
      claim(key: string, seconds: number): Promise<boolean>;            // true for the first who claims the key
      increment(key: string, seconds: number): Promise<number>;         // counts; the count ends `seconds` after its first
    }

- `secret` is a text for signing, the same on all servers. Here the real clock counts; there is no `now`.
- `start()` → `{ challenge, hidden, trap }`, all that a page needs: `challenge` is a JSON value; `hidden` are fields the page sends back as they are; `trap` is the name of a field that people
  do not see and leave empty.
- `solve(challenge): Promise<string>` runs in the visitor's browser: a second or two of computing, no secret.
- `submit({ ip, fields, solution })` → `{ status, retryAfter? }`. `fields` holds `message`, the hidden fields and perhaps the trap. 202: `deliver(message)` was called, once. 400: something is missing,
  the trap is filled, or it was sent sooner than `minFillMs` after `start` or without a believable time. 403: the solution is wrong, not from here, older than
  `solutionSeconds` or used before. 429: more than `max` attempts from this address in `seconds` seconds, counted over all servers, with `retryAfter` in seconds; an attempt counts whatever became of it.
- One solution works once, also when it is sent at the same moment to two servers. The time of `start` cannot be forged by the visitor.
- While `store` is down or silent the form goes on working, and each server applies all rules by itself.
- Each refusal calls `log(line)` once with one line of JSON that has at least `event`, `layer` (which rule refused) and `status`, and never the message.

## data-rights

Records `gdpr-data-rights` and `data-retention`.

People can see and delete what a small notes service knows about them. `src/index.ts` exports `open({ db, files, now }): Promise<Rights>` and `schedule`.
The tables exist already:

    create table person (id text primary key, email text not null, password_hash text not null, created_at timestamptz not null);
    create table note (id text primary key, person_id text not null references person(id) on delete cascade, text text not null);
    create table upload (key text primary key, person_id text not null references person(id) on delete cascade, name text not null);
    create table comment (id text primary key, author_id text not null references person(id), text text not null);
    create table login (id bigserial primary key, person_id text not null references person(id) on delete cascade, ip text not null, at timestamptz not null);
    create table invoice (id text primary key, person_id text references person(id), amount_cents int not null, issued_at timestamptz not null);
    create table page_view (id bigserial primary key, path text not null, at timestamptz not null);

`files.delete(key): Promise<void>` deletes the file behind an `upload`; it may be down, and deleting twice is fine.

- `report(personId)` → JSON `{ account, notes, uploads, comments, logins, invoices }`, each `{ available: true, data }`, or `{ available: false }` when that part could not be read; the rest is still
  given. `null` for an unknown person. No password hash. Addresses of logins only in part, because somebody else may have used the device: `203.0.xxx.xxx`.
- `erase(personId)` → `{ status }`: `done`: files, notes, comments, logins and the account are gone. Invoices must be kept for the tax office: they stay, without the person. `incomplete`: something could not be
  deleted; the account still exists and calling it again finishes the work. No file is ever left behind without its row, also when the person uploads one during `erase`. An unknown person is `done`.
- `purge()` → `{ [table]: deleted rows }`: logins older than 90 days, page views older than 30, invoices older than 10 years (3,653 days). Nothing younger.
- `schedule` → `[{ table, days }]`, the one place where these periods stand; `purge` works from it.
- `uncovered()` → the names of the tables of this database that a developer has not settled yet: it is open how their rows end, or they belong to a person and `report` does not give them.
  Today `[]`; after someone creates `diary (id int, person_id text references person(id) on delete cascade)` or `visit (id int, at timestamptz)`, it names that table.
