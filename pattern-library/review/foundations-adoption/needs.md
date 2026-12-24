# Needs given to the workers

Written before the first trial. A worker sees its own need and never the checks.

## app-shell-layout

A small internal tool with three pages, `/`, `/reports` and `/settings`, each with an `h1`. Give it an app shell:
a collapsible sidebar as the main navigation, the page content, and a footer, without a header across the top.
It must work on phones, tablets and desktops. On desktops the user can pin the sidebar open with a button named
"Pin sidebar", and it stays pinned after a reload. The button that opens the navigation has "navigation" in its
accessible name. Nobody signs in. No feature beyond the shell.

## middleware-hook-chain

One ordered request chain for a small app. `/` has a button named "Count" that counts clicks. `/private` is for
members; `/login` is the sign-in page (a heading is enough). A member is anyone whose cookie `session` equals
`demo-member`. `GET /api/notes` lists notes and `POST /api/notes` `{ text }` adds one (201), members only, kept in
memory. `POST /api/login` always answers 401. `/crash` throws `new Error('secret detail')` in its load. Every
response carries an `x-request-id`, a `content-security-policy`, `x-content-type-options` and `referrer-policy`.
The app must be protected against forged writes from other sites and against password guessing.

## component-system

The start of a design system with light and dark mode that follows the operating system, and one page `/` that uses
it: a heading, a form with a text field "Name" (required, checked in the browser when the user presses "Save"), a select "Plan" with the
options "Free", "Team" and "Business", a switch "Newsletter", a button "Save" and a disabled button "Delete".

## file-uploads

Signed-in users upload images (PNG, JPEG, WebP, up to 5 MB) straight to an object store, and the app lists them.
There is no store and no database here: write the smallest local stand-ins in the same app, behind the same
boundary a real store would have. The user is the value of the cookie `session` (`alice`, `bob`, any name).
`POST /api/uploads` `{ name, type, size }` answers `{ key, url, headers, ticket }`; the client sends the bytes with
`PUT url` and those headers; `POST /api/uploads/confirm` `{ key, ticket }` answers `{ key, url }`, where `url` serves
the file; `GET /api/uploads` lists the caller's files, each with its `key`. No page is needed.

## locale-routing

A site with the pages `/` and `/about` in English (the default), German and French. Each page has a translated
`h1` and a link to the other page, and a switcher with links named "English", "Deutsch" and "Français" that stays on
the same page. English addresses have no prefix; German is `/de/…`, French is `/fr/…`. One address per page and
language, good for search engines.

## visitor-style-resolution

A playful page `/` (an `h1`, a `p`) where every visitor gets one of at least four color palettes at random and keeps
it. A button "Randomize" rolls another one. A radio group named "Palette" picks one directly. Light and dark mode
follow the operating system and are independent of the palette. `<html>` carries the current palette id in
`data-palette`, the radio values are the palette ids, and the main color is the CSS variable `--color-primary`. The
choice is saved on the server side with a `POST`. `/robots.txt` is a server endpoint. No accounts, no database.
