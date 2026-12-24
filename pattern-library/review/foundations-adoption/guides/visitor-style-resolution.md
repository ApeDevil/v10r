# Visitor style resolution: adoption guide

Read `blank-project.md` first. The core is one cookie and one attribute on `<html>`. It needs no database; only saved custom palettes do.
The style is random on the **first** visit and then kept.

**Core files**

| File | Take |
|---|---|
| `src/hooks.server.ts` | `loadStyle`, and the part of `i18n` that writes the attribute with `transformPageChunk` |
| `src/lib/styles/random/cookie.ts`, `generator.ts` | Cookie and random choice |
| `src/lib/server/style/cookie-scope.ts` | Which responses may set the cookie |
| `src/routes/api/style/roll/+server.ts`, `pick/+server.ts` | The two writes |
| `src/lib/state/style.svelte.ts` | Client state, the only writer of the attribute |

**Must hold**

1. The server HTML already carries the palette: cookie, else random. Without scripts the page is painted the same.
2. A cookie value is looked up in the list of known ids (own keys only). Anything else gets a random palette and is replaced; it never reaches the markup.
3. Only pages and their data set the cookie. `robots.txt` and other endpoints never do: a `Set-Cookie` makes them uncacheable.
4. Pages painted for one visitor are not stored in a shared cache.
5. Randomize never returns the current palette. Pick refuses an unknown id.
6. The page changes at once and goes back when the save fails.
7. Every palette is written by hand for light and dark and checked for 4.5:1, by a script in the project, not by eye.
8. Light and dark come from `prefers-color-scheme` and never touch the palette.

`Secure` on the cookie follows `NODE_ENV=production`: over plain `http:` other than localhost the browser drops it.

**Leave out** typography and radius (same mechanism), custom palettes, ornaments, `theme.svelte.ts` and the settings page (the dark mode switch).

**Added from the retest, not tested again**

- Also needed: a placeholder in `src/app.html` for the attribute, the field in `App.Locals`, and the current palette in the layout's load so the right option is checked without scripts.
- `Cache-Control: private, no-store` is set in the same handler that sets the cookie.
- v10r's `roll()` waits for the server; only `pick()` changes the page first. Choosing the random palette in the browser and saving it through pick is enough for rule 6.
- 404 pages are pages too and get the cookie. The contrast calculation is in `src/lib/styles/random/contrast.ts`.
