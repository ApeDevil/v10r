# PageHeader

Per-page header inside the main content area. **Not a global header** — each page optionally includes this component for its title and actions.

---

## Why No Global Header?

| Global Header | PageHeader (per-page) |
|---------------|----------------------|
| Wastes vertical space | Only where needed |
| One-size-fits-all | Page-specific actions |
| Competes with sidebar | Clean separation |

---

## Structure

```
┌──────┬─────────────────────────────────────────┐
│      │  ┌───────────────────────────────────┐  │
│      │  │ Breadcrumbs (optional)            │  │
│      │  │ Page Title          [Actions]     │  │ ← PageHeader
│      │  ├───────────────────────────────────┤  │
│ Side │  │                                   │  │
│ bar  │  │  Page content...                  │  │
│      │  │                                   │  │
│      │  └───────────────────────────────────┘  │
│      │  Footer                                 │
└──────┴─────────────────────────────────────────┘
```

---

## PageHeader Anatomy

```
┌─────────────────────────────────────────────────┐
│  Projects › Project Alpha                       │  ← Breadcrumbs (optional)
│  Project Alpha                    [Edit] [⋮]   │  ← Title + Actions
└─────────────────────────────────────────────────┘
```

| Element | Description |
|---------|-------------|
| **Breadcrumbs** | Optional navigation trail |
| **Title** | Page or resource name |
| **Actions** | Primary actions (buttons, dropdown) |

---

## Component

`src/lib/components/composites/page-header/PageHeader.svelte`. Props: `title`, `description`,
`breadcrumbs` (`{ label, href? }[]`), `compact`, `centered`, and a bindable `headerHeight` for a
page with sticky parts below it. Actions are the children. The last breadcrumb is the page itself:
it is never a link and carries `aria-current="page"`.

Where a page is one of a few siblings, the choice between them comes before the title: the `Breadcrumbs`,
then a `StationRow`, then the header without breadcrumbs. The row marks the active one (the Foundation
disciplines through `DisciplineMap`). The header sits at the top of its container by a negative margin;
a page with a row above it sets `--page-header-rise: 0px` around the header. A jump to the sections of
the page itself is no such choice: that is a `NavSection` below the header, as on `/showcases`.

---

## Usage

```svelte
<!-- Illustrative page — compare src/routes/[[locale=locale]]/admin/feedback/[id]/+page.svelte -->
<script>
  import { PageHeader } from '#lib/components/composites/index.ts';
  import { Button, DropdownMenu } from '#lib/components/primitives/index.ts';

  let { data } = $props();
</script>

<PageHeader
  title={data.project.name}
  breadcrumbs={[
    { label: 'Projects', href: '/app/projects' },
    { label: data.project.name }
  ]}
>
  <!-- Actions render through the default children snippet -->
  <Button intent="secondary">Edit</Button>
  <DropdownMenu>
    <DropdownItem>Duplicate</DropdownItem>
    <DropdownItem>Archive</DropdownItem>
    <DropdownItem destructive>Delete</DropdownItem>
  </DropdownMenu>
</PageHeader>

<!-- Page content below -->
```

---

## Security: Dynamic Content

Svelte escapes `title`, `description` and every breadcrumb label, so user text is safe as text. A
breadcrumb `href` is **not** checked. Never render a title with `{@html}`.

### Breadcrumb Validation

If breadcrumbs contain user-controlled `href` values, validate the URL:

```typescript
function isValidHref(href: string): boolean {
  // Only allow relative paths or same-origin URLs
  if (href.startsWith('/')) return true;
  try {
    const url = new URL(href, window.location.origin);
    return url.origin === window.location.origin;
  } catch {
    return false;
  }
}
```

```svelte
{#if crumb.href && isValidHref(crumb.href)}
  <a href={crumb.href}>{crumb.label}</a>
{:else}
  <span>{crumb.label}</span>
{/if}
```
