# Superforms

The SvelteKit form layer — one Valibot schema validates on both server and client, with progressive enhancement. See the `valibot-superforms` skill for usage.

## Why was it chosen?

- Single source of truth — the same schema runs on server and client.
- Progressive enhancement by default — forms work without JS.

## Known limitations

- **Stores, not runes:** 3.x still returns Svelte stores, so components mix store syntax (`$form`) with runes (`$props()`). 3.0 was a compatibility release (SvelteKit 2.12+ or 3, Svelte 5.56.4+).
- **`resetForm` defaults to `true`** — an edit form must turn it off.
- Schema must be defined at module top-level (not inside load functions) for caching.
- Valibot peer dependency: 1.0.0+.

## Related

- [valibot.md](./valibot.md) - Schema validation
- [../ui/bits-ui.md](../ui/bits-ui.md) - Form components
