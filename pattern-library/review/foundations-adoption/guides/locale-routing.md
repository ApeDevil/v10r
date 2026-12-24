# Locale routing: adoption guide

Read `blank-project.md` first.

**Core files**

| File | Take |
|---|---|
| `src/params.ts` | The matcher, as it is |
| `src/lib/i18n/runtime.ts` | The leaf it imports |
| `src/hooks.server.ts` | `stripBaseLocalePrefix` and `i18n` |
| `src/lib/utils/safe-path.ts` | Keeps the redirect on the site |
| `project.inlang/settings.json`, `vite.config.ts` | Paraglide with strategy `['url', 'baseLocale']`; no cookie is needed for routing |
| `src/routes/[[locale=locale]]/+layout.svelte` | Canonical, hreflang |

**Setup**: `@inlang/paraglide-js@^2` and `@inlang/plugin-message-format@^4`; the docs are written for major version 2. Run
`paraglide-js compile` before `svelte-kit sync && svelte-check` in the check script: the generated folder is not in git. For two pages a
typed word list per language does the same job without Paraglide; the routing rules below stay.

**Must hold**

1. One address per page and language. `/en` **and** `/en/…` answer 308 to the address without the prefix, query kept. v10r's hook leaves the bare `/en` alone: add it.
2. The redirect never leaves the site: `/en//evil.example` and backslash forms are refused or fall through to 404.
3. The router decodes the path, Paraglide reads the raw one: `/%64e/about` would show English under a German route. Take the language from
   `event.params.locale`, or refuse an encoded prefix.
4. An unknown first segment is a 404. The matcher returns the value or `undefined`, never a boolean.
5. The language home is `/de`, but `localizeHref('/', { locale: 'de' })` gives `/de/`, which SvelteKit redirects. Drop the slash in links, switcher and hreflang.
6. The address decides the language; a stored one never overrides it.
7. Canonical points at the page itself, never at the English one. hreflang links are absolute, name every language and `x-default`.
8. Switching the language loads the document again (`data-sveltekit-reload`), or `<html lang>` stays old.
9. A translated 404 needs a catch-all route inside `[[locale=locale]]`; otherwise the bare error page answers.

**Added from the retest, not tested again**

- Build canonical, hreflang and the switcher from `route.id` and `params`, not from the raw path: `/de//evil.example` could become a link to another site. A 404 page carries none of them.
- Any plain character can be written encoded (`/de/%61bout`). Building from the route gives all spellings one canonical address.
- Without Paraglide: one module lists the locales, `handle` reads `event.params.locale` and writes `<html lang>`, links go through one function.
