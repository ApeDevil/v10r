# Component-first UI system: adoption guide

Read `blank-project.md` first. Port in this order; each step works before the next.

1. **Packages**: `unocss`, `class-variance-authority`, `clsx`, `bits-ui` with its peer `@internationalized/date`; an `@iconify-json/*` set only if you want icon classes.
2. **Wiring** (from `vite.config.ts`, `src/routes/+layout.svelte`): `UnoCSS()` before `sveltekit()`; import `uno.css` and `app.css` in the root layout.
3. **`uno.config.ts`**: keep `content.pipeline.include` with `src/**/*.ts`. Without it the classes in `button.ts` produce no CSS.
4. **`src/app.css`**: the color values, in light and dark, and a base reset (UnoCSS has none: `box-sizing`, `margin: 0`, `border: 0 solid`).
   v10r sets `.dark` from an inline script in `src/app.html`. Without a manual switch, `@media (prefers-color-scheme: dark)` on the same variables is enough.
5. **`src/lib/styles/tokens.ts`**: names that point at those variables, no values.
6. **`src/lib/utils/cn.ts`**, then **`src/lib/components/primitives/form-field-context.ts`**.
7. **Primitives** `button`, `input`, `select`, `switch`; **composite** `form-field`; **layout** `Stack`, `Cluster`.

**What the primitives bring along**: Select needs translated messages (replace them by props) and `src/lib/styles/elevation.ts` (drop it).
`Input` does not read the field context: the caller passes `id`, `required`, `aria-invalid` and `aria-describedby`; letting it read the context is simpler.

**Must hold**

1. Pages use components only; no raw `<button>`, `<input>`, `<select>`, `<textarea>`.
2. No color outside `app.css`. Text on a filled surface uses its `on-` token.
3. Components carry no margin; the parent sets `gap`. v10r's `FormField` breaks this with `space-y-2`: use a flex column with `gap`.
4. A field owns the ids: label, description and error are tied to the control, and the error text appears in `aria-describedby`.
5. A `Button` in a form needs `type="button"` unless it submits; v10r's has no default. A `Switch` needs its `label` prop, or it has no name.
6. 4.5:1 for text in both modes.

**Ignore in `docs/blueprint/design/components.md`**: the example's `intent` prop and `text-white` (it is `variant`, and `text-on-primary`).

**Added from the retest, not tested again**

- Do not copy the values of the plain `.dark` block in v10r's `app.css`: `on-primary` on `primary` measures 3.98:1 and `error` on `bg` 4.39:1. The palettes `P0` to `P7` are all above 4.9:1 for the first pair.
- Theme font sizes are pairs, `[size, lineHeight]`. The spacing keys are v10r's own: `gap-4` is 0.75rem, not UnoCSS's 1rem.
- `Switch` has no `name` prop, so its value is not in the form data; add a hidden input or the prop.
- The mark for "required" stands outside the label text or is `aria-hidden`, or it becomes part of the name.
- `Button`'s own `<style>` block repeats the variants in `button.ts`: drop it.
- Set `novalidate` only after hydration, and focus the first invalid field on submit.
